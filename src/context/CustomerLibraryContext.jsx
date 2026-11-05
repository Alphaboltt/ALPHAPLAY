import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useCustomerAuth } from './CustomerAuthContext.jsx'
import { customerLibraryApi } from '../lib/customerLibrary.js'

const CustomerLibraryContext = createContext(null)

export function CustomerLibraryProvider({ children }) {
  const { user, status: authStatus } = useCustomerAuth()
  const [watchlist, setWatchlist] = useState([])
  const [watchlistStatus, setWatchlistStatus] = useState('idle')
  const [recent, setRecent] = useState([])
  const [recentStatus, setRecentStatus] = useState('idle')
  const [error, setError] = useState('')
  const latestUserId = useRef(null)

  const refreshWatchlist = useCallback(async () => {
    if (!user?.id) return []
    setWatchlistStatus('loading')
    setError('')
    try {
      const items = await customerLibraryApi.getWatchlist()
      if (latestUserId.current === user.id) {
        setWatchlist(items)
        setWatchlistStatus('loaded')
      }
      return items
    } catch (requestError) {
      if (latestUserId.current === user.id) {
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
    setWatchlist([])
    setRecent([])
    setWatchlistStatus('idle')
    setRecentStatus('idle')
    setError('')

    if (authStatus === 'authenticated' && user?.id) {
      refreshWatchlist().catch(() => {})
    }
  }, [authStatus, user?.id, refreshWatchlist])

  const addToWatchlist = useCallback(async item => {
    try {
      const saved = await customerLibraryApi.addToWatchlist(item)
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
  }, [])

  const removeFromWatchlist = useCallback(async (mediaType, tmdbId) => {
    try {
      await customerLibraryApi.removeFromWatchlist(mediaType, tmdbId)
      setWatchlist(current => current.filter(entry => (
        entry.mediaType !== mediaType || entry.tmdbId !== Number(tmdbId)
      )))
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Unable to remove this title from My List.')
      throw requestError
    }
  }, [])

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
