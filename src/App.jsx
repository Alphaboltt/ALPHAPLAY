import React, { useEffect, useRef, useState } from 'react'
import Movies from './pages/Movies.jsx'
import TV from './pages/TV.jsx'
import Discover from './pages/Discover.jsx'
import Intro from './components/Intro.jsx'
import AuthPage from './pages/AuthPage.jsx'
import PasswordRecoveryPage from './pages/PasswordRecoveryPage.jsx'
import AccountPage from './pages/AccountPage.jsx'
import LibraryPage from './pages/LibraryPage.jsx'
import WatchPage from './pages/WatchPage.jsx'
import OfflineNotice from './components/OfflineNotice.jsx'
import PwaInstallAction from './components/PwaInstallAction.jsx'
import { CustomerAuthProvider, useCustomerAuth } from './context/CustomerAuthContext.jsx'
import { CustomerLibraryProvider, useCustomerLibrary } from './context/CustomerLibraryContext.jsx'
import { movieWatchPath, parseWatchPath, tvWatchPath } from './lib/watchRouting.js'
import styles from './App.module.css'

function clearMovieSession() {
  sessionStorage.removeItem('mv_query')
}

function ProfileAvatar({ user, className }) {
  const [imageFailed, setImageFailed] = useState(false)
  const avatarUrl = user?.profile?.avatarUrl
  const username = user?.profile?.displayName?.trim()

  useEffect(() => setImageFailed(false), [avatarUrl])

  return (
    <span className={className} aria-hidden="true">
      {avatarUrl && !imageFailed
        ? <img src={avatarUrl} alt="" onError={() => setImageFailed(true)} />
        : <svg viewBox="0 0 24 24" focusable="false">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4.5 20c.5-4 3.2-6 7.5-6s7 2 7.5 6" />
        </svg>}
    </span>
  )
}

export default function App() {
  return (
    <CustomerAuthProvider>
      <CustomerLibraryProvider>
        <AppShell />
      </CustomerLibraryProvider>
    </CustomerAuthProvider>
  )
}

