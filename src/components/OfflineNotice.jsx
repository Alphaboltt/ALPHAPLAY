import React, { useEffect, useState } from 'react'
import styles from './OfflineNotice.module.css'

export default function OfflineNotice() {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const updateStatus = () => setOnline(navigator.onLine)
    window.addEventListener('online', updateStatus)
    window.addEventListener('offline', updateStatus)
    return () => {
      window.removeEventListener('online', updateStatus)
      window.removeEventListener('offline', updateStatus)
    }
  }, [])

  if (online) return null

  return (
    <div className={styles.notice} role="status" aria-live="polite">
      <span className={styles.dot} aria-hidden="true" />
      <span>You’re offline. ALPHAPLAY needs an internet connection to browse and stream.</span>
    </div>
  )
}
