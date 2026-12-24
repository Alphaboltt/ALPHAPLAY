import React from 'react'
import styles from './SeasonalBanner.module.css'

// Honest seasonal module: only renders in December, counting down to
// Christmas Day. No fake claims, no wish-collection we cannot honour.
export default function SeasonalBanner({ now = new Date() }) {
  if (now.getMonth() !== 11) return null
  const christmas = new Date(now.getFullYear(), 11, 25)
  const days = Math.ceil((christmas - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  return (
    <section className={styles.banner} aria-label="Christmas on ALPHAPLAY">
      <div>
        <p className={styles.eyebrow}>Christmas on ALPHAPLAY</p>
        <h2>{days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to Christmas` : 'Merry Christmas'}</h2>
        <p className={styles.text}>Cozy up for the holidays. Family favourites are in Animation &amp; Family and Comedy below.</p>
      </div>
      <span className={styles.mark} aria-hidden="true">A</span>
    </section>
  )
}
