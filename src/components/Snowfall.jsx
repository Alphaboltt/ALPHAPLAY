import React, { useEffect, useRef, useState } from 'react'
import styles from './Snowfall.module.css'
// Festive snow only, no page button. Mode/shake are controlled from the
// Christmas banner settings popover via window events + localStorage.
// Like 1Flow, snow follows the mouse: global pointer velocity becomes a
// wind that streaks every flake, decaying over ~1-3s after movement stops.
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
  const canvasRef = useRef(null)
  useEffect(() => {
    const onMode = e => setMode(e.detail)
    const onShake = () => { setBurst(b => b + 1); setTimeout(() => setBurst(0), 2600) }
    window.addEventListener('alphaplay-snow-mode', onMode)
    window.addEventListener('alphaplay-snow-shake', onShake)
    return () => { window.removeEventListener('alphaplay-snow-mode', onMode); window.removeEventListener('alphaplay-snow-shake', onShake) }
  }, [])
  const count = burst ? 110 : mode === 2 ? 110 : mode === 1 ? 42 : 0
  useEffect(() => {
    const canvas = canvasRef.current
    if (!festive || !count || !canvas) return undefined
    const ctx = canvas.getContext('2d')
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0; let h = 0; let raf = 0; let last = performance.now()
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth; h = window.innerHeight
      canvas.width = w * dpr; canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)
    const flakes = Array.from({ length: count }, (_, i) => ({
      x: ((i * 37.7) % 100) / 100,
      y: ((i * 53.3) % 100) / 100,
      r: 1 + (i % 5) * 0.55,
      fall: 26 + (i % 11) * 6,
      drift: ((i % 9) - 4) * 3,
      phase: i * 1.7,
      op: 0.35 + (i % 6) / 10,
    }))
    // Global wind from pointer velocity (px/s), exponentially decayed.
    const wind = { x: 0, y: 0 }
    let px = null; let py = null; let pt = 0
    const onPointer = e => {
      const now = performance.now()
      if (px !== null && now > pt) {
        const dt = (now - pt) / 1000
        const vx = (e.clientX - px) / dt
        const vy = (e.clientY - py) / dt
        // Smooth toward pointer velocity, capped so a flick gusts, not teleports.
        const cap = 900
        wind.x += (Math.max(-cap, Math.min(cap, vx)) - wind.x) * 0.35
        wind.y += (Math.max(-cap, Math.min(cap, vy)) - wind.y) * 0.35
      }
      px = e.clientX; py = e.clientY; pt = now
    }
    if (!reduced) window.addEventListener('pointermove', onPointer, { passive: true })
    const tick = now => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      // Decay tau ~0.9s: streaks stay visible 1-3s, then settle.
      const decay = Math.exp(-dt / 0.9)
      wind.x *= decay; wind.y *= decay
      if (Math.abs(wind.x) < 1) wind.x = 0
      if (Math.abs(wind.y) < 1) wind.y = 0
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      for (const f of flakes) {
        const sway = Math.sin(now / 1400 + f.phase) * 9
        f.x += ((f.drift + sway + wind.x * 0.38) * dt) / w
        f.y += ((f.fall + wind.y * 0.35) * dt) / h
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random() }
        if (f.y < -0.05) f.y = 1.02
        if (f.x > 1.02) f.x -= 1.04
        if (f.x < -0.02) f.x += 1.04
        const x = f.x * w; const y = f.y * h
        const speed = Math.hypot(wind.x, wind.y)
        ctx.strokeStyle = `rgba(255,255,255,${f.op})`
        ctx.fillStyle = `rgba(255,255,255,${f.op})`
        if (speed > 130) {
          // Streak along the wind, length grows with pointer speed.
          const len = Math.min(speed * 0.02, 17) * (0.6 + f.r / 4)
          ctx.lineWidth = f.r * 0.8
          ctx.beginPath()
          ctx.moveTo(x - (wind.x / speed) * len, y - (wind.y / speed) * len)
          ctx.lineTo(x, y)
          ctx.stroke()
        } else {
          ctx.beginPath()
          ctx.arc(x, y, f.r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointer)
    }
  }, [festive, count, burst])
  if (!festive || !count) return null
  return <canvas ref={canvasRef} className={styles.snow} aria-hidden="true" />
}
