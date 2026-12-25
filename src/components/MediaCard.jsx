import React, { useEffect, useRef, useState } from 'react'
import { posterUrl, formatRating, getYear } from '../lib/api.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import { useHoverTrailerPreview } from './useHoverTrailerPreview.js'
import { isComingSoon } from '../lib/catalogQuality.js'
import styles from './MediaCard.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w500'
function isRecent(item) {
  const d = item.release_date || item.first_air_date
  if (!d) return false
  const days = (Date.now() - new Date(d).getTime()) / 86400000
  return days >= -30 && days <= 120
}

export function backdropUrl(path) {
  if (!path) return null
  return BACKDROP_BASE + path
}

export default function MediaCard({
  item,
  type = 'movie',
  onClick,
  onPlay,
  selected,
  variant = 'grid',
  isSaved = false,
  onToggleList,
  libraryBusy = false,
  showMediaTypeBadge = false,
  badge = null,
}) {
  const mediaType = item.media_type || type
  const isTV = mediaType === 'tv'
  const title = isTV ? item.name : item.title
  const date = isTV ? item.first_air_date : item.release_date
  const year = getYear(date)
  const rating = formatRating(item.vote_average)
  const poster = posterUrl(item.poster_path)
  const isRow = variant === 'row'
  const landscape = isRow ? (backdropUrl(item.backdrop_path) || poster) : poster

  // Row (landscape) cards get the Netflix hover preview: dwell briefly and
  // the backdrop crossfades into the muted trailer; leaving stops it.
  const {
    previewVideo,
    onMouseEnter: previewEnter,
    onMouseLeave: previewLeave,
    onPreviewUnavailable,
  } = useHoverTrailerPreview({ mediaType: isTV ? 'tv' : 'movie', id: item.id, enabled: isRow })

  // 1Flow hover expansion: dwell expands the card in-flow so neighbours
  // shift smoothly; touch first tap expands, second tap opens.
  const [expanded, setExpanded] = useState(false)
  const expandTimer = useRef(null)
  useEffect(() => () => clearTimeout(expandTimer.current), [])
  function handleEnter() {
    previewEnter?.()
    clearTimeout(expandTimer.current)
    expandTimer.current = setTimeout(() => setExpanded(true), 380)
  }
  function handleLeave() {
    previewLeave?.()
    clearTimeout(expandTimer.current)
    setExpanded(false)
  }
  function handleMainClick() {
    const touch = typeof window !== 'undefined'
      && window.matchMedia?.('(hover: none)').matches
    if (isRow && touch && !expanded) { setExpanded(true); return }
    onClick(item)
  }

  return (
    <article
      className={`${styles.card} ${isRow ? styles.rowCard : ''} ${selected ? styles.selected : ''} ${previewVideo ? styles.previewing : ''} ${expanded ? styles.expanded : ''}`}
      onMouseEnter={isRow ? handleEnter : undefined}
      onMouseLeave={isRow ? handleLeave : undefined}
    >
      <button
        type="button"
        className={styles.cardMain}
        onClick={handleMainClick}
        aria-pressed={selected}
        aria-label={`Open ${title}${year ? `, ${year}` : ''}${rating ? `, rated ${rating}` : ''}`}
      >
        <div className={isRow ? styles.landscape : styles.poster}>
          {landscape
            ? <img src={landscape} alt="" loading="lazy" decoding="async" fetchPriority="low" />
            : <div className={styles.noPoster}>{title?.slice(0, 2)}</div>
          }
          {isRow && previewVideo && (
            <TrailerPlayer
              key={previewVideo.key}
              videoId={previewVideo.key}
              title={title}
              mutedAutoplay
              fill
              onUnavailable={onPreviewUnavailable}
            />
          )}
          {badge === 'top10' && <span className={styles.topBadge}>TOP<br />10</span>}
          {(badge === 'recently-added' || isRecent(item)) && <span className={styles.recentBadge}>Recently added</span>}
          {isComingSoon(item) && <span className={styles.comingSoonBadge}>Coming soon</span>}
        </div>
        {!isRow && (
          <div className={styles.info}>
            {showMediaTypeBadge && (
              <span className={styles.mediaTypeBadge}>{isTV ? 'TV Series' : 'Movie'}</span>
            )}
            {rating && <span className={styles.rating}>★ {rating}</span>}
            <div className={styles.title}>{title}</div>
            {year && <div className={styles.year}>{year}</div>}
          </div>
        )}
      </button>
      {isRow && expanded && (
        <div className={styles.expandPanel}>
          <div className={styles.expandTitle}>{title}</div>
          <div className={styles.expandMeta}>
            {rating && <span className={styles.expandRating}>★ {rating}</span>}
            {year && <span>{year}</span>}
            <span className={styles.expandHd}>HD</span>
            <span>{isTV ? 'Series' : 'Movie'}</span>
          </div>
          {item.overview && <p className={styles.expandOverview}>{item.overview}</p>}
          <div className={styles.expandActions}>
            <button type="button" className={styles.expandPlay}
              onClick={() => (onPlay ? onPlay(item) : onClick(item))}
              aria-label={`Play ${title}`}>▶ Play</button>
            {onToggleList && (
              <button type="button" className={styles.expandIcon}
                onClick={() => onToggleList(item, type)} disabled={libraryBusy}
                aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${title}`}
                title="My List">{isSaved ? '✓' : '+'}</button>
            )}
            <button type="button" className={styles.expandIcon}
              onClick={() => onClick(item)} aria-label={`More info about ${title}`}
              title="More Info">ⓘ</button>
          </div>
        </div>
      )}
      {isRow && !expanded && (
        <span className={styles.hoverActions}>
          <button
            type="button"
            className={styles.playButton}
            onClick={() => (onPlay ? onPlay(item) : onClick(item))}
            aria-label={`Play ${title}`}
            title="Play"
          >
            <span aria-hidden="true">▶</span>
          </button>
          <button
            type="button"
            className={styles.infoButton}
            onClick={() => onClick(item)}
            aria-label={`More info about ${title}`}
            title="More Info"
          >
            <span aria-hidden="true">ⓘ</span>
          </button>
        </span>
      )}
      {onToggleList && (
        <button
          type="button"
          className={`${styles.listButton} ${isSaved ? styles.saved : ''}`}
          onClick={() => onToggleList(item, type)}
          disabled={libraryBusy}
          aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${title}`}
          aria-pressed={isSaved}
          title={isSaved ? 'Remove from My List' : 'Add to My List'}
        >
          <span aria-hidden="true">{isSaved ? '✓' : '+'}</span>
        </button>
      )}
    </article>
  )
}
