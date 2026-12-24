import React, { useEffect, useRef, useState } from 'react'
import Movies from './pages/Movies.jsx'
import TV from './pages/TV.jsx'
import Discover from './pages/Discover.jsx'
import BrowseByLanguage from './pages/BrowseByLanguage.jsx'
import ComingSoon from './pages/ComingSoon.jsx'
import AnimePage from './pages/AnimePage.jsx'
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

const TAB_STORAGE_KEY = 'cs_tab_v2'
const VALID_TABS = new Set([
  'home', 'tv', 'movies', 'games', 'livetv', 'sports', 'anime', 'language', 'search',
])

const PLACEHOLDERS = {
  games: {
    title: 'Games',
    blurb: 'Games are not on ALPHAPLAY yet. We are building this section properly before it opens, so there is nothing to play here for now.',
  },
  livetv: {
    title: 'LiveTV',
    blurb: 'Live channels in one guide: news, entertainment, movies, kids and music, playing in the ALPHAPLAY player.',
    categories: ['All Channels', 'News', 'Entertainment', 'Movies', 'Kids', 'Music', 'Documentary'],
    features: [
      { title: 'Channel guide', text: 'Browse every connected channel by category, with what is on now and next.' },
      { title: 'Watch live', text: 'Channels play in the same ALPHAPLAY player as movies and series, with no extra apps.' },
      { title: 'Favourites', text: 'Pin the channels you watch most so they are always one tap away.' },
    ],
  },
  sports: {
    title: 'Sports',
    blurb: 'Live matches, fixtures and results in one place, from football to fight nights.',
    categories: ['Football', 'Basketball', 'Tennis', 'Formula 1', 'Boxing & MMA', 'Athletics'],
    features: [
      { title: 'Live now', text: 'Matches in progress from connected sources, with kick-off times in your timezone.' },
      { title: 'Fixtures & results', text: 'What is coming up and what already finished, without hunting across sites.' },
      { title: 'Follow your teams', text: 'Pick your teams and get their matches surfaced first when Sports opens.' },
    ],
  },
}

function clearMovieSession() {
  sessionStorage.removeItem('mv_query')
  sessionStorage.removeItem('discover_query')
}

