import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useCustomerAuth } from './CustomerAuthContext.jsx'
import { customerLibraryApi } from '../lib/customerLibrary.js'
import {
  addGuestWatchlistEntry,
  guestWatchlistKey,
  loadGuestWatchlist,
  mergeGuestWatchlist,
  removeGuestWatchlistEntry,
} from '../lib/guestWatchlist.js'

const CustomerLibraryContext = createContext(null)

export function CustomerLibraryProvider({ children }) {
  const { user, status: authStatus } = useCustomerAuth()
  // Guests see the on-device list straight away; a signed-in refresh
  // replaces it with the server list (after merging the guest entries).
  const [watchlist, setWatchlist] = useState(() => loadGuestWatchlist())
  const [watchlistStatus, setWatchlistStatus] = useState('loaded')
  const [recent, setRecent] = useState([])
  const [recentStatus, setRecentStatus] = useState('idle')
  const [error, setError] = useState('')
  const latestUserId = useRef(null)
  // Keys of guest entries that could not merge yet: they are shown in the
  // signed-in list but still live only on this device.
  const guestOnlyKeys = useRef(new Set())
  const mergeInFlight = useRef(null)

  const refreshWatchlist = useCallback(async () => {
    if (!user?.id) {
      const guestItems = loadGuestWatchlist()
      setWatchlist(guestItems)
      setWatchlistStatus('loaded')
      return guestItems
    }
    const userId = user.id
    setWatchlistStatus('loading')
    setError('')
    try {
      const serverItems = await customerLibraryApi.getWatchlist()
      if (latestUserId.current !== userId) return serverItems

      // Merge anything saved as a guest on this device into the account.
      // Successfully merged entries are cleared locally; failures stay on
      // the device (and in the list below) and surface an error.
      let mergedItems = serverItems
      if (loadGuestWatchlist().length) {
        if (!mergeInFlight.current) {
          mergeInFlight.current = mergeGuestWatchlist({
            serverItems,
            addToServer: item => {
              if (latestUserId.current !== userId) {
                return Promise.reject(new Error('Account changed during sync.'))
              }
              return customerLibraryApi.addToWatchlist(item)
            },
          }).finally(() => { mergeInFlight.current = null })
        }
        const merge = await mergeInFlight.current
        if (latestUserId.current !== userId) return serverItems
        const serverKeys = new Set(serverItems.map(item => guestWatchlistKey(item.mediaType, item.tmdbId)))
        const addedItems = merge.savedItems.filter(item => !serverKeys.has(guestWatchlistKey(item.mediaType, item.tmdbId)))
        guestOnlyKeys.current = new Set(
          merge.failed.map(item => guestWatchlistKey(item.mediaType, item.tmdbId)),
        )
        mergedItems = [...addedItems, ...serverItems, ...merge.failed]
        if (merge.failed.length) {
          setError('Some titles saved on this device could not be added to your account yet. They are still saved on this device.')
        }
      } else {
        guestOnlyKeys.current = new Set()
      }

      if (latestUserId.current === userId) {
        setWatchlist(mergedItems)
        setWatchlistStatus('loaded')
      }
      return mergedItems
    } catch (requestError) {
      if (latestUserId.current === userId) {
        setWatchlistStatus('error')
        setError(requestError.message || 'Unable to load your list.')
      }
      throw requestError
    }
  }, [user?.id])

  const clearError = useCallback(() => setError(''), [])

  const refreshRecent = useCallback(async () => {
    if (!user?.id) return []
    setRecentStatus('loading')
    setError('')
    try {
      const items = await customerLibraryApi.getRecent()
      if (latestUserId.current === user.id) {
        setRecent(items)
        setRecentStatus('loaded')
      }
      return items
    } catch (requestError) {
      if (latestUserId.current === user.id) {
        setRecentStatus('error')
        setError(requestError.message || 'Unable to load recently watched titles.')
      }
      throw requestError
    }
  }, [user?.id])

  useEffect(() => {
    latestUserId.current = user?.id || null
    setRecent([])
    setRecentStatus('idle')
    setError('')

    if (authStatus === 'authenticated' && user?.id) {
      refreshWatchlist().catch(() => {})
    } else if (authStatus === 'unauthenticated') {
      guestOnlyKeys.current = new Set()
      setWatchlist(loadGuestWatchlist())
      setWatchlistStatus('loaded')
    }
    // While auth is still loading the guest list stays on screen; if the
    // session turns out to be signed in, the refresh above merges it.
  }, [authStatus, user?.id, refreshWatchlist])

  const addToWatchlist = useCallback(async item => {
    if (!user?.id) {
      try {
        const saved = addGuestWatchlistEntry(item)
        setWatchlist(loadGuestWatchlist())
        setWatchlistStatus('loaded')
        setError('')
        return saved
      } catch (requestError) {
        setError(requestError.message || 'Unable to save this title to My List.')
        throw requestError
      }
    }
    try {
      const saved = await customerLibraryApi.addToWatchlist(item)
      // Now synced to the account, so the on-device copy can go.
      removeGuestWatchlistEntry(saved.mediaType, saved.tmdbId)
      guestOnlyKeys.current.delete(guestWatchlistKey(saved.mediaType, saved.tmdbId))
      setWatchlist(current => {
        const exists = current.some(entry => entry.mediaType === saved.mediaType && entry.tmdbId === saved.tmdbId)
        return exists ? current.map(entry => (
          entry.mediaType === saved.mediaType && entry.tmdbId === saved.tmdbId ? saved : entry
        )) : [saved, ...current]
      })
      setError('')
      return saved
    } catch (requestError) {
      setError(requestError.message || 'Unable to save this title to My List.')
      throw requestError
    }
  }, [user?.id])

  const removeFromWatchlist = useCallback(async (mediaType, tmdbId) => {
    const key = guestWatchlistKey(mediaType, tmdbId)
    if (!user?.id || guestOnlyKeys.current.has(key)) {
      removeGuestWatchlistEntry(mediaType, tmdbId)
      guestOnlyKeys.current.delete(key)
      setWatchlist(current => current.filter(entry => (
        entry.mediaType !== mediaType || entry.tmdbId !== Number(tmdbId)
      )))
      setError('')
      return
    }
    try {
      await customerLibraryApi.removeFromWatchlist(mediaType, tmdbId)
      removeGuestWatchlistEntry(mediaType, tmdbId)
      setWatchlist(current => current.filter(entry => (
        entry.mediaType !== mediaType || entry.tmdbId !== Number(tmdbId)
      )))
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Unable to remove this title from My List.')
      throw requestError
    }
  }, [user?.id])

  const removeRecent = useCallback(async (mediaType, tmdbId) => {
    try {
      await customerLibraryApi.removeRecent(mediaType, tmdbId)
      setRecent(current => current.filter(entry => (
        entry.mediaType !== mediaType || entry.tmdbId !== Number(tmdbId)
      )))
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Unable to remove this title from Continue Watching.')
      throw requestError
    }
  }, [])

  const recordRecent = useCallback(async item => {
    try {
      const saved = await customerLibraryApi.recordRecent(item)
      setRecent(current => {
        const next = current.filter(entry => !(
          entry.mediaType === saved.mediaType
          && entry.tmdbId === saved.tmdbId
          && entry.seasonNumber === saved.seasonNumber
          && entry.episodeNumber === saved.episodeNumber
        ))
        return [saved, ...next].slice(0, 100)
      })
      setError('')
      return saved
    } catch (requestError) {
      setError(requestError.message || 'Unable to update Recently Watched.')
      throw requestError
    }
  }, [])

  const value = useMemo(() => ({
    watchlist,
    watchlistStatus,
    // True when the list on screen is the on-device guest list.
    isGuestWatchlist: authStatus !== 'authenticated',
    recent,
    recentStatus,
    error,
    addToWatchlist,
    removeFromWatchlist,
    removeRecent,
    recordRecent,
    refreshWatchlist,
    refreshRecent,
    clearError,
  }), [
    watchlist,
    watchlistStatus,
    authStatus,
    recent,
    recentStatus,
    error,
    addToWatchlist,
    removeFromWatchlist,
    removeRecent,
    recordRecent,
    refreshWatchlist,
    refreshRecent,
    clearError,
  ])

  return <CustomerLibraryContext.Provider value={value}>{children}</CustomerLibraryContext.Provider>
}

export function useCustomerLibrary() {
  const context = useContext(CustomerLibraryContext)
  if (!context) throw new Error('useCustomerLibrary must be used within CustomerLibraryProvider.')
  return context
}
