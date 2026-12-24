import React from 'react'
import ContentRow from './ContentRow.jsx'
import styles from './RecentlyAddedRow.module.css'

export default function RecentlyAddedRow({
  items,
  loading,
  error,
  onRetry,
  onSelect,
  onPlay,
  savedItems,
  onToggleList,
  libraryBusy,
}) {
  if (!loading && !error && items.length) {
    return (
      <ContentRow
        title="Recently Added"
        items={items}
        onSelect={onSelect}
        onPlay={onPlay}
        savedItems={savedItems}
        onToggleList={onToggleList}
        libraryBusy={libraryBusy}
        badge="recently-added"
      />
    )
  }

  // Nothing published yet: keep the home rails dense instead of an empty box.
  if (!loading && !error) return null

  return (
    <section className={styles.section} aria-label="Recently Added">
      <div className={styles.heading}>
        <h2>Recently Added</h2>
      </div>
      {loading
        ? <p className={styles.state} role="status">Loading recently added titles…</p>
        : error
          ? (
            <p className={styles.state} role="alert">
              Recently added titles are unavailable: {error}
              <button type="button" onClick={onRetry}>Retry</button>
            </p>
          )
          : <p className={styles.state}>No published titles are available in the ALPHAPLAY catalogue yet.</p>}
    </section>
  )
}
