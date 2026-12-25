import React from 'react'
import styles from './ComingSoon.module.css'

export default function ComingSoon({ title, blurb, onBrowseHome }) {
  return (
    <section className={styles.page} aria-label={title}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Coming soon</p>
        <h1>{title}</h1>
        <p className={styles.blurb}>{blurb}</p>
        <button type="button" className={styles.cta} onClick={onBrowseHome}>
          Back to Home
        </button>
      </div>
    </section>
  )
}
