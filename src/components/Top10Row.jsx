import React, { useRef } from 'react'
import { formatRating, getYear, posterUrl } from '../lib/api.js'
import { backdropUrl } from './MediaCard.jsx'
import styles from './Top10Row.module.css'

export default function Top10Row({
  title,
  items,
  type = 'movie',
  onSelect,
  savedItems,
  onToggleList,
  libraryBusy,
}) {
  const rowRef = useRef(null)
  const topItems = (items || []).slice(0, 10)
  if (!topItems.length) return null

  function scroll(direction) {
    rowRef.current?.scrollBy({
      left: direction * Math.max(300, rowRef.current.clientWidth * 0.78),
      behavior: 'smooth',
    })
  }

  return (
    <section className={styles.section} aria-label={title}>
      <div className={styles.heading}>
        <h2>{title}</h2>
        <div className={styles.arrows}>
          <button onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`}>‹</button>
          <button
            className={styles.chevronNext}
            onClick={() => scroll(1)}
            aria-label={`Scroll ${title} right`}
          >›</button>
        </div>
      </div>
      <div className={styles.row} ref={rowRef} tabIndex={0} aria-label={`${title} titles`}>
        {topItems.map((item, index) => {
          const isTV = (item.media_type || type) === 'tv'
          const itemTitle = isTV ? item.name : item.title
          const year = getYear(isTV ? item.first_air_date : item.release_date)
          const rating = formatRating(item.vote_average)
          const image = backdropUrl(item.backdrop_path) || posterUrl(item.poster_path)
          const savedKey = `${isTV ? 'TV' : 'MOVIE'}:${item.id}`
          const isSaved = savedItems?.has(savedKey)
          return (
            <article key={`${item.media_type || type}-${item.id}`} className={styles.entry}>
              <span className={styles.numeral} aria-hidden="true">{index + 1}</span>
              <div className={styles.cardWrap}>
                <button
                  type="button"
                  className={styles.cardMain}
                  onClick={() => onSelect(item)}
                  aria-label={`Number ${index + 1}: Open ${itemTitle}${year ? `, ${year}` : ''}${rating ? `, rated ${rating}` : ''}`}
                >
                  <span className={styles.landscape}>
                    {image
                      ? <img src={image} alt="" loading="lazy" />
                      : <span className={styles.noPoster}>{itemTitle?.slice(0, 2)}</span>}
                    <span className={styles.topBadge}>TOP 10</span>
                    <span className={styles.cardLabel}>{itemTitle}{year ? ` · ${year}` : ''}</span>
                  </span>
                </button>
                {onToggleList && (
                  <button
                    type="button"
                    className={`${styles.listButton} ${isSaved ? styles.saved : ''}`}
                    onClick={() => onToggleList(item, isTV ? 'tv' : type)}
                    disabled={libraryBusy}
                    aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${itemTitle}`}
                    aria-pressed={isSaved}
                    title={isSaved ? 'Remove from My List' : 'Add to My List'}
                  >
                    <span aria-hidden="true">{isSaved ? '✓' : '+'}</span>
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
