import { Link } from 'react-router-dom'

export default function PlaceholderPage({ eyebrow, title, description, mark }) {
  return (
    <section className="placeholder-page page-enter">
      <div className="page-heading">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="page-mark" aria-hidden="true">{mark}</div>
      </div>
      <div className="empty-panel">
        <div className="empty-icon" aria-hidden="true">{mark}</div>
        <span className="empty-kicker">FOUNDATION PHASE</span>
        <h2>This workspace is being prepared</h2>
        <p>
          This section is a navigation placeholder. Its tools and data will be added
          in a later approved phase.
        </p>
        <Link className="quiet-link" to="/overview">Return to overview <span aria-hidden="true">→</span></Link>
      </div>
    </section>
  )
}
