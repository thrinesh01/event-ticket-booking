
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Navbar from './components/layout/Navbar'
import { AuthProvider } from './context/AuthContext'
import EventDetailsPage from './pages/EventDetailsPage'
import ExploreEventsPage from './pages/ExploreEventsPage'
import HomePage from './pages/HomePage'
import MyBookingsPage from './pages/MyBookingsPage'
import LoginPage from './pages/auth/LoginPage'
import RegisterPage from './pages/auth/RegisterPage'
import ProtectedRoute from './routes/ProtectedRoute'

function PlaceholderPage({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-3xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm sm:px-12">
        <h1 className="text-3xl font-extrabold text-ink">{title}</h1>
        <p className="mx-auto mt-3 max-w-xl text-slate-soft">
          This page is being built in a later phase.
        </p>
      </div>
    </main>
  )
}

function NotFoundPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 lg:px-8">
      <h1 className="text-4xl font-extrabold text-ink">Page not found</h1>
      <p className="mt-3 text-slate-soft">
        The page you are looking for does not exist.
      </p>
      <Link
        to="/"
        className="mt-6 inline-block rounded-xl bg-primary px-6 py-3 font-semibold text-white transition hover:bg-primary-dark"
      >
        Back to home
      </Link>
    </main>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="flex min-h-screen flex-col">
          <Navbar />
          <div className="flex-1">
            <Routes>
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <HomePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/events"
                element={
                  <ProtectedRoute>
                    <ExploreEventsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/events/:eventId"
                element={
                  <ProtectedRoute>
                    <EventDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/my-bookings"
                element={
                  <ProtectedRoute>
                    <MyBookingsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requireAdmin>
                    <PlaceholderPage title="Admin Dashboard" />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>
          <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-soft">
            © {new Date().getFullYear()} Eventora — Event Ticket Booking
          </footer>
        </div>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
