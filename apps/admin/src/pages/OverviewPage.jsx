import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AdminApiError, adminApi } from '../lib/adminApi.js'

const QUICK_ACTIONS = [
  { label: 'Manage Movies', detail: 'Browse movie catalogue', path: '/movies', mark: 'MV' },
  { label: 'Manage TV Series', detail: 'Browse series catalogue', path: '/tv-series', mark: 'TV' },
  { label: 'Manage Users', detail: 'Customer account tools', path: '/users', mark: 'US' },
  { label: 'Manage Administrators', detail: 'Review access tools', path: '/administrators', mark: 'AD' },
  { label: 'View Analytics', detail: 'Platform reporting', path: '/analytics', mark: 'AN' },
  { label: 'Settings', detail: 'Platform configuration', path: '/settings', mark: 'ST' },
]

const METRICS = [
  ['registeredUsers', 'Total registered users', 'All accounts, including administrators', 'US'],
  ['administrators', 'Total administrators', 'Accounts with the ADMIN role', 'AD'],
  ['publishedMovies', 'Published movies', 'Visible movie catalogue entries', 'MV'],
  ['publishedTVSeries', 'Published TV series', 'Visible TV catalogue entries', 'TV'],
  ['draftMovies', 'Draft movies', 'Movie entries not yet published', 'DM'],
  ['draftTVSeries', 'Draft TV series', 'TV entries not yet published', 'DT'],
  ['watchlistEntries', 'Watchlist entries', 'Saved items across all accounts', 'WL'],
  ['recentlyActiveMembers', 'Recently active members', 'Unique USER accounts with title opens in this range', 'RA'],
]

function currentDate() {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date())
}

function formatShortDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}

function formatOpenedAt(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function MetricCard({ metric, value }) {
  return (
    <article className="dashboard-metric">
      <div className="metric-top">
        <span className="metric-label">{metric[1]}</span>
        <span className="metric-mark" aria-hidden="true">{metric[3]}</span>
      </div>
      <div className="metric-value">{value.toLocaleString()}</div>
      <div className="metric-bottom">{metric[2]}</div>
    </article>
  )
}

function GrowthChart({ data }) {
  if (data.every(item => item.count === 0)) {
    return <p className="dashboard-empty-chart">No account registrations in this period.</p>
  }

  const maximum = Math.max(1, ...data.map(item => item.count))
  const points = data.map((item, index) => {
    const x = data.length === 1 ? 388 : 24 + index * (704 / (data.length - 1))
    const y = 148 - (item.count / maximum) * 128
    return `${x},${y}`
  }).join(' ')
  const area = `24,148 ${points} 728,148`
  const dates = [data[0]?.date, data[data.length - 1]?.date].filter(Boolean)

  return (
    <div className="growth-chart-wrap">
      <div className="chart-y-labels" aria-hidden="true">
        <span>{maximum.toLocaleString()}</span><span>{Math.ceil(maximum * .75).toLocaleString()}</span>
        <span>{Math.ceil(maximum * .5).toLocaleString()}</span><span>{Math.ceil(maximum * .25).toLocaleString()}</span>
        <span>0</span>
      </div>
      <svg className="growth-chart" viewBox="0 0 760 170" role="img" aria-label="Daily customer registrations">
        <defs>
          <linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#7C3AED" stopOpacity=".22" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[20, 52, 84, 116, 148].map(y => (
          <line key={y} x1="24" x2="752" y1={y} y2={y} className="chart-gridline" />
        ))}
        <polygon points={area} fill="url(#growth-fill)" />
        <polyline points={points} className="growth-line" />
        {data.map((item, index) => (
          <circle
            key={item.date}
            cx={data.length === 1 ? 388 : 24 + index * (704 / (data.length - 1))}
            cy={148 - (item.count / maximum) * 128}
            r="2.5"
            className="growth-point"
          />
        ))}
      </svg>
      <div className="chart-x-labels">
        <span>{dates[0] ? formatShortDate(dates[0]) : ''}</span>
        <span>{dates[1] ? formatShortDate(dates[1]) : ''}</span>
      </div>
    </div>
  )
}

