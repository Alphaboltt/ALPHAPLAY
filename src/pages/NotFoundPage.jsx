import React from 'react'
import styles from './NotFoundPage.module.css'

export function NotFoundPage({ onBrowse, onSearch }) {
  return (
    <section className={styles.page} aria-label="Page not found">
      <div className={styles.card}>
        <p className={styles.code} aria-hidden="true">
          404
        </p>
        <h1>Page not found</h1>
        <p className={styles.blurb}>
          This page does not exist, or it may have moved. Head back home to keep browsing, or search for the
          title you were looking for.
        </p>
        <div className={styles.actions}>
          {onBrowse ? (
            <button type="button" className={styles.primary} onClick={onBrowse}>
              Back to Home
            </button>
          ) : (
            <a className={styles.primary} href="/">
              Back to Home
            </a>
          )}
          {onSearch ? (
            <button type="button" className={styles.secondary} onClick={onSearch}>
              Search
            </button>
          ) : (
            <a className={styles.secondary} href="/search">
              Search
            </a>
          )}
        </div>
      </div>
    </section>
  )
}

export default NotFoundPage
