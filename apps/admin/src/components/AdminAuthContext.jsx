import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'

const AdminAuthContext = createContext(null)

export function AdminAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [restoreError, setRestoreError] = useState('')

  useEffect(() => {
    let active = true
    adminApi.me()
      .then(result => {
        if (active) setUser(result.user)
      })
      .catch(error => {
        if (!active) return
        setUser(null)
        if (!(error instanceof AdminApiError) || ![401, 403].includes(error.status)) {
          setRestoreError(error.message || 'Unable to verify your administrator session.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [])

  async function login(email, password) {
    const result = await adminApi.login(email, password)
    setRestoreError('')
    setUser(result.user)
    return result.user
  }

  async function logout() {
    await adminApi.logout()
    setUser(null)
    setRestoreError('')
  }

  const value = useMemo(() => ({
    user,
    loading,
    restoreError,
    login,
    logout,
  }), [user, loading, restoreError])

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext)
  if (!context) throw new Error('useAdminAuth must be used within AdminAuthProvider.')
  return context
}
