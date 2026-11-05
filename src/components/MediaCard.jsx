import React from 'react'
import { posterUrl, formatRating, getYear } from '../lib/api.js'
import styles from './MediaCard.module.css'

export default function MediaCard({
  item,
  type = 'movie',
  onClick,
  selected,
  variant = 'grid',
  isSaved = false,
  onToggleList,
  libraryBusy = false,
  showMediaTypeBadge = false,
}) {
  const mediaType = item.media_type || type
  const isTV = mediaType === 'tv'
  const title = isTV ? item.name : item.title
  const date = isTV ? item.first_air_date : item.release_date
  const year = getYear(date)
  const rating = formatRating(item.vote_average)
  const poster = posterUrl(item.poster_path)

  return (
    <article className={`${styles.card} ${variant === 'row' ? styles.rowCard : ''} ${selected ? styles.selected : ''}`}>
      <button
        type="button"
        className={styles.cardMain}
        onClick={() => onClick(item)}
        aria-pressed={selected}
        aria-label={`Open ${title}${year ? `, ${year}` : ''}${rating ? `, rated ${rating}` : ''}`}
      >
        <div className={styles.poster}>
          {poster
            ? <img src={poster} alt="" loading="lazy" />
            : <div className={styles.noPoster}>{title?.slice(0, 2)}</div>
          }
        </div>
        <div className={styles.info}>
          {showMediaTypeBadge && (
            <span className={styles.mediaTypeBadge}>{isTV ? 'TV Series' : 'Movie'}</span>
          )}
          {rating && <span className={styles.rating}>★ {rating}</span>}
          <div className={styles.title}>{title}</div>
          {year && <div className={styles.year}>{year}</div>}
        </div>
      </button>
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
