export default function AuthLoading() {
  return (
    <main className="auth-loading" role="status" aria-live="polite">
      <span className="loading-mark" aria-hidden="true">A</span>
      <span className="loading-label">VERIFYING ADMINISTRATOR SESSION</span>
    </main>
  )
}
