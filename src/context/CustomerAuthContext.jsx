import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { CustomerAuthError, customerAuthApi } from '../lib/customerAuth.js'

const CustomerAuthContext = createContext(null)

export function CustomerAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [sessionError, setSessionError] = useState('')
  const sessionCheckVersion = useRef(0)

  useEffect(() => {
    let active = true
    const version = ++sessionCheckVersion.current

    customerAuthApi.getCurrentUser()
      .then(currentUser => {
        if (active && sessionCheckVersion.current === version) {
          setUser(currentUser)
          setStatus('authenticated')
        }
      })
      .catch(error => {
        if (!active || sessionCheckVersion.current !== version) return
        if (!(error instanceof CustomerAuthError) || error.status !== 401) {
          setSessionError(error.message || 'Unable to verify your account right now.')
        }
        setUser(null)
        setStatus('unauthenticated')
      })

    return () => { active = false }
  }, [])

  const login = useCallback(async credentials => {
    sessionCheckVersion.current += 1
    setSessionError('')
    try {
      const authenticatedUser = await customerAuthApi.login(credentials)
      setUser(authenticatedUser)
      setStatus('authenticated')
      return authenticatedUser
    } catch (error) {
      setStatus('unauthenticated')
      throw error
    }
  }, [])

  const register = useCallback(input => customerAuthApi.register(input), [])

  const updateProfile = useCallback(async profile => {
    const updatedUser = await customerAuthApi.updateProfile(profile)
    setUser(updatedUser)
    return updatedUser
  }, [])

  const changePassword = useCallback(input => customerAuthApi.changePassword(input), [])

  const requestPasswordReset = useCallback(
    input => customerAuthApi.requestPasswordReset(input),
    [],
  )

  const resetPassword = useCallback(async input => {
    await customerAuthApi.resetPassword(input)
    sessionCheckVersion.current += 1
    setUser(null)
    setStatus('unauthenticated')
    setSessionError('')
  }, [])

  const logout = useCallback(async () => {
    sessionCheckVersion.current += 1
    await customerAuthApi.logout()
    setUser(null)
    setStatus('unauthenticated')
    setSessionError('')
  }, [])

  const retrySessionCheck = useCallback(async () => {
    const version = ++sessionCheckVersion.current
    customerAuthApi.clearCurrentUserCache()
    setSessionError('')
    setStatus('loading')
    try {
      const currentUser = await customerAuthApi.getCurrentUser()
      if (sessionCheckVersion.current === version) {
        setUser(currentUser)
        setStatus('authenticated')
      }
    } catch (error) {
      if (sessionCheckVersion.current === version) {
        if (!(error instanceof CustomerAuthError) || error.status !== 401) {
          setSessionError(error.message || 'Unable to verify your account right now.')
        }
        setUser(null)
        setStatus('unauthenticated')
      }
    }
  }, [])

  const value = {
    user,
    status,
    isAuthenticated: status === 'authenticated',
    sessionError,
    login,
    register,
    updateProfile,
    changePassword,
    requestPasswordReset,
    resetPassword,
    logout,
    retrySessionCheck,
  }

  return <CustomerAuthContext.Provider value={value}>{children}</CustomerAuthContext.Provider>
}

export function useCustomerAuth() {
  const context = useContext(CustomerAuthContext)
  if (!context) throw new Error('useCustomerAuth must be used within CustomerAuthProvider.')
  return context
}
