import React, { useEffect, useMemo, useState } from 'react'
import { posterUrl } from '../lib/api.js'
import { computeYearRecap, recapShareText } from '../lib/yearRecap.js'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './YearRecap.module.css'

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

export default function YearRecap({ isAuthenticated, onSignIn, onPlayLatest }) {
  const { recent, recentStatus, refreshRecent, watchlist } = useCustomerLibrary()
  const [shared, setShared] = useState('')
  const recap = useMemo(() => computeYearRecap({ recent, watchlist }), [recent, watchlist])

  useEffect(() => {
    if (isAuthenticated && recentStatus === 'idle') refreshRecent().catch(() => {})
  }, [isAuthenticated, recentStatus, refreshRecent])

  async function share() {
    const text = recapShareText(recap)
    try {
      if (navigator.share) { await navigator.share({ title: `My ${recap.year} on ALPHAPLAY`, text, url: location.origin }); setShared('Shared') }
      else { await navigator.clipboard.writeText(`${text} ${location.origin}`); setShared('Copied') }
    } catch { setShared('') }
  }

  return (
    <section className={styles.card} aria-label={`Your ${recap.year} on ALPHAPLAY`}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.copy}>
        <p className={styles.eyebrow}>ALPHAPLAY Wrapped</p>
        <h2>Your {recap.year} on ALPHAPLAY</h2>
        {!isAuthenticated && <>
          <p>Sign in and your real year builds itself: titles you open, episodes you watch, and what you save to My List. No made-up numbers.</p>
          <div className={styles.actions}><button type="button" className={styles.primary} onClick={onSignIn}>▶ Play</button><button type="button" className={styles.ghost} onClick={onSignIn}>Sign in to start your recap</button></div>
        </>}
        {isAuthenticated && recentStatus === 'loading' && <p>Counting your year…</p>}
        {isAuthenticated && recentStatus !== 'loading' && !recap.hasActivity && <>
          <p>Nothing counted yet this year. Open a movie or episode and it lands here, counted from your own history.</p>
          <button type="button" className={styles.primary} onClick={() => document.getElementById('row-trending-now')?.scrollIntoView({ behavior: 'smooth' })}>Find something to watch</button>
        </>}
        {isAuthenticated && recap.hasActivity && <>
          <div className={styles.stats}>
            <div><strong>{recap.titlesOpened}</strong><span>titles opened</span></div>
            <div><strong>{recap.moviesOpened}</strong><span>movies</span></div>
            <div><strong>{recap.showsOpened}</strong><span>shows</span></div>
            {recap.episodesOpened > 0 && <div><strong>{recap.episodesOpened}</strong><span>episodes</span></div>}
            <div><strong>{recap.savedToList}</strong><span>saved to My List</span></div>
            {recap.activeMonths > 0 && <div><strong>{recap.activeMonths}</strong><span>active months</span></div>}
          </div>
          <p className={styles.detail}>
            {recap.topTitle && <>Most opened: <b>{recap.topTitle.title}</b>. </>}
            {recap.busiestMonth !== null && recap.activeMonths > 1 && <>Busiest month: <b>{MONTHS[recap.busiestMonth]}</b>. </>}
            {recap.firstTitle && <>First this year: <b>{recap.firstTitle.title}</b>.</>}
          </p>
          <div className={styles.actions}>
            {recap.latestTitle && onPlayLatest && <button type="button" className={styles.primary} onClick={() => onPlayLatest(recap.latestTitle)}>▶ Play {recap.latestTitle.title}</button>}
            <button type="button" className={styles.ghost} onClick={share}>Share my recap</button>
            {shared && <span role="status">{shared}</span>}
          </div>
          {recap.capped && <p className={styles.note}>Counted from your latest 100 history entries.</p>}
        </>}
      </div>
      <div className={styles.posters} aria-hidden="true">
        {recap.posters.length
          ? recap.posters.map((item, i) => <img key={`${item.mediaType}:${item.tmdbId}`} src={posterUrl(item.posterPath)} alt="" loading="lazy" style={{ '--tilt': `${(i - 2) * 5}deg`, zIndex: i }} />)
          : <span className={styles.yearMark}>{recap.year}</span>}
      </div>
    </section>
  )
}
