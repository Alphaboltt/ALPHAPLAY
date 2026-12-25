import React, { useEffect, useRef, useState } from 'react'
import { snowMode } from './Snowfall.jsx'
import { posterUrl } from '../lib/api.js'
import styles from './SeasonalBanner.module.css'

// Holiday panel, 1Flow style. Only renders in December; posters are real
// TMDB artwork passed from the homepage rows, no fake collection claims.
export default function SeasonalBanner({ now = new Date(), items = [], onSelect, onOpenAll }) {
  const [offset, setOffset] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [mode, setModeState] = useState(snowMode)
  const settingsRef = useRef(null)
  useEffect(() => {
    if (!settingsOpen) return
    const onDown = e => { if (!settingsRef.current?.contains(e.target)) setSettingsOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setSettingsOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [settingsOpen])
  function setMode(v) {
    setModeState(v)
    try { localStorage.setItem('alphaplay-snow', String(v)) } catch {}
    window.dispatchEvent(new CustomEvent('alphaplay-snow-mode', { detail: v }))
  }
  if (now.getMonth() !== 11) return null
  const christmas = new Date(now.getFullYear(), 11, 25)
  const days = Math.ceil((christmas - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000)
  const pool = items.filter(i => i.poster_path)
  const posters = pool.length ? Array.from({length:Math.min(5,pool.length)},(_,i)=>pool[(offset+i)%pool.length]) : []
  return (
    <section className={styles.banner} aria-label="Christmas on ALPHAPLAY">
      <div className={styles.lights} aria-hidden="true">
        {Array.from({ length: 28 }).map((_, i) => <span key={i} style={{ '--i': i }} />)}
      </div>
      <div className={styles.copy}>
        <p className={styles.eyebrow}>{days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to Christmas` : 'Merry Christmas!'}</p>
        <h2>Cozy up for the holidays.</h2>
        <p className={styles.text}>Warm family films, classics, and new favorites to share.</p>
        <button type="button" className={styles.collection} onClick={() => (onOpenAll ? onOpenAll() : posters[0] && onSelect?.(posters[0]))}>
          {posters[0] && <img src={posterUrl(posters[0].poster_path, true)} alt="" loading="lazy" />}
          <span className={styles.collectionCopy}><strong>Holiday Picks</strong><small>{pool.length >= 40 ? '40+ festive titles' : `${pool.length} festive titles`} · Tap to browse</small></span>
          <span className={styles.collectionArrow} aria-hidden="true">›</span>
        </button>
        <div className={styles.bannerActions}>
          <button type="button" onClick={() => setOffset(o => o + 5)}>Shuffle picks</button>
          <button type="button" onClick={() => (onOpenAll ? onOpenAll() : posters[0] && onSelect?.(posters[0]))}>Open all</button>
        </div>
      </div>
      <div className={styles.snow} aria-hidden="true">{Array.from({length:36}).map((_,i)=><span key={i} style={{'--x':`${(i*37)%100}%`,'--d':`${6+(i%7)}s`,'--delay':`${-(i%9)}s`}} />)}</div>
      <div className={styles.posters} aria-hidden={!onSelect}>
        {posters.map((item, i) => (
          <button key={item.id} type="button" className={styles.poster} style={{ '--r': `${(i - 2) * 5}deg`, zIndex: i }}
            onClick={() => onSelect?.(item)} aria-label={`Open ${item.title || item.name}`}>
            <img src={posterUrl(item.poster_path, true)} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <div className={styles.trees} aria-hidden="true">▲ ▲ ▲</div>
      <div className={styles.settings} ref={settingsRef}>
        <button type="button" className={styles.settingsTrigger} onClick={() => setSettingsOpen(o => !o)} aria-expanded={settingsOpen} aria-label="Christmas settings" title="Christmas">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d="M12 3 7 10h3l-4 6h12l-4-6h3L12 3Z" /><path d="M12 16v5" /></svg>
        </button>
        {settingsOpen && <div className={styles.popover} role="dialog" aria-label="Christmas settings">
          <div className={styles.popHead}><strong>Christmas</strong></div>
          <div className={styles.segmented} role="group" aria-label="Snow mode">
            {['Full', 'Calm', 'Off'].map(label => {
              const v = ['Off', 'Calm', 'Full'].indexOf(label)
              return <button key={label} type="button" className={mode === v ? styles.segActive : ''} aria-pressed={mode === v} onClick={() => setMode(v)}>{label}</button>
            })}
          </div>
          <label className={`${styles.sliderRow} ${mode === 0 ? styles.sliderOff : ''}`}>
            <span>Snow</span><span className={styles.sliderWord}>{mode === 2 ? 'Full' : mode === 1 ? 'Light' : 'Off'}</span>
            <input aria-label="Snow amount" type="range" min="0" max="2" step="1" value={mode} disabled={mode === 0} onChange={e => setMode(Number(e.target.value))} />
          </label>
          <button type="button" className={styles.shakeBtn} onClick={() => window.dispatchEvent(new Event('alphaplay-snow-shake'))}>Shake the snow globe</button>
        </div>}
      </div>
    </section>
  )
}
