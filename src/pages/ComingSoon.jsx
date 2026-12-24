import React from 'react'
import styles from './ComingSoon.module.css'

// Complete-looking section shell with an honest no-source state: the
// layout, categories and status are real, but no fake channels, fixtures
// or scores are shown until a licensed source is connected.
export default function ComingSoon({ title, blurb, categories = [], features = [], onBrowseHome }) {
  return (
    <section className={styles.page} aria-label={`${title} coming soon`}>
      <div className={styles.intro}>
        <p className={styles.eyebrow}>Coming soon</p>
        <h1>{title}</h1>
        <p className={styles.blurb}>{blurb}</p>
        {categories.length > 0 && (
          <ul className={styles.chips} aria-label={`${title} categories planned`}>
            {categories.map(category => (
              <li key={category}>{category}</li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.statusCard} role="status">
        <span className={styles.statusDot} aria-hidden="true" />
        <div>
          <strong>No licensed source connected yet</strong>
          <p>
            {title} will open here once ALPHAPLAY has an authorised provider for it.
            Until then there is nothing to watch in this section, and we would rather
            say so than show placeholder streams.
          </p>
        </div>
      </div>

      {features.length > 0 && (
        <div className={styles.featureGrid}>
          {features.map(feature => (
            <article key={feature.title} className={styles.featureCard}>
              <h2>{feature.title}</h2>
              <p>{feature.text}</p>
            </article>
          ))}
        </div>
      )}

      <button type="button" className={styles.cta} onClick={onBrowseHome}>
        Browse movies &amp; TV
      </button>
    </section>
  )
}
