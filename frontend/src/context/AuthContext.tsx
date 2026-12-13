import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import {
  TOKEN_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
} from '../services/apiClient'
import * as authService from '../services/authService'
import type { User } from '../types/api'

interface AuthContextValue {
  user: User | null
  loading: boolean
  isAuthenticated: boolean
  isAdmin: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function restoreSession() {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (!token) {
        if (!cancelled) setLoading(false)
        return
      }
      try {
        const me = await authService.getMe()
        if (!cancelled) setUser(me)
      } catch {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void restoreSession()
    return () => {
      cancelled = true
    }
  }, [])

  // Any 401 from apiClient clears the stored token and fires
  // UNAUTHORIZED_EVENT; mirror that in React state so the navbar and
  // route guards immediately reflect the logged-out state. React
  // Router guards handle the redirect; no full-page navigation here.
  useEffect(() => {
    function handleUnauthorized() {
      setUser((current) => {
        if (current === null) {
          return current
        }
        localStorage.removeItem(TOKEN_STORAGE_KEY)
        return null
      })
    }
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
    return () =>
      window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized)
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const tokens = await authService.login({ email, password })
    localStorage.setItem(TOKEN_STORAGE_KEY, tokens.access_token)
    const me = await authService.getMe()
    setUser(me)
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setUser(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAuthenticated: user !== null,
      isAdmin: user?.role === 'ADMIN',
      login,
      logout,
    }),
    [user, loading, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}

