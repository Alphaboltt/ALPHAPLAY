import React, { useRef, useState } from 'react'
import MediaCard from './MediaCard.jsx'
import styles from './Top10Row.module.css'

// 1Flow Top 10: giant outlined numeral behind a portrait poster,
// red Recently added at poster bottom, hover floats the landscape card.
export default function Top10Row({ title, items, type = 'movie', onSelect, onPlay, savedItems, onToggleList, libraryBusy }) {
  const rowRef = useRef(null)
  const [page, setPage] = useState(0)
  const topItems = (items || []).slice(0, 10)
  if (!topItems.length) return null
  const pages = 3
  function scroll(direction) {
    rowRef.current?.scrollBy({ left: direction * rowRef.current.clientWidth * 0.92, behavior: 'smooth' })
  }
  function onScroll() {
    const el = rowRef.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    setPage(max > 0 ? Math.min(pages - 1, Math.round((el.scrollLeft / max) * (pages - 1))) : 0)
  }
  return (
    <section className={styles.section} aria-label={title}>
      <div className={styles.heading}>
        <div className={styles.headingLeft}>
          <h2>{title}</h2>
          <button type="button" className={styles.explore} onClick={() => scroll(1)}>Explore All <span aria-hidden="true">›</span></button>
        </div>
        <div className={styles.dashes} aria-hidden="true">
          {Array.from({ length: pages }).map((_, i) => <span key={i} className={i === page ? styles.dashActive : ''} />)}
        </div>
      </div>
      <div className={styles.rowWrap}>
        <button type="button" className={`${styles.arrow} ${styles.arrowLeft}`} onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`}>‹</button>
        <div className={styles.row} data-row-scroll ref={rowRef} onScroll={onScroll} tabIndex={0} aria-label={`${title} titles`}>
          {topItems.map((item, index) => {
            const isTV = (item.media_type || type) === 'tv'
            return (
              <article key={`${item.media_type || type}-${item.id}`} className={styles.entry}>
                <span className={styles.numeral} aria-hidden="true">{index + 1}</span>
                <div className={styles.cardWrap}>
                  <MediaCard item={item} type={isTV ? 'tv' : type} variant="row" portraitBase badge="top10"
                    onClick={onSelect} onPlay={onPlay}
                    isSaved={savedItems?.has(`${isTV ? 'TV' : 'MOVIE'}:${item.id}`)}
                    onToggleList={onToggleList} libraryBusy={libraryBusy} />
                </div>
              </article>
            )
          })}
        </div>
        <button type="button" className={`${styles.arrow} ${styles.arrowRight}`} onClick={() => scroll(1)} aria-label={`Scroll ${title} right`}>›</button>
      </div>
    </section>
  )
}
