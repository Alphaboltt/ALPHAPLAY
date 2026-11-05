import { Navigate, Route, Routes } from 'react-router-dom'
import { useAdminAuth } from '../components/AdminAuthContext.jsx'
import AdminLayout from '../components/AdminLayout.jsx'
import AuthLoading from '../components/AuthLoading.jsx'
import AdministratorsPage from '../pages/AdministratorsPage.jsx'
import AnalyticsPage from '../pages/AnalyticsPage.jsx'
import LoginPage from '../pages/LoginPage.jsx'
import MoviesPage from '../pages/MoviesPage.jsx'
import OverviewPage from '../pages/OverviewPage.jsx'
import SettingsPage from '../pages/SettingsPage.jsx'
import TVSeriesPage from '../pages/TVSeriesPage.jsx'
import UsersPage from '../pages/UsersPage.jsx'
import RequireAdmin from './RequireAdmin.jsx'

export default function AdminRouter() {
  const { user, loading, restoreError } = useAdminAuth()

  if (loading) return <AuthLoading />

  return (
    <Routes>
      <Route
        path="/login"
        element={user?.role === 'ADMIN'
          ? <Navigate to="/overview" replace />
          : <LoginPage restoreError={restoreError} />}
      />
      <Route element={<RequireAdmin />}>
        <Route element={<AdminLayout />}>
          <Route index element={<Navigate to="/overview" replace />} />
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/movies" element={<MoviesPage />} />
          <Route path="/tv-series" element={<TVSeriesPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/administrators" element={<AdministratorsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={user?.role === 'ADMIN' ? '/overview' : '/login'} replace />} />
    </Routes>
  )
}
