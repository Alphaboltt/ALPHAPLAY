import React, { useEffect, useMemo, useState } from 'react'
import styles from './Snowfall.module.css'
// Festive snow only, no page button. Mode/shake are controlled from the
// Christmas banner settings popover via window events + localStorage.
export function snowMode() {
  try {
    const raw = localStorage.getItem('alphaplay-snow')
    const v = raw === null ? null : Number(raw)
    return [0, 1, 2].includes(v) ? v : (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2)
  } catch { return 2 }
}
export default function Snowfall() {
  const festive = new Date().getMonth() === 11
  const [mode, setMode] = useState(snowMode)
  const [burst, setBurst] = useState(0)
  useEffect(() => {
    const onMode = e => setMode(e.detail)
    const onShake = () => { setBurst(b => b + 1); setTimeout(() => setBurst(0), 2600) }
    window.addEventListener('alphaplay-snow-mode', onMode)
    window.addEventListener('alphaplay-snow-shake', onShake)
    return () => { window.removeEventListener('alphaplay-snow-mode', onMode); window.removeEventListener('alphaplay-snow-shake', onShake) }
  }, [])
  const count = burst ? 110 : mode === 2 ? 110 : mode === 1 ? 42 : 0
  const flakes = useMemo(() => Array.from({ length: 110 }, (_, i) => ({ left: (i * 37.7) % 100, size: 2 + (i % 5), dur: 7 + (i % 11), delay: -(i % 13), drift: ((i % 9) - 4) * 14, op: .35 + ((i % 6) / 10) })), [])
  if (!festive || !count) return null
  return <div key={burst} className={`${styles.snow} ${burst ? styles.shaking : ''}`} aria-hidden="true">{flakes.slice(0, count).map((f, i) => <span key={i} style={{ left: `${f.left}%`, width: f.size, height: f.size, opacity: f.op, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, '--drift': `${f.drift}px` }} />)}</div>
}
