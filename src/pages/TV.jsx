import React, { useState, useEffect } from 'react'
import { api } from '../lib/api.js'
import { TV_PAGE_GENRE_ROWS } from '../lib/homepageDiscovery.js'
import { cleanRow } from '../lib/catalogQuality.js'
import CinematicHero from '../components/CinematicHero.jsx'
import ContentRow from '../components/ContentRow.jsx'
import Top10Row from '../components/Top10Row.jsx'
import ContinueWatchingRow from '../components/ContinueWatchingRow.jsx'
import SeasonPicker from '../components/SeasonPicker.jsx'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './Movies.module.css'

function persist(key, val) { try { sessionStorage.setItem(key, JSON.stringify(val)) } catch {} }
function hydrate(key) { try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null } catch { return null } }
const list = r => (r.status === 'fulfilled' ? cleanRow(r.value.results || [], 'tv') : [])

export default function TV({ initialShow = null, initialEpisode = null, onInitialShowHandled, onWatchEpisode, onSignIn, onContinueWatching }) {
  const { isAuthenticated } = useCustomerAuth()
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [rows, setRows] = useState({})
  const [genreRows, setGenreRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroDetails, setHeroDetails] = useState(null)
  const [selected, setSelected] = useState(() => initialShow || hydrate('tv_selected'))
  const [showPicker, setShowPicker] = useState(() => Boolean(initialShow || hydrate('tv_selected')))
  const savedItems = new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`))
  const heroShows = (rows.popular || []).slice(0, 10)
  const heroShow = heroShows[heroIndex]

  async function load() {
    setLoading(true); setError('')
    const [trending, popular, topRated, airing, onAir, ...genres] = await Promise.allSettled([
      api.trendingTV(1), api.popularTV(1), api.topRatedTV(1), api.airingTodayTV(1), api.onAirTV(1),
      ...TV_PAGE_GENRE_ROWS.map(row => api.discoverTV({ genre: row.id, sort: 'popularity.desc' })),
    ])
    setRows({ trending: list(trending), popular: list(popular), topRated: list(topRated), airing: list(airing), onAir: list(onAir) })
    // Random hero per load from trending Top 10; #N is its real position.
    const pool = Math.min(list(popular).length, 10)
    if (pool) setHeroIndex(Math.floor(Math.random() * pool))
    setGenreRows(TV_PAGE_GENRE_ROWS.map((row, i) => ({ ...row, items: list(genres[i]) })).filter(row => row.items.length))
    if (trending.status === 'rejected') setError(trending.reason?.message || 'TV shows are unavailable right now.')
    setLoading(false)
  }
  useEffect(() => { load()
    const m = new URLSearchParams(window.location.search).get('m')?.match(/^tv:(\d+)$/)
    if (m) selectShow({ id: Number(m[1]) })
  }, [])
  useEffect(() => {
    if (!heroShow) { setHeroDetails(null); return undefined }
    let active = true
    api.tvPresentationDetails(heroShow.id).then(d => { if (active) setHeroDetails(d) }).catch(() => {})
    return () => { active = false }
  }, [heroShow?.id])
  useEffect(() => {
    if (!initialShow) return
    setSelected(initialShow); persist('tv_selected', initialShow); setShowPicker(true)
    if (initialEpisode?.season && initialEpisode?.episode) handlePlay(initialEpisode.season, initialEpisode.episode, initialShow)
    onInitialShowHandled?.()
  }, [initialShow])

  function selectShow(item) {
    setSelected(item); persist('tv_selected', item); setShowPicker(true)
    const url = new URL(window.location.href); url.searchParams.set('m', `tv:${item.id}`); window.history.replaceState(window.history.state, '', url)
  }
  function closePicker() {
    setShowPicker(false)
    const url = new URL(window.location.href); url.searchParams.delete('m'); window.history.replaceState(window.history.state, '', url)
  }
  function handlePlay(season, episode, show = selected) {
    if (show) onWatchEpisode?.(show.id, season, episode, show)
  }
  async function toggleList(item) {
    if (!isAuthenticated) { onSignIn?.(); return }
    setLibraryBusy(true)
    try {
      if (savedItems.has(`TV:${item.id}`)) await removeFromWatchlist('TV', item.id)
      else await addToWatchlist({ mediaType: 'TV', tmdbId: item.id, title: item.name, posterPath: item.poster_path || null })
    } catch {} finally { setLibraryBusy(false) }
  }
  const top10Ids = new Set((rows.popular || []).slice(0, 10).map(item => item.id))
  const rowProps = { type: 'tv', onSelect: selectShow, onPlay: selectShow, savedItems, onToggleList: toggleList, libraryBusy, top10Ids }

  return (
    <div className={styles.moviesPage}>
      <CinematicHero item={heroShow} details={heroDetails} mediaType="tv" previewEnabled={!showPicker}
        index={heroIndex} total={heroShows.length}
        onWatch={selectShow} onMoreInfo={selectShow}
        onPrevious={() => setHeroIndex(i => (i - 1 + heroShows.length) % heroShows.length)}
        onNext={() => setHeroIndex(i => (i + 1) % Math.max(heroShows.length, 1))}
        onChoose={setHeroIndex} loading={loading} error={error} onRetry={load} />
      {selected && showPicker && (
        <div id="season-picker-anchor">
          <SeasonPicker show={selected} onPlay={handlePlay} isSaved={savedItems.has(`TV:${selected.id}`)}
            onToggleList={() => toggleList(selected)} libraryBusy={libraryBusy} onSelectRelated={selectShow} onClose={closePicker} />
        </div>
      )}
      <div className={styles.rows}>
        {error && <p className={styles.discoveryError} role="alert">{error}<button type="button" onClick={load}>Retry</button></p>}
        <ContinueWatchingRow isAuthenticated={isAuthenticated} onResume={onContinueWatching} onSignIn={onSignIn} />
        <ContentRow title="Trending TV Shows" items={rows.trending || []} {...rowProps} />
        <ContentRow title="Popular TV Shows" items={rows.popular || []} {...rowProps} />
        <Top10Row title="Top 10 TV Shows Today" items={rows.popular || []} type="tv" onSelect={selectShow} onPlay={selectShow} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
        <ContentRow title="Top Rated TV Shows" items={rows.topRated || []} {...rowProps} />
        <ContentRow title="Airing Today" items={rows.airing || []} {...rowProps} />
        <ContentRow title="Currently On The Air" items={rows.onAir || []} {...rowProps} />
        {genreRows.map(row => <ContentRow key={row.id} title={row.label} items={row.items} {...rowProps} />)}
      </div>
    </div>
  )
}
