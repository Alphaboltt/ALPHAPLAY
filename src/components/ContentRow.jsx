import React, { useRef } from 'react'
import MediaCard from './MediaCard.jsx'
import styles from './ContentRow.module.css'

export default function ContentRow({
  title,
  items,
  selectedId,
  onSelect,
  onPlay,
  type = 'movie',
  savedItems,
  onToggleList,
  libraryBusy,
  badge = null,
}) {
  const rowRef = useRef(null)
  if (!items?.length) return null

  function scroll(direction) {
    rowRef.current?.scrollBy({
      left: direction * Math.max(280, rowRef.current.clientWidth * 0.78),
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
        {items.map(item => (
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
            badge={badge}
          />
        ))}
      </div>
    </section>
  )
}
