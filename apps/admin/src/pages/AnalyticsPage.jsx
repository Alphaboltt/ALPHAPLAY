import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'

function formatShortDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}T00:00:00Z`))
}

function percent(part, total) {
  return total ? Math.round((part / total) * 100) : 0
}

function KpiCard({ label, mark, value, detail }) {
  return (
    <article className="dashboard-metric">
      <div className="metric-top">
        <span className="metric-label">{label}</span>
        <span className="metric-mark" aria-hidden="true">{mark}</span>
      </div>
      <div className="metric-value">{value}</div>
      <div className="metric-bottom">{detail}</div>
    </article>
  )
}

function ActivityBars({ data }) {
  if (!data.length || data.every(item => item.count === 0)) {
    return <p className="dashboard-empty-chart">No title opens in this period.</p>
  }
  const maximum = Math.max(1, ...data.map(item => item.count))
  const total = data.reduce((sum, item) => sum + item.count, 0)
  return (
    <div className="analytics-bars-wrap">
      <div className="analytics-bars" role="img" aria-label={`Title opens per day, ${total.toLocaleString()} in total, busiest day ${maximum.toLocaleString()}`}>
        {data.map(item => (
          <span
            key={item.date}
            className={`analytics-bar${item.count === 0 ? ' analytics-bar-empty' : ''}`}
            style={{ height: item.count === 0 ? '2px' : `${Math.max(4, (item.count / maximum) * 100)}%` }}
            title={`${formatShortDate(item.date)}: ${item.count.toLocaleString()} title ${item.count === 1 ? 'open' : 'opens'}`}
          />
        ))}
      </div>
      <div className="analytics-bars-axis" aria-hidden="true">
        <span>{formatShortDate(data[0].date)}</span>
        <span>Peak {maximum.toLocaleString()}/day</span>
        <span>{formatShortDate(data[data.length - 1].date)}</span>
      </div>
    </div>
  )
}

// Same line-chart pattern as the Overview registrations chart.
function RegistrationsChart({ data }) {
  if (!data.length || data.every(item => item.count === 0)) {
    return <p className="dashboard-empty-chart">No account registrations in this period.</p>
  }
  const maximum = Math.max(1, ...data.map(item => item.count))
  const points = data.map((item, index) => {
    const x = data.length === 1 ? 388 : 24 + index * (704 / (data.length - 1))
    const y = 148 - (item.count / maximum) * 128
    return `${x},${y}`
  }).join(' ')
  const area = `24,148 ${points} 728,148`
  return (
    <div className="growth-chart-wrap">
      <div className="chart-y-labels" aria-hidden="true">
        <span>{maximum.toLocaleString()}</span><span>{Math.ceil(maximum * .75).toLocaleString()}</span>
        <span>{Math.ceil(maximum * .5).toLocaleString()}</span><span>{Math.ceil(maximum * .25).toLocaleString()}</span>
        <span>0</span>
      </div>
      <svg className="growth-chart" viewBox="0 0 760 170" role="img" aria-label="Daily account registrations">
        <defs>
          <linearGradient id="analytics-growth-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#7C3AED" stopOpacity=".22" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[20, 52, 84, 116, 148].map(y => (
          <line key={y} x1="24" x2="752" y1={y} y2={y} className="chart-gridline" />
        ))}
        <polygon points={area} fill="url(#analytics-growth-fill)" />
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
        <span>{formatShortDate(data[0].date)}</span>
        <span>{formatShortDate(data[data.length - 1].date)}</span>
      </div>
    </div>
  )
}

function SplitBar({ movie, tv, emptyLabel }) {
  const total = movie + tv
  if (total === 0) return <p className="dashboard-empty-chart">{emptyLabel}</p>
  return (
    <div className="analytics-split">
      <div
        className="analytics-split-bar"
        role="img"
        aria-label={`${movie.toLocaleString()} movies and ${tv.toLocaleString()} TV series`}
      >
        <span className="analytics-split-movie" style={{ width: `${(movie / total) * 100}%` }} />
        <span className="analytics-split-tv" style={{ width: `${(tv / total) * 100}%` }} />
      </div>
      <div className="engagement-legend analytics-split-legend">
        <div><span className="legend-swatch movie-swatch" /><span>Movies</span><strong>{movie.toLocaleString()} · {percent(movie, total)}%</strong></div>
        <div><span className="legend-swatch tv-swatch" /><span>TV Series</span><strong>{tv.toLocaleString()} · {percent(tv, total)}%</strong></div>
      </div>
    </div>
  )
}

function TopTitlesTable({ items, totalOpens }) {
  if (items.length === 0) {
    return <p className="dashboard-empty-activity">No title opens recorded in this period.</p>
  }
  const maximum = Math.max(1, ...items.map(item => item.count))
  return (
    <div className="activity-table-wrap">
      <table className="activity-table analytics-top-table">
        <thead>
          <tr><th>#</th><th>TITLE</th><th>MEDIA TYPE</th><th>OPENS</th><th>SHARE OF OPENS</th></tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={`${item.mediaType}-${item.tmdbId}-${item.title}`}>
              <td className="activity-time">{index + 1}</td>
              <td><span className="activity-action">{item.title}</span></td>
              <td>
                <span className={`activity-category category-${item.mediaType.toLowerCase()}`}>
                  {item.mediaType === 'TV' ? 'TV Series' : 'Movie'}
                </span>
              </td>
              <td>{item.count.toLocaleString()}</td>
              <td>
                <span className="analytics-share">
                  <span className="analytics-share-track" aria-hidden="true">
                    <span style={{ width: `${(item.count / maximum) * 100}%` }} />
                  </span>
                  <span>{percent(item.count, totalOpens)}%</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const loadAnalytics = useCallback(async (selectedRange = range) => {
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
          : 'Analytics could not be loaded. Please try again.')
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [range])

  useEffect(() => {
    loadAnalytics(range)
  }, [loadAnalytics, range])

  const titleOpens = data?.titleOpens || { movie: 0, tv: 0 }
  const titleOpenTotal = titleOpens.movie + titleOpens.tv
  const watchlistByType = data?.watchlistByType || { movie: 0, tv: 0 }
  const rangeLabel = `${data?.range.days || 30} days`

  return (
    <section className="analytics-page page-enter">
      <div className="page-heading dashboard-heading">
        <div>
          <div className="eyebrow">INSIGHTS</div>
          <h1>Analytics</h1>
          <p>Registrations, title-open activity, and watchlist totals from live platform records.</p>
        </div>
        <div className="dashboard-controls">
          <label className="movies-select-wrap">
            <span>Activity period</span>
            <select aria-label="Analytics activity period" value={range} onChange={event => setRange(event.target.value)}>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
            </select>
          </label>
          <button className="movies-refresh-button" type="button" onClick={() => loadAnalytics(range)} disabled={loading}>
            {loading ? 'Refreshing…' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="admin-feedback admin-feedback-error dashboard-error" role="alert">
          <span>{error}</span>
          <button className="movies-refresh-button" type="button" onClick={() => loadAnalytics(range)} disabled={loading}>Try again</button>
        </div>
      )}

      {loading && !data ? (
        <div className="dashboard-state" role="status"><span className="admin-spinner" /> Loading analytics…</div>
      ) : !data ? (
        <div className="dashboard-state dashboard-state-error">
          <h2>Analytics unavailable</h2>
          <p>The live summary could not be loaded. Your administrator session may have expired.</p>
          <button className="admin-secondary-button" type="button" onClick={() => loadAnalytics(range)} disabled={loading}>Retry</button>
        </div>
      ) : (
        <>
          <section className="dashboard-metrics analytics-kpis" aria-label="Analytics key figures" aria-busy={loading}>
            <KpiCard
              label="New users"
              mark="NU"
              value={(data.newUsersInRange ?? 0).toLocaleString()}
              detail={`Registered in the last ${rangeLabel}`}
            />
            <KpiCard
              label="Active members"
              mark="AM"
              value={data.metrics.recentlyActiveMembers.toLocaleString()}
              detail={`Members with title opens in the last ${rangeLabel}`}
            />
            <KpiCard
              label="Title opens"
              mark="TO"
              value={titleOpenTotal.toLocaleString()}
              detail={`Title-open records in the last ${rangeLabel}`}
            />
            <KpiCard
              label="Watchlist entries"
              mark="WL"
              value={data.metrics.watchlistEntries.toLocaleString()}
              detail="Saved items across all accounts, all time"
            />
            <KpiCard
              label="Movie / TV split"
              mark="MV"
              value={`${titleOpens.movie.toLocaleString()} / ${titleOpens.tv.toLocaleString()}`}
              detail={`Opens: ${percent(titleOpens.movie, titleOpenTotal)}% movies · ${percent(titleOpens.tv, titleOpenTotal)}% TV`}
            />
          </section>

          <div className="dashboard-section-heading">
            <div>
              <span className="eyebrow">MEMBER ACTIVITY</span>
              <h2>Activity in the last {rangeLabel}</h2>
            </div>
            <span className="dashboard-range-note">Daily counts in UTC</span>
          </div>

          <section className="dashboard-charts" aria-label="Title opens and watchlist by type" aria-busy={loading}>
            <article className="dashboard-panel analytics-panel">
              <div className="panel-heading">
                <div><h3>Title opens by day</h3><p>Title-open records per day (UTC)</p></div>
                <span className="chart-period">{range.toUpperCase()}</span>
              </div>
              <div className="chart-legend"><span className="legend-dot" /> Title opens</div>
              <ActivityBars data={data.activityByDay || []} />
            </article>

            <article className="dashboard-panel analytics-panel">
              <div className="panel-heading">
                <div><h3>Watchlist by type</h3><p>Saved items across all accounts, all time</p></div>
              </div>
              <SplitBar movie={watchlistByType.movie} tv={watchlistByType.tv} emptyLabel="No watchlist entries yet." />
            </article>
          </section>

          <section className="dashboard-charts analytics-charts-row" aria-label="Registrations and catalogue totals" aria-busy={loading}>
            <article className="dashboard-panel analytics-panel">
              <div className="panel-heading">
                <div><h3>Account registrations</h3><p>New registered accounts by day (UTC)</p></div>
                <span className="chart-period">{range.toUpperCase()}</span>
              </div>
              <div className="chart-legend"><span className="legend-dot" /> Registered accounts</div>
              <RegistrationsChart data={data.registrationGrowth || []} />
            </article>

            <article className="dashboard-panel analytics-panel">
              <div className="panel-heading">
                <div><h3>Catalogue totals</h3><p>Current catalogue and account totals</p></div>
              </div>
              <dl className="analytics-stat-rows">
                <div><dt>Published movies</dt><dd>{data.metrics.publishedMovies.toLocaleString()}</dd></div>
                <div><dt>Draft movies</dt><dd>{data.metrics.draftMovies.toLocaleString()}</dd></div>
                <div><dt>Published TV series</dt><dd>{data.metrics.publishedTVSeries.toLocaleString()}</dd></div>
                <div><dt>Draft TV series</dt><dd>{data.metrics.draftTVSeries.toLocaleString()}</dd></div>
                <div><dt>Registered users</dt><dd>{data.metrics.registeredUsers.toLocaleString()}</dd></div>
                <div><dt>Administrators</dt><dd>{data.metrics.administrators.toLocaleString()}</dd></div>
              </dl>
            </article>
          </section>

          <div className="dashboard-section-heading">
            <div>
              <span className="eyebrow">TOP TITLES</span>
              <h2>Most opened titles</h2>
            </div>
            <span className="dashboard-range-note">Top 10 in the last {rangeLabel} · member identity is not displayed</span>
          </div>

          <section className="dashboard-panel activity-panel" aria-label="Top titles by title opens" aria-busy={loading}>
            <TopTitlesTable items={data.topTitles || []} totalOpens={titleOpenTotal} />
          </section>

          <p className="analytics-footnote">
            Activity here means title opens: one recent row per member/title, refreshed when a member
            opens that title again. It is not a count of every open, playback, or watch time, so older
            opens of the same title by the same member are not double-counted.
          </p>
        </>
      )}
    </section>
  )
}
