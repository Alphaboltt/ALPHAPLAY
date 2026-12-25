import React, { useMemo, useState } from 'react'
import { posterUrl } from '../lib/api.js'
import {
  countUnreadNotifications,
  deriveNotifications,
  formatNotificationTime,
  isNotificationRead,
  loadNotificationReadState,
  markAllNotificationsRead,
  markNotificationsRead,
} from '../lib/notifications.js'
import styles from './NotificationsPanel.module.css'

// Notifications derived from real library data passed in as props.
// Props:
//   user             signed-in user object, or null/undefined for a guest
//   watchlist        library watchlist entries ({ mediaType, tmdbId, title, posterPath, addedAt })
//   recent           recently watched entries (used to derive Continue Watching)
//   continueWatching optional pre-derived continue-watching entries; wins over `recent`
//   onSignIn         called by the guest sign-in button
//   onOpen           optional, called with the notification when an item is clicked
//                    (notification.item is the original library entry)
//   onClose          optional, renders a close button when provided
//   storage          optional injectable storage for read state (tests)
export default function NotificationsPanel({
  user = null,
  watchlist = [],
  recent = [],
  continueWatching,
  onSignIn,
  onOpen,
  onClose,
  storage,
}) {
  const notifications = useMemo(
    () => deriveNotifications({ user, watchlist, recent, continueWatching }),
    [user, watchlist, recent, continueWatching],
  )
  const [readState, setReadState] = useState(() => loadNotificationReadState(storage))
  const unreadCount = countUnreadNotifications(notifications, readState)

  function openNotification(notification) {
    setReadState(markNotificationsRead([notification.id], storage))
    if (notification.kind === 'welcome') {
      onSignIn?.()
      return
    }
    onOpen?.(notification)
  }

  return (
    <section className={styles.panel} aria-label="Notifications">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2>Notifications</h2>
          {unreadCount > 0 && (
            <span className={styles.unreadBadge} aria-label={`${unreadCount} unread`}>
              {unreadCount}
            </span>
          )}
        </div>
        <div className={styles.headerActions}>
          {notifications.length > 0 && (
            <button
              type="button"
              className={styles.markAll}
              disabled={unreadCount === 0}
              onClick={() => setReadState(markAllNotificationsRead(notifications, storage))}
            >
              Mark all read
            </button>
          )}
          {onClose && (
            <button type="button" className={styles.close} onClick={onClose} aria-label="Close notifications">
              ×
            </button>
          )}
        </div>
      </header>

      {notifications.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyMark} aria-hidden="true">◔</span>
          <h3>Nothing here yet</h3>
          <p>When you save titles to My List or start watching, updates will show up here.</p>
        </div>
      ) : (
        <ul className={styles.list}>
          {notifications.map(notification => {
            const read = isNotificationRead(notification, readState)
            const poster = posterUrl(notification.posterPath)
            const time = formatNotificationTime(notification.timestamp)
            return (
              <li key={notification.id}>
                <button
                  type="button"
                  className={`${styles.item}${read ? '' : ` ${styles.unread}`}`}
                  onClick={() => openNotification(notification)}
                >
                  <span className={styles.poster} aria-hidden="true">
                    {poster
                      ? <img src={poster} alt="" loading="lazy" />
                      : <span className={styles.posterFallback}>{notification.kind === 'welcome' ? 'A' : '▶'}</span>}
                  </span>
                  <span className={styles.copy}>
                    <strong>{notification.title}</strong>
                    <span className={styles.message}>{notification.message}</span>
                    {time && <time className={styles.time} dateTime={notification.timestamp}>{time}</time>}
                  </span>
                  {!read && <span className={styles.dot} aria-label="Unread" />}
                </button>
                {notification.kind === 'welcome' && onSignIn && (
                  <button type="button" className={styles.signIn} onClick={onSignIn}>
                    Sign in to sync your list
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
