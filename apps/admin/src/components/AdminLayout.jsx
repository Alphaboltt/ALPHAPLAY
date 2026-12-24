import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAdminAuth } from './AdminAuthContext.jsx'

const navigation = [
  { label: 'Overview', path: '/overview', mark: 'OV' },
  { label: 'Movies', path: '/movies', mark: 'MV' },
  { label: 'TV Series', path: '/tv-series', mark: 'TV' },
  { label: 'Users', path: '/users', mark: 'US' },
  { label: 'Administrators', path: '/administrators', mark: 'AD' },
  { label: 'Analytics', path: '/analytics', mark: 'AN' },
  { label: 'Settings', path: '/settings', mark: 'ST' },
]

export default function AdminLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const location = useLocation()
  const { user, logout } = useAdminAuth()
  const currentPage = navigation.find(item => item.path === location.pathname) || navigation[0]

  async function handleLogout() {
    setLogoutError('')
    try {
      await logout()
    } catch (error) {
      setLogoutError(error.message || 'Unable to sign out. Please try again.')
    }
  }

  return (
    <div className="admin-app">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
        <Link className="brand" to="/overview" aria-label="ALPHAPLAY Admin overview">
          <span className="brand-mark">A</span>
          <span className="brand-copy">
            <span className="brand-name">ALPHAPLAY</span>
            <span className="brand-caption">ADMIN CONSOLE</span>
          </span>
        </Link>

        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Admin navigation">
          {navigation.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end
              className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="nav-mark" aria-hidden="true">{item.mark}</span>
              <span>{item.label}</span>
              {currentPage.path === item.path && <span className="nav-indicator" aria-hidden="true" />}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="secure-badge">
            <span className="secure-dot" />
            <span>Secure workspace</span>
          </div>
          <span className="sidebar-version">ALPHAPLAY ADMIN · FOUNDATION</span>
        </div>
      </aside>

      <div className="admin-main">
        <header className="topbar">
          <button
            type="button"
            className="menu-toggle"
            aria-label="Open navigation"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>
          <div className="breadcrumb">
            <NavLink className="breadcrumb-root" to="/overview">Workspace</NavLink>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">{currentPage.label}</span>
          </div>
          <div className="topbar-right">
            <span className="environment-pill"><span /> ADMIN</span>
            {logoutError && <span className="logout-error" role="alert">{logoutError}</span>}
            <div className="avatar" aria-label={`Administrator ${user?.email || 'profile'}`}>A</div>
            <button type="button" className="sign-out-button" onClick={handleLogout}>Sign out</button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
        <footer className="admin-footer">
          <span>ALPHAPLAY <span className="footer-divider">/</span> EVERY STORY. ONE DESTINATION.</span>
          <span>ADMIN FOUNDATION</span>
        </footer>
      </div>
    </div>
  )
}
