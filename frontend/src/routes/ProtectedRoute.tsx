import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import Spinner from '../components/ui/Spinner'
import { useAuth } from '../context/AuthContext'

interface ProtectedRouteProps {
  children: ReactNode
  requireAdmin?: boolean
}

/**
 * Guards protected pages. Holds rendering while the session is being
 * restored (prevents content flash). Unauthenticated users are sent to
 * /login with the intended path preserved in `from`; authenticated
 * non-admins hitting an admin route are sent home.
 */
export default function ProtectedRoute({
  children,
  requireAdmin = false,
}: ProtectedRouteProps) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <Spinner label="Checking your session…" />
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (requireAdmin && user.role !== 'ADMIN') {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