function ProfileAvatar({ user, className }) {
  const [imageFailed, setImageFailed] = useState(false)
  const avatarUrl = user?.profile?.avatarUrl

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

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  )
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M18 16.5H6c1.2-1.6 1.8-3.4 1.8-6a4.2 4.2 0 0 1 8.4 0c0 2.6.6 4.4 1.8 6Z" />
      <path d="M10 19.5a2.2 2.2 0 0 0 4 0" />
    </svg>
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
  const [tab, setTab] = useState(() => {
    const stored = sessionStorage.getItem(TAB_STORAGE_KEY)
    return VALID_TABS.has(stored) && stored !== 'search' ? stored : 'home'
  })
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
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchRun, setSearchRun] = useState(0)
  const [bellOpen, setBellOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const headerActionsRef = useRef(null)
  const searchInputRef = useRef(null)
  const { user, status, sessionError, retrySessionCheck, logout } = useCustomerAuth()
  const { error: libraryError, clearError } = useCustomerLibrary()
  const watchRoute = parseWatchPath(locationPath)
  const [showIntro, setShowIntro] = useState(() => {
    try { return !window.sessionStorage.getItem('alphaplay-intro-seen') } catch { return true }
  })

  const isHomeBrowse = !watchRoute && page === 'browse' && tab === 'home'

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined

    const register = () => {
      navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      }).catch(error => {
        console.error('ALPHAPLAY offline support could not be enabled:', error)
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
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus()
  }, [searchOpen])

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
        setProfileMenuOpen(false)
        setSearchOpen(false)
        setBellOpen(false)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [])

  useEffect(() => {
    function closeOnOutsideClick(event) {
      if (!headerActionsRef.current?.contains(event.target)) {
        setProfileMenuOpen(false)
        setBellOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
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
        setTab('home')
        sessionStorage.setItem(TAB_STORAGE_KEY, 'home')
      } else if (returnDetails?.type === 'tv') {
        setTvLaunchShow(returnDetails.item)
        setMovieLaunch(null)
        setPage('browse')
        setTab('tv')
        sessionStorage.setItem(TAB_STORAGE_KEY, 'tv')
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
      setTab('home')
      sessionStorage.setItem(TAB_STORAGE_KEY, 'home')
    } else if (returnDetails?.type === 'tv') {
      setTvLaunchShow(returnDetails.item)
      setMovieLaunch(null)
      setPage('browse')
      setTab('tv')
      sessionStorage.setItem(TAB_STORAGE_KEY, 'tv')
    }
    navigate(watchState?.from && !watchState.from.startsWith('/watch/') ? watchState.from : '/', {
      replace: true,
    })
  }

  function closeHeaderPopovers() {
    setMobileMenuOpen(false)
    setProfileMenuOpen(false)
    setBellOpen(false)
  }

  function goTab(t) {
    if (locationPath.startsWith('/watch/')) navigate('/', { replace: true })
    closeHeaderPopovers()
    setSearchOpen(false)
    setTvLaunchShow(null)
    setTvEpisodeLaunch(null)
    setMovieLaunch(null)
    setPage('browse')
    setTab(t)
    if (t !== 'search') sessionStorage.setItem(TAB_STORAGE_KEY, t)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function submitHeaderSearch(event) {
    event.preventDefault()
    const query = searchValue.trim()
    if (!query) return
    try { sessionStorage.setItem('discover_query', query) } catch {}
    setSearchQuery(query)
    setSearchRun(run => run + 1)
    goTab('search')
  }

  function goLibrary(target) {
    closeHeaderPopovers()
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
    closeHeaderPopovers()
    setPage('browse')
    setTvLaunchShow(item)
    setTvEpisodeLaunch(activity?.seasonNumber
      ? { season: activity.seasonNumber, episode: activity.episodeNumber }
      : null)
    setMovieLaunch(null)
    setTab('tv')
    sessionStorage.setItem(TAB_STORAGE_KEY, 'tv')
  }

  function openMovie(item) {
    closeHeaderPopovers()
    setPage('browse')
    setMovieLaunch(item)
    setTvLaunchShow(null)
    setTvEpisodeLaunch(null)
    setTab('home')
    sessionStorage.setItem(TAB_STORAGE_KEY, 'home')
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
    closeHeaderPopovers()
    setSearchOpen(false)
    setPage('browse')
    clearMovieSession()
    setSearchValue('')
    setSearchQuery('')
    setTab('home')
    sessionStorage.setItem(TAB_STORAGE_KEY, 'home')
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
    closeHeaderPopovers()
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

  const navItems = [
    { id: 'home', label: 'Home', action: goHome },
    { id: 'tv', label: 'TV Shows', action: () => goTab('tv') },
    { id: 'movies', label: 'Movies', action: () => goTab('movies') },
    { id: 'games', label: 'Games', action: () => goTab('games') },
    { id: 'livetv', label: 'LiveTV', action: () => goTab('livetv') },
    { id: 'sports', label: 'Sports', action: () => goTab('sports') },
    { id: 'anime', label: 'Anime', action: () => goTab('anime') },
    {
      id: 'my-list',
      label: 'My List',
      action: () => (user ? goLibrary('my-list') : openAuth('login')),
    },
    { id: 'language', label: 'Browse by Language', action: () => goTab('language') },
  ]

  function isNavActive(id) {
    if (id === 'my-list') return page === 'my-list'
    return page === 'browse' && tab === id
  }

  const placeholder = PLACEHOLDERS[tab]

  return (
    <>
      <div className={styles.app}>
        <header className={`${styles.header}${scrolled || !isHomeBrowse ? ` ${styles.headerSolid}` : ''}`}>
          <button className={styles.logo} onClick={goHome} aria-label="ALPHAPLAY home">
            ALPHA<span>PLAY</span>
          </button>
          <div
            id="customer-navigation"
            className={`${styles.navigationPanel}${mobileMenuOpen ? ` ${styles.navigationPanelOpen}` : ''}`}
          >
            <nav className={styles.tabs} aria-label="Main navigation">
              {navItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.tab}${isNavActive(item.id) ? ` ${styles.active}` : ''}`}
                  onClick={item.action}
                  aria-current={isNavActive(item.id) ? 'page' : undefined}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>
          <div className={styles.accountNav} ref={headerActionsRef}>
            <form
              className={`${styles.headerSearch}${searchOpen ? ` ${styles.headerSearchOpen}` : ''}`}
              role="search"
              onSubmit={submitHeaderSearch}
            >
              {searchOpen && (
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchValue}
                  onChange={event => setSearchValue(event.target.value)}
                  placeholder="Titles, people, genres"
                  aria-label="Search movies and TV shows"
                />
              )}
              <button
                type={searchOpen ? 'submit' : 'button'}
                className={styles.iconButton}
                aria-label={searchOpen ? 'Search' : 'Open search'}
                aria-expanded={searchOpen}
                onClick={searchOpen ? undefined : () => {
                  setBellOpen(false)
                  setProfileMenuOpen(false)
                  setSearchOpen(true)
                }}
              >
                <SearchIcon />
              </button>
            </form>
            <div className={styles.popoverWrap}>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Notifications"
                aria-expanded={bellOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setProfileMenuOpen(false)
                  setBellOpen(open => !open)
                }}
              >
                <BellIcon />
              </button>
              {bellOpen && (
                <div className={styles.glassPopover} role="dialog" aria-label="Notifications">
                  <strong>Notifications</strong>
                  <p>No notifications yet. New releases and account updates will show up here.</p>
                </div>
              )}
            </div>
            {status === 'loading' ? (
              <button type="button" className={styles.iconButton} aria-label="Checking account" disabled>
                <ProfileAvatar user={null} className={styles.profileAvatar} />
              </button>
            ) : user ? (
              <div className={styles.profileMenu}>
                <button
                  type="button"
                  className={styles.profileTrigger}
                  aria-expanded={profileMenuOpen}
                  aria-haspopup="menu"
                  aria-controls="profile-dropdown"
                  aria-label={`Account menu for ${user.profile?.displayName || 'your account'}`}
                  onClick={() => {
                    setBellOpen(false)
                    setProfileMenuOpen(open => !open)
                  }}
                >
                  <ProfileAvatar user={user} className={styles.profileAvatar} />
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
                        closeHeaderPopovers()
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
              <button
                type="button"
                className={styles.profileTrigger}
                aria-label="Sign in or create account"
                title="Sign in"
                onClick={() => openAuth('login')}
              >
                <ProfileAvatar user={null} className={styles.profileAvatar} />
              </button>
            )}
          </div>
          <button
            type="button"
            className={styles.mobileMenuToggle}
            aria-expanded={mobileMenuOpen}
            aria-controls="customer-navigation"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMobileMenuOpen(open => !open)}
          >
            <span aria-hidden="true">{mobileMenuOpen ? '×' : '☰'}</span>
          </button>
        </header>

        <OfflineNotice />

        <main className={isHomeBrowse ? styles.mainFlush : styles.main}>
          {sessionError && (
            <div className={`${styles.sessionNotice}${isHomeBrowse ? ` ${styles.noticeOverlay}` : ''}`} role="status">
              <span>We couldn’t verify your account. You can continue browsing as a guest.</span>
              <button type="button" onClick={retrySessionCheck}>Retry</button>
            </div>
          )}
          {logoutError && <p className={styles.logoutError} role="alert">{logoutError}</p>}
          {libraryError && page !== 'my-list' && page !== 'recent' && (
            <div className={`${styles.libraryNotice}${isHomeBrowse ? ` ${styles.noticeOverlay}` : ''}`} role="status">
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
              : placeholder
                ? (
                  <ComingSoon
                    title={placeholder.title}
                    blurb={placeholder.blurb}
                    categories={placeholder.categories}
                    features={placeholder.features}
                    onBrowseHome={goHome}
                  />
                )
              : tab === 'language'
                ? (
                  <BrowseByLanguage
                    onSelectTV={openTVShow}
                    onWatchMovie={item => navigate(movieWatchPath(item.id), {
                      returnDetails: { type: 'movie', item },
                    })}
                    onSignIn={() => openAuth('login')}
                  />
                )
              : tab === 'anime'
                ? (
                  <AnimePage
                    onSelectTV={openTVShow}
                    onWatchMovie={item => navigate(movieWatchPath(item.id), {
                      returnDetails: { type: 'movie', item },
                    })}
                    onSignIn={() => openAuth('login')}
                  />
                )
              : tab === 'search'
                ? (
                  <Discover
                    key={`search-${searchRun}-${searchQuery}`}
                    initialQuery={searchQuery}
                    onSelectTV={openTVShow}
                    onWatchMovie={item => navigate(movieWatchPath(item.id), {
                      returnDetails: { type: 'movie', item },
                    })}
                    onSignIn={() => openAuth('login')}
                  />
                )
              : tab === 'home' || tab === 'movies'
                ? (
                  <Movies
                    key={`${tab}-${homeKey}`}
                    variant={tab}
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

        <nav className={styles.bottomNav} aria-label="Mobile navigation">
          {[['home', 'Home'], ['tv', 'TV Shows'], ['movies', 'Movies'], ['anime', 'Anime']].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={tab === value && page === 'browse' ? styles.bottomActive : ''}
              aria-current={tab === value && page === 'browse' ? 'page' : undefined}
              onClick={() => (value === 'home' ? goHome() : goTab(value))}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className={page === 'my-list' ? styles.bottomActive : ''}
            onClick={() => (user ? goLibrary('my-list') : openAuth('login'))}
          >
            My List
          </button>
        </nav>

        <footer className={styles.footer}>
          <p className={styles.footerLine}>
            Powered by TMDB <span aria-hidden="true">·</span> ALPHAPLAY &copy; 2026
          </p>
          <p className={styles.footerDisclaimer}>
            ALPHAPLAY is a discovery experience. Titles, artwork and ratings are provided by TMDB;
            availability can vary and playback is provided by third parties.
          </p>
          <PwaInstallAction />
        </footer>
      </div>
      {showIntro && (
        <Intro
          onComplete={() => { try { window.sessionStorage.setItem('alphaplay-intro-seen','1') } catch {} setShowIntro(false) }}
        />
      )}
    </>
  )
}
