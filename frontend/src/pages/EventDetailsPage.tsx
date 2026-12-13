import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Spinner from '../components/ui/Spinner'
import * as eventService from '../services/eventService'
import type { EventItem } from '../types/api'
import { getErrorMessage } from '../utils/errors'
import { formatDateTime, formatPrice } from '../utils/formatters'
import { getCategoryGradient, getEventImage } from '../utils/eventImages'

export default function EventDetailsPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const [event, setEvent] = useState<EventItem | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!eventId) return
    let cancelled = false
    eventService
      .getEvent(eventId)
      .then((data) => {
        if (!cancelled) setEvent(data)
      })
      .catch((err) => {
        if (cancelled) return
        // 404 -> friendly "not found" state; everything else -> retryable error.
        const status = (err as { response?: { status?: number } })?.response
          ?.status
        if (status === 404) {
          setMissing(true)
        } else {
          setError(getErrorMessage(err, 'Could not load this event.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [eventId])

  if (missing) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <EmptyState
          title="Event not found"
          message="This event may have been removed or the link is incorrect."
        />
        <div className="mt-6 text-center">
          <Link
            to="/events"
            className="inline-block rounded-xl bg-primary px-6 py-3 font-semibold text-white transition hover:bg-primary-dark"
          >
            Browse events
          </Link>
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <ErrorState message={error} />
      </main>
    )
  }

  if (!event) {
    return <Spinner label="Loading event…" />
  }

  const soldOut = event.available_seats <= 0

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/events"
        className="text-sm font-semibold text-primary hover:underline"
      >
        ← Back to events
      </Link>

      <div className="mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div
          className={`relative h-64 bg-gradient-to-br ${getCategoryGradient(event.category)} sm:h-80`}
        >
          <img
            src={getEventImage(event.category)}
            alt={event.name}
            className="h-full w-full object-cover"
            onError={(e) => {
              ;(e.currentTarget as HTMLImageElement).style.display = 'none'
            }}
          />
          <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-ink">
            {event.category}
          </span>
          {soldOut ? (
            <span className="absolute right-4 top-4 rounded-full bg-red-600 px-3 py-1 text-xs font-semibold text-white">
              Sold out
            </span>
          ) : null}
        </div>

        <div className="p-6 sm:p-8">
          <h1 className="text-3xl font-extrabold text-ink">{event.name}</h1>
          <p className="mt-2 text-slate-soft">{event.venue}</p>

          <dl className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-primary-light/60 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-soft">
                Date &amp; Time
              </dt>
              <dd className="mt-1 font-semibold text-ink">
                {formatDateTime(event.date_time)}
              </dd>
            </div>
            <div className="rounded-2xl bg-primary-light/60 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-soft">
                Ticket Price
              </dt>
              <dd className="mt-1 font-semibold text-ink">
                {formatPrice(event.ticket_price)}
              </dd>
            </div>
            <div className="rounded-2xl bg-primary-light/60 p-4">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-soft">
                Available Seats
              </dt>
              <dd className="mt-1 font-semibold text-ink">
                {soldOut ? 'Sold out' : event.available_seats}
              </dd>
            </div>
          </dl>

          <p className="mt-6 text-sm text-slate-soft">
            Booking opens in the next phase — this page shows live event
            details only.
          </p>
        </div>
      </div>
    </main>
  )
}