function AppShell() {
  const [locationPath, setLocationPath] = useState(() => window.location.pathname)
  const [tab, setTab] = useState(() => sessionStorage.getItem('cs_tab') || 'movies')
  const [homeKey, setHomeKey] = useState(0)
  const [tvLaunchShow, setTvLaunchShow] = useState(null)
  const [tvEpisodeLaunch, setTvEpisodeLaunch] = useState(null)
  const [movieLaunch, setMovieLaunch] = useState(null)
  const [page, setPage] = useState(() => {
    if (window.location.pathname === '/reset-password') return 'reset-password'
    if (window.location.pathname === '/forgot-password') return 'forgot-password'
    return 'browse'
  })
  const [authMode, setAuthMode] = useState('login')
  const [logoutError, setLogoutError] = useState('')
  const [logoutPending, setLogoutPending] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef(null)
  const { user, status, sessionError, retrySessionCheck, logout } = useCustomerAuth()
  const { error: libraryError, clearError } = useCustomerLibrary()
  const watchRoute = parseWatchPath(locationPath)
  // The cinematic overlay is deliberately mounted for every document load.
  // Content preferences below remain session-persistent; the intro does not.
  const [showIntro, setShowIntro] = useState(true)

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined

    const register = () => {
      navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      }).catch(error => {
        console.error('AFLIX offline support could not be enabled:', error)
      })
    }

    if (document.readyState === 'complete') {
      register()
      return undefined
    }
    window.addEventListener('load', register, { once: true })
    return () => window.removeEventListener('load', register)
  }, [])

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
        setProfileMenuOpen(false)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  useEffect(() => {
    function closeProfileOnOutsideClick(event) {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false)
    }
    document.addEventListener('pointerdown', closeProfileOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeProfileOnOutsideClick)
  }, [])

  useEffect(() => {
    function syncLocation(event) {
      const pathname = window.location.pathname
      setLocationPath(pathname)
      if (pathname === '/reset-password') setPage('reset-password')
      else if (pathname === '/forgot-password') setPage('forgot-password')
      else {
        setPage(currentPage => (
          currentPage === 'reset-password' || currentPage === 'forgot-password'
            ? 'browse'
            : currentPage
        ))
      }
      setMobileMenuOpen(false)
      const returnDetails = event.state?.returnDetails
      if (returnDetails?.type === 'movie') {
        setMovieLaunch(returnDetails.item)
        setTvLaunchShow(null)
        setPage('browse')
        setTab('movies')
        sessionStorage.setItem('cs_tab', 'movies')
      } else if (returnDetails?.type === 'tv') {
        setTvLaunchShow(returnDetails.item)
        setMovieLaunch(null)
        setPage('browse')
        setTab('tv')
        sessionStorage.setItem('cs_tab', 'tv')
      } else {
        setMovieLaunch(null)
        setTvLaunchShow(null)
      }
    }
    window.addEventListener('popstate', syncLocation)
    return () => window.removeEventListener('popstate', syncLocation)
  }, [])

  function navigate(path, { replace = false, returnDetails = null } = {}) {
    if (path.startsWith('/watch/') && returnDetails) {
      window.history.replaceState(
        { ...window.history.state, returnDetails },
        '',
        locationPath,
      )
    }
    const state = path.startsWith('/watch/')
      ? {
        from: locationPath.startsWith('/watch/') ? window.history.state?.from || '/' : locationPath,
        ...(returnDetails || window.history.state?.returnDetails
          ? { returnDetails: returnDetails || window.history.state.returnDetails }
          : {}),
      }
      : null
    if (replace) window.history.replaceState(state, '', path)
    else window.history.pushState(state, '', path)
    setLocationPath(path)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function backFromWatch() {
    const watchState = window.history.state
    const returnDetails = watchState?.returnDetails
    if (returnDetails?.type === 'movie') {
      setMovieLaunch(returnDetails.item)
      setTvLaunchShow(null)
      setPage('browse')
      setTab('movies')
      sessionStorage.setItem('cs_tab', 'movies')
    } else if (returnDetails?.type === 'tv') {
      setTvLaunchShow(returnDetails.item)
      setMovieLaunch(null)
      setPage('browse')
      setTab('tv')
      sessionStorage.setItem('cs_tab', 'tv')
    }
    navigate(watchState?.from && !watchState.from.startsWith('/watch/') ? watchState.from : '/', {
      replace: true,
    })
  }

  function goTab(t) {
    if (locationPath.startsWith('/watch/')) navigate('/', { replace: true })
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setTvLaunchShow(null)
    setTvEpisodeLaunch(null)
    setMovieLaunch(null)
    setPage('browse')
    setTab(t)
    sessionStorage.setItem('cs_tab', t)
  }

  function goLibrary(target) {
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setTvLaunchShow(null)
    setPage(target)
  }

  function openTVShow(item, activity = null) {
    if (activity?.seasonNumber && activity?.episodeNumber) {
      navigate(tvWatchPath(item.id || item.tmdbId, activity.seasonNumber, activity.episodeNumber), {
        returnDetails: { type: 'tv', item },
      })
      return
    }
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setPage('browse')
    setTvLaunchShow(item)
    setTvEpisodeLaunch(activity?.seasonNumber
      ? { season: activity.seasonNumber, episode: activity.episodeNumber }
      : null)
    setMovieLaunch(null)
    setTab('tv')
    sessionStorage.setItem('cs_tab', 'tv')
  }

  function openMovie(item) {
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setPage('browse')
    setMovieLaunch(item)
    setTvLaunchShow(null)
    setTvEpisodeLaunch(null)
    setTab('movies')
    sessionStorage.setItem('cs_tab', 'movies')
  }

  function resumeActivity(activity) {
    const item = activity.mediaType === 'TV'
      ? {
        id: activity.tmdbId,
        name: activity.title,
        poster_path: activity.posterPath,
        media_type: 'tv',
      }
      : {
        id: activity.tmdbId,
        title: activity.title,
        poster_path: activity.posterPath,
        media_type: 'movie',
      }

    if (activity.mediaType === 'TV') {
      navigate(tvWatchPath(activity.tmdbId, activity.seasonNumber, activity.episodeNumber), {
        returnDetails: { type: 'tv', item },
      })
    } else {
      navigate(movieWatchPath(activity.tmdbId), {
        returnDetails: { type: 'movie', item },
      })
    }
  }

  function goHome() {
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setPage('browse')
    clearMovieSession()
    setTab('movies')
    sessionStorage.setItem('cs_tab', 'movies')
    setHomeKey(k => k + 1)
    if (
      locationPath.startsWith('/watch/')
      || locationPath === '/reset-password'
      || locationPath === '/forgot-password'
    ) {
      navigate('/', { replace: true })
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function openAuth(mode) {
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    if (locationPath === '/reset-password' || locationPath === '/forgot-password') {
      navigate('/', { replace: true })
    }
    setAuthMode(mode)
    setPage('auth')
    setLogoutError('')
  }

  function openPasswordRecovery() {
    navigate('/forgot-password')
    setPage('forgot-password')
  }

  function returnToLogin() {
    if (locationPath === '/reset-password' || locationPath === '/forgot-password') {
      navigate('/', { replace: true })
    }
    setAuthMode('login')
    setPage('auth')
  }

  async function handleLogout() {
    setLogoutError('')
    setLogoutPending(true)
    try {
      await logout()
      setProfileMenuOpen(false)
      setPage('browse')
    } catch (error) {
      setLogoutError(error.message || 'Unable to sign out right now. Please try again.')
    } finally {
      setLogoutPending(false)
    }
  }

  return (
    <>
      <div className={styles.app}>
        <header className={styles.header}>
          <button className={styles.logo} onClick={goHome} aria-label="Go to home">
            AFLIX
          </button>
          <div
            id="customer-navigation"
            className={`${styles.navigationPanel}${mobileMenuOpen ? ` ${styles.navigationPanelOpen}` : ''}`}
          >
            <nav className={styles.tabs} aria-label="Main navigation">
              <button
                className={`${styles.tab} ${tab === 'movies' ? styles.active : ''}`}
                onClick={() => goTab('movies')}
                aria-current={tab === 'movies' ? 'page' : undefined}
              >
                Movies
              </button>
              <button
                className={`${styles.tab} ${tab === 'tv' ? styles.active : ''}`}
                onClick={() => goTab('tv')}
                aria-current={tab === 'tv' ? 'page' : undefined}
              >
                TV Series
              </button>
              <button
                className={`${styles.tab} ${tab === 'discover' ? styles.active : ''}`}
                onClick={() => goTab('discover')}
                aria-current={tab === 'discover' ? 'page' : undefined}
              >
                Discover
              </button>
            </nav>
          </div>
          <div className={styles.accountNav}>
            <PwaInstallAction />
            {status === 'loading' ? (
              <span className={styles.authStatus} role="status">Checking account…</span>
            ) : user ? (
              <div className={styles.profileMenu} ref={profileMenuRef}>
                <button
                  type="button"
                  className={styles.profileTrigger}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  aria-controls="profile-dropdown"
                  onClick={() => setProfileMenuOpen(open => !open)}
                >
                  <ProfileAvatar user={user} className={styles.profileAvatar} />
                  <span className={styles.profileTriggerName}>{user.profile?.displayName || 'Account'}</span>
                  <svg className={styles.profileChevron} viewBox="0 0 12 12" aria-hidden="true">
                    <path d="m2.5 4.5 3.5 3 3.5-3" />
                  </svg>
                </button>
                {profileMenuOpen && (
                  <div className={styles.profileDropdown} id="profile-dropdown" role="menu" aria-label="Account menu">
                    <div className={styles.profileSummary}>
                      <ProfileAvatar user={user} className={styles.dropdownAvatar} />
                      <div className={styles.profileIdentity}>
                        <strong>{user.profile?.displayName || 'Account'}</strong>
                        <span>{user.email}</span>
                      </div>
                    </div>
                    <div className={styles.dropdownDivider} />
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.dropdownItem} ${page === 'account' ? styles.dropdownItemActive : ''}`}
                      onClick={() => {
                        setPage('account')
                        setMobileMenuOpen(false)
                        setProfileMenuOpen(false)
                      }}
                      aria-current={page === 'account' ? 'page' : undefined}
                    >
                      My Account / Profile Settings
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.dropdownItem} ${page === 'my-list' ? styles.dropdownItemActive : ''}`}
                      onClick={() => goLibrary('my-list')}
                      aria-current={page === 'my-list' ? 'page' : undefined}
                    >
                      My List
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.dropdownItem} ${page === 'recent' ? styles.dropdownItemActive : ''}`}
                      onClick={() => goLibrary('recent')}
                      aria-current={page === 'recent' ? 'page' : undefined}
                    >
                      Recently Watched
                    </button>
                    <div className={styles.dropdownDivider} />
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.dropdownItem} ${styles.dropdownSignOut}`}
                      onClick={handleLogout}
                      disabled={logoutPending}
                    >
                      {logoutPending ? 'Signing out…' : 'Sign out'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button type="button" className={styles.accountButton} onClick={() => openAuth('login')}>
                  Sign in
                </button>
                <button
                  type="button"
                  className={`${styles.accountButton} ${styles.createAccountButton}`}
                  onClick={() => openAuth('register')}
                >
                  Create account
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            className={styles.mobileMenuToggle}
            aria-expanded={mobileMenuOpen}
            aria-controls="customer-navigation"
            onClick={() => setMobileMenuOpen(open => !open)}
          >
            <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
            <span aria-hidden="true">{mobileMenuOpen ? '×' : '☰'}</span>
          </button>
        </header>

        <OfflineNotice />

        <main className={styles.main}>
          {sessionError && (
            <div className={styles.sessionNotice} role="status">
              <span>We couldn’t verify your account. You can continue browsing as a guest.</span>
              <button type="button" onClick={retrySessionCheck}>Retry</button>
            </div>
          )}
          {logoutError && <p className={styles.logoutError} role="alert">{logoutError}</p>}
          {libraryError && page !== 'my-list' && page !== 'recent' && (
            <div className={styles.libraryNotice} role="status">
              <span>{libraryError}</span>
              <button type="button" onClick={clearError} aria-label="Dismiss library message">×</button>
            </div>
          )}
          {watchRoute
            ? <WatchPage route={watchRoute} onNavigate={path => navigate(path)} onBack={backFromWatch} />
            : page === 'forgot-password'
              ? <PasswordRecoveryPage mode="forgot" onBackToLogin={returnToLogin} />
              : page === 'reset-password'
                ? <PasswordRecoveryPage mode="reset" onBackToLogin={returnToLogin} />
            : page === 'auth'
            ? <AuthPage
              key={authMode}
              initialMode={authMode}
              onBrowse={() => setPage('browse')}
              onForgotPassword={openPasswordRecovery}
            />
            : page === 'account'
              ? user
                ? <AccountPage onBrowse={() => setPage('browse')} />
                : status === 'loading'
                  ? <p className={styles.authStatus} role="status">Checking your account…</p>
                : <AuthPage
                  key="account-sign-in"
                  initialMode="login"
                  onBrowse={() => setPage('browse')}
                  onForgotPassword={openPasswordRecovery}
                />
              : (page === 'my-list' || page === 'recent') && user
                ? (
                  <LibraryPage
                    mode={page}
                    onOpenMovie={openMovie}
                    onOpenTV={(item, activity) => {
                      setPage('browse')
                      openTVShow(item, activity)
                    }}
                    onSignIn={() => openAuth('login')}
                    onBrowse={goHome}
                  />
                )
              : tab === 'discover'
                ? (
                  <Discover
                    onSelectTV={openTVShow}
                    onWatchMovie={item => navigate(movieWatchPath(item.id), {
                      returnDetails: { type: 'movie', item },
                    })}
                    onSignIn={() => openAuth('login')}
                  />
                )
              : tab === 'movies'
                ? (
                  <Movies
                    key={homeKey}
                    initialMovie={movieLaunch}
                    onInitialMovieHandled={() => {
                      setMovieLaunch(null)
                      if (window.history.state?.returnDetails?.type === 'movie') {
                        const state = { ...window.history.state }
                        delete state.returnDetails
                        window.history.replaceState(state, '', locationPath)
                      }
                    }}
                    onSelectTV={openTVShow}
                    onContinueWatching={resumeActivity}
                    onWatchMovie={item => navigate(movieWatchPath(item.id), {
                      returnDetails: { type: 'movie', item },
                    })}
                    onSignIn={() => openAuth('login')}
                  />
                )
                : (
                  <TV
                    initialShow={tvLaunchShow}
                    initialEpisode={tvEpisodeLaunch}
                    onInitialShowHandled={() => {
                      setTvLaunchShow(null)
                      setTvEpisodeLaunch(null)
                      if (window.history.state?.returnDetails?.type === 'tv') {
                        const state = { ...window.history.state }
                        delete state.returnDetails
                        window.history.replaceState(state, '', locationPath)
                      }
                    }}
                    onWatchEpisode={(id, season, episode, item) => navigate(
                      tvWatchPath(id, season, episode),
                      { returnDetails: { type: 'tv', item } },
                    )}
                    onSignIn={() => openAuth('login')}
                  />
                )
          }
        </main>

        <footer className={styles.footer}>
          <p className={styles.footerBrand}>AFLIX</p>
          <p className={styles.footerText}>
            <span className={styles.footerTagline}>Every Story. One Destination.</span>
            &copy; {new Date().getFullYear()} All rights reserved{' '}
            {' '}| Digital Entertainment Democratized
          </p>
          <p className={styles.footerTmdb}>Powered by TMDB</p>
        </footer>
      </div>
      {showIntro && (
        <Intro
          onComplete={() => setShowIntro(false)}
        />
      )}
    </>
  )
}
