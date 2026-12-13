
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Navbar from './components/layout/Navbar'

function FoundationHome() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-3xl bg-gradient-to-br from-primary to-primary-dark px-6 py-16 text-center text-white shadow-xl sm:px-12">
        <p className="text-sm font-semibold uppercase tracking-widest text-white/80">
          Eventora
        </p>
        <h1 className="mt-3 text-4xl font-extrabold sm:text-5xl">
          Discover events you will love
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-white/85">
          Browse concerts, conferences, workshops and more — book in
          seconds. (Foundation build: customer and admin pages arrive in
          the next stages.)
        </p>
      </div>
    </main>
  )
}

function App() {
  return (
    <BrowserRouter>
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <div className="flex-1">
          <Routes>
            <Route path="/" element={<FoundationHome />} />
            <Route path="*" element={<FoundationHome />} />
          </Routes>
        </div>
        <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-soft">
          © {new Date().getFullYear()} Eventora — Event Ticket Booking
        </footer>
      </div>
    </BrowserRouter>
  )
}

export default App
