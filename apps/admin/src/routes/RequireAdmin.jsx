import { Navigate, Outlet, useLocation } from 'react-router-dom'
import AuthLoading from '../components/AuthLoading.jsx'
import { useAdminAuth } from '../components/AdminAuthContext.jsx'

export default function RequireAdmin() {
  const { user, loading } = useAdminAuth()
  const location = useLocation()

  if (loading) return <AuthLoading />
  if (!user || user.role !== 'ADMIN') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return <Outlet />
}
