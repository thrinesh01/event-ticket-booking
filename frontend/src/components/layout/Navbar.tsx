import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'

import { useAuth } from '../../context/AuthContext'

export default function Navbar() {
  const { user, isAdmin, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const userName = user?.name ?? null

  function handleLogout() {
    logout()
    navigate('/', { replace: true })
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-primary-light text-primary'
        : 'text-slate-soft hover:text-ink'
    }`

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-lg text-white">
            🎟️
          </span>
          <span className="text-lg font-extrabold tracking-tight text-ink">
            Eventora
          </span>
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          <NavLink to="/" end className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/events" className={linkClass}>
            Explore Events
          </NavLink>
          {userName ? (
            <>
              <NavLink to="/my-bookings" className={linkClass}>
                My Bookings
              </NavLink>
              {isAdmin ? (
                <NavLink to="/admin" className={linkClass}>
                  Admin Dashboard
                </NavLink>
              ) : null}
              <span className="ml-3 hidden text-sm text-slate-soft lg:inline">
                Hi, {userName}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="ml-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary transition hover:bg-primary-light"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Login
              </NavLink>
              <NavLink
                to="/register"
                className="ml-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
              >
                Register
              </NavLink>
            </>
          )}
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-ink md:hidden"
          aria-label="Toggle menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          ☰
        </button>
      </nav>

      {open ? (
        <div className="border-t border-slate-100 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            <NavLink to="/" end className={linkClass} onClick={() => setOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/events" className={linkClass} onClick={() => setOpen(false)}>
              Explore Events
            </NavLink>
            {userName ? (
              <>
                <NavLink
                  to="/my-bookings"
                  className={linkClass}
                  onClick={() => setOpen(false)}
                >
                  My Bookings
                </NavLink>
                {isAdmin ? (
                  <NavLink
                    to="/admin"
                    className={linkClass}
                    onClick={() => setOpen(false)}
                  >
                    Admin Dashboard
                  </NavLink>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    handleLogout()
                  }}
                  className="rounded-lg px-3 py-2 text-left text-sm font-semibold text-primary"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={linkClass} onClick={() => setOpen(false)}>
                  Login
                </NavLink>
                <NavLink
                  to="/register"
                  className={linkClass}
                  onClick={() => setOpen(false)}
                >
                  Register
                </NavLink>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  )
}
