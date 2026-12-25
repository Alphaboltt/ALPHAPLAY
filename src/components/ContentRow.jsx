import React, { useRef, useState } from 'react'
import MediaCard from './MediaCard.jsx'
import styles from './ContentRow.module.css'

export default function ContentRow({
  title, items, selectedId, onSelect, onPlay, type = 'movie',
  savedItems, onToggleList, libraryBusy, badge = null, top10Ids = null,
}) {
  const rowRef = useRef(null)
  const [page, setPage] = useState(0)
  if (!items?.length) return null
  const pages = Math.max(1, Math.ceil(items.length / 5))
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
          {Array.from({ length: pages }).map((_, i) => (
            <span key={i} className={i === page ? styles.dashActive : ''} />
          ))}
        </div>
      </div>
      <div className={styles.rowWrap}>
        <button type="button" className={`${styles.arrow} ${styles.arrowLeft}`} onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`}>‹</button>
        <div className={styles.row} data-row-scroll ref={rowRef} onScroll={onScroll} tabIndex={0} aria-label={`${title} titles`}>
          {items.map((item, index) => (
            <MediaCard
              key={`${item.media_type || type}-${item.id}`}
              item={item}
              type={item.media_type === 'tv' ? 'tv' : type}
              variant="row"
              onClick={onSelect}
              onPlay={onPlay}
              selected={item.id === selectedId}
              isSaved={savedItems?.has(`${item.media_type === 'tv' ? 'TV' : 'MOVIE'}:${item.id}`)}
              onToggleList={onToggleList}
              libraryBusy={libraryBusy}
              badge={top10Ids ? (top10Ids.has(item.id) ? 'top10' : null) : (badge === 'top10' && index >= 10 ? null : badge)}
            />
          ))}
        </div>
        <button type="button" className={`${styles.arrow} ${styles.arrowRight}`} onClick={() => scroll(1)} aria-label={`Scroll ${title} right`}>›</button>
      </div>
    </section>
  )
}
