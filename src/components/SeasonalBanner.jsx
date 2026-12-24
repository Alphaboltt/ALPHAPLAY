import React from 'react'
import { posterUrl } from '../lib/api.js'
import styles from './SeasonalBanner.module.css'

// Holiday panel, 1Flow style. Only renders in December; posters are real
// TMDB artwork passed from the homepage rows, no fake collection claims.
export default function SeasonalBanner({ now = new Date(), items = [], onSelect }) {
  if (now.getMonth() !== 11) return null
  const christmas = new Date(now.getFullYear(), 11, 25)
  const days = Math.ceil((christmas - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  const posters = items.filter(i => i.poster_path).slice(0, 5)
  return (
    <section className={styles.banner} aria-label="Christmas on ALPHAPLAY">
      <div className={styles.lights} aria-hidden="true">
        {Array.from({ length: 28 }).map((_, i) => <span key={i} style={{ '--i': i }} />)}
      </div>
      <div className={styles.copy}>
        <p className={styles.eyebrow}>{days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to Christmas` : 'Merry Christmas'}</p>
        <h2>Cozy up for the holidays.</h2>
        <p className={styles.text}>Warm family films, classics, and new favorites to share.</p>
        <div className={styles.collection}>
          <strong>Holiday Picks collection</strong>
          <span>Family favourites below in Animation &amp; Family and Comedy</span>
        </div>
      </div>
      <div className={styles.posters} aria-hidden={!onSelect}>
        {posters.map((item, i) => (
          <button key={item.id} type="button" className={styles.poster} style={{ '--r': `${(i - 2) * 5}deg`, zIndex: i }}
            onClick={() => onSelect?.(item)} aria-label={`Open ${item.title || item.name}`}>
            <img src={posterUrl(item.poster_path, true)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <div className={styles.trees} aria-hidden="true">▲ ▲ ▲</div>
    </section>
  )
}
