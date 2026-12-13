import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Spinner from '../components/ui/Spinner'
import EventCard from '../components/events/EventCard'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/api'
import { getErrorMessage } from '../utils/errors'

export default function HomePage() {
  const [events, setEvents] = useState<EventItem[] | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    eventService
      .listUpcomingEvents()
      .then((data) => {
        if (!cancelled) setEvents(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load events.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-primary-dark px-6 py-16 text-center text-white shadow-xl sm:px-12">
        <p className="text-sm font-semibold uppercase tracking-widest text-white/80">
          Eventora
        </p>
        <h1 className="mt-3 text-4xl font-extrabold sm:text-5xl">
          Discover events you will love
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-white/85">
          Browse concerts, conferences, workshops and more — book in seconds.
        </p>
        <Link
          to="/events"
          className="mt-8 inline-block rounded-2xl bg-white px-7 py-3.5 font-semibold text-primary transition hover:bg-primary-light"
        >
          Explore Events
        </Link>
      </section>

      <section className="mt-12">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold text-ink">Upcoming Events</h2>
          <Link
            to="/events"
            className="text-sm font-semibold text-primary hover:underline"
          >
            View all
          </Link>
        </div>

        <div className="mt-6">
          {error ? (
            <ErrorState
              message={error}
              onRetry={() => {
                setError('')
                setReloadKey((key) => key + 1)
              }}
            />
          ) : events === null ? (
            <Spinner label="Loading events…" />
          ) : events.length === 0 ? (
            <EmptyState
              title="No upcoming events"
              message="Check back soon — new events are being added."
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {events.slice(0, 6).map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