function ActivityPanel({ items }) {
  if (items.length === 0) {
    return <p className="dashboard-empty-activity">No title-open activity recorded in this period.</p>
  }

  return (
    <div className="activity-table-wrap">
      <table className="activity-table">
        <thead>
          <tr><th>CONTENT OPENED</th><th>MEDIA TYPE</th><th>OPENED AT</th></tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.mediaType}-${item.openedAt}-${index}`}>
              <td><span className="activity-action">{item.title}</span><span className="activity-target">A member opened this title</span></td>
              <td><span className={`activity-category category-${item.mediaType.toLowerCase()}`}>{item.mediaType === 'TV' ? 'TV Series' : 'Movie'}</span></td>
              <td className="activity-time"><time dateTime={item.openedAt}>{formatOpenedAt(item.openedAt)}</time></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function OverviewPage() {
  const [range, setRange] = useState('30d')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const loadDashboard = useCallback(async (selectedRange = range) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.dashboard(selectedRange)
      if (currentRequest === requestId.current) setData(result)
    } catch (requestError) {
      if (currentRequest === requestId.current) {
        setError(requestError instanceof AdminApiError
          ? requestError.message
          : 'The dashboard could not be loaded. Please try again.')
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [range])

  useEffect(() => {
    loadDashboard(range)
  }, [loadDashboard, range])

  const titleOpenTotal = data ? data.titleOpens.movie + data.titleOpens.tv : 0
  const movieShare = titleOpenTotal ? (data.titleOpens.movie / titleOpenTotal) * 100 : 0
  const rangeLabel = data?.range.days === 1 ? '1 day' : `${data?.range.days || 30} days`

  return (
    <section className="overview-page page-enter">
      <div className="page-heading dashboard-heading">
        <div>
          <div className="eyebrow">ALPHAPLAY PLATFORM</div>
          <h1>Dashboard Overview</h1>
          <p>Live platform totals and member title-open activity.</p>
        </div>
        <div className="dashboard-controls">
          <label className="movies-select-wrap">
            <span>Activity period</span>
            <select aria-label="Dashboard activity period" value={range} onChange={event => setRange(event.target.value)}>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
          </label>
          <button className="movies-refresh-button" type="button" onClick={() => loadDashboard(range)} disabled={loading}>
            {loading ? 'Refreshing…' : '↻ Refresh'}
          </button>
          <span className="dashboard-date"><span className="date-mark" aria-hidden="true">▦</span>{currentDate()}</span>
        </div>
      </div>

      {error && (
        <div className="admin-feedback admin-feedback-error dashboard-error" role="alert">
          <span>{error}</span>
          {!data && <button className="movies-refresh-button" type="button" onClick={() => loadDashboard(range)} disabled={loading}>Try again</button>}
        </div>
      )}

      {loading && !data ? (
        <div className="dashboard-state" role="status"><span className="admin-spinner" /> Loading live dashboard data…</div>
      ) : !data ? (
        <div className="dashboard-state dashboard-state-error">
          <h2>Dashboard unavailable</h2>
          <p>The live summary could not be loaded. Your administrator session may have expired.</p>
          <button className="admin-secondary-button" type="button" onClick={() => loadDashboard(range)} disabled={loading}>Retry</button>
        </div>
      ) : (
        <>
          <section className="dashboard-metrics" aria-label="Live platform statistics" aria-busy={loading}>
            {METRICS.map(metric => (
              <MetricCard key={metric[0]} metric={metric} value={data.metrics[metric[0]]} />
            ))}
          </section>

          <div className="dashboard-section-heading">
            <div>
              <span className="eyebrow">MEMBER ACTIVITY</span>
              <h2>Platform activity</h2>
            </div>
            <span className="dashboard-range-note">Last {rangeLabel} · based on RecentActivity records</span>
          </div>

          <section className="dashboard-charts" aria-label={`Registration and title-open activity for the last ${rangeLabel}`} aria-busy={loading}>
            <article className="dashboard-panel growth-panel">
              <div className="panel-heading">
                <div><h3>Account registrations</h3><p>New registered accounts by day (UTC)</p></div>
                <span className="chart-period">{range.toUpperCase()}</span>
              </div>
              <div className="chart-legend"><span className="legend-dot" /> Registered accounts</div>
              <GrowthChart data={data.registrationGrowth} />
            </article>

            <article className="dashboard-panel engagement-panel">
              <div className="panel-heading">
                <div><h3>Title-open activity</h3><p>RecentActivity records by media type</p></div>
              </div>
              {titleOpenTotal === 0 ? (
                <p className="dashboard-empty-chart">No title opens in this period.</p>
              ) : (
                <div className="engagement-content">
                  <div
                    className="engagement-donut"
                    style={{ background: `conic-gradient(#7C3AED 0 ${movieShare}%, #642126 ${movieShare}% 100%)` }}
                    role="img"
                    aria-label={`${data.titleOpens.movie} movie opens and ${data.titleOpens.tv} TV series opens`}
                  >
                    <div><strong>{titleOpenTotal.toLocaleString()}</strong><span>activity rows</span></div>
                  </div>
                  <div className="engagement-legend">
                    <div><span className="legend-swatch movie-swatch" /><span>Movies</span><strong>{data.titleOpens.movie.toLocaleString()}</strong></div>
                    <div><span className="legend-swatch tv-swatch" /><span>TV Series</span><strong>{data.titleOpens.tv.toLocaleString()}</strong></div>
                  </div>
                </div>
              )}
              <div className="engagement-footnote">One recent row per member/title; not every open, playback or watch time</div>
            </article>
          </section>

          <div className="dashboard-section-heading activity-heading">
            <div>
              <span className="eyebrow">RECENT ACTIVITY</span>
              <h2>Recently opened titles</h2>
            </div>
            <span className="dashboard-range-note">Latest 8 records · member identity is not displayed</span>
          </div>

          <section className="dashboard-panel activity-panel" aria-label="Recent title-open activity" aria-busy={loading}>
            <ActivityPanel items={data.recentActivity} />
          </section>

          <div className="dashboard-section-heading quick-heading">
            <div><span className="eyebrow">NAVIGATION</span><h2>Quick actions</h2></div>
          </div>
          <section className="quick-actions" aria-label="Admin quick actions">
            {QUICK_ACTIONS.map(action => (
              <Link className="quick-action" to={action.path} key={action.path}>
                <span className="quick-action-mark" aria-hidden="true">{action.mark}</span>
                <span className="quick-action-copy"><strong>{action.label}</strong><span>{action.detail}</span></span>
                <span className="quick-action-arrow" aria-hidden="true">↗</span>
              </Link>
            ))}
          </section>
        </>
      )}
    </section>
  )
}
