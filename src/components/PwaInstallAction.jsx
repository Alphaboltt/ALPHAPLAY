import React, { useEffect, useState } from 'react'
import { installPlatform } from '../lib/pwa.js'
import styles from './PwaInstallAction.module.css'

export default function PwaInstallAction() {
  const [installPrompt, setInstallPrompt] = useState(null)
  const [platform, setPlatform] = useState('unsupported')
  const [showIosGuide, setShowIosGuide] = useState(false)

  useEffect(() => {
    const displayMode = window.matchMedia('(display-mode: standalone)')
    const updatePlatform = () => {
      setPlatform(installPlatform({
        userAgent: navigator.userAgent,
        platform: navigator.platform,
        maxTouchPoints: navigator.maxTouchPoints,
        standalone: navigator.standalone === true,
        matchesStandalone: displayMode.matches,
      }))
    }

    function handleBeforeInstallPrompt(event) {
      event.preventDefault()
      setInstallPrompt(event)
      updatePlatform()
    }

    function handleInstalled() {
      setInstallPrompt(null)
      setShowIosGuide(false)
      setPlatform('installed')
    }

    updatePlatform()
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    displayMode.addEventListener?.('change', updatePlatform)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
      displayMode.removeEventListener?.('change', updatePlatform)
    }
  }, [])

  async function install() {
    if (platform === 'ios') {
      setShowIosGuide(true)
      return
    }
    if (!installPrompt) return

    const prompt = installPrompt
    setInstallPrompt(null)
    await prompt.prompt()
    await prompt.userChoice
  }

  if (platform === 'installed' || (platform !== 'ios' && !installPrompt)) return null

  return (
    <>
      <button type="button" className={styles.installButton} onClick={install}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3v11m0 0 4-4m-4 4-4-4M5 15v4h14v-4" />
        </svg>
        <span>Install ALPHAPLAY</span>
      </button>
      {showIosGuide && (
        <div className={styles.guideBackdrop} onMouseDown={event => {
          if (event.target === event.currentTarget) setShowIosGuide(false)
        }}>
          <section className={styles.guide} role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
            <button
              type="button"
              className={styles.close}
              onClick={() => setShowIosGuide(false)}
              aria-label="Close install instructions"
            >
              ×
            </button>
            <p className={styles.eyebrow}>ALPHAPLAY for iPhone and iPad</p>
            <h2 id="ios-install-title">Add ALPHAPLAY to your Home Screen</h2>
            <ol>
              <li>Tap the Share button <span aria-label="Share">↑</span> in Safari.</li>
              <li>Scroll down and choose <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> to install ALPHAPLAY.</li>
            </ol>
            <p className={styles.note}>This option is available in Safari. Other iOS browsers may not offer Home Screen installation.</p>
          </section>
        </div>
      )}
    </>
  )
}
