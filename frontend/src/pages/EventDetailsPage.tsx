import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Input from '../components/ui/Input'
import Spinner from '../components/ui/Spinner'
import * as bookingService from '../services/bookingService'
import * as eventService from '../services/eventService'
import type { Booking, EventItem } from '../types/api'
import { getErrorMessage } from '../utils/errors'
import { formatDateTime, formatPrice } from '../utils/formatters'
import { getCategoryGradient, getEventImage } from '../utils/eventImages'

export default function EventDetailsPage() {
  const { eventId } = useParams<{ eventId: string }>()
  const [event, setEvent] = useState<EventItem | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [tickets, setTickets] = useState(1)
  const [bookingError, setBookingError] = useState('')
  const [showConfirm, setShowConfirm] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [lastBooking, setLastBooking] = useState<Booking | null>(null)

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

  function validateQuantity(): string {
    if (!event) return ''
    if (!Number.isInteger(tickets) || tickets < 1) {
      return 'Please select at least 1 ticket.'
    }
    if (tickets > event.available_seats) {
      return `Only ${event.available_seats} seats available.`
    }
    return ''
  }

  function handleBookClick() {
    const validationError = validateQuantity()
    setBookingError(validationError)
    if (validationError) return
    setShowConfirm(true)
  }

  async function handleConfirmBooking() {
    if (!event || submitting) return
    setSubmitting(true)
    setBookingError('')
    try {
      const created = await bookingService.bookTickets(event.id, tickets)
      setLastBooking(created)
      setShowConfirm(false)
      // Refresh availability from the server after booking.
      const refreshed = await eventService.getEvent(event.id)
      setEvent(refreshed)
    } catch (err) {
      setShowConfirm(false)
      setBookingError(
        getErrorMessage(err, 'Could not complete your booking. Please try again.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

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
  const isPast = new Date(event.date_time).getTime() <= Date.now()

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

          {lastBooking ? (
            <div
              role="status"
              className="mt-6 rounded-2xl bg-emerald-50 px-5 py-4 text-emerald-700 ring-1 ring-emerald-200"
            >
              <p className="font-semibold">Booking successful!</p>
              <p className="mt-1 text-sm">
                {lastBooking.tickets}{' '}
                {lastBooking.tickets === 1 ? 'ticket' : 'tickets'} booked for{' '}
                {formatPrice(lastBooking.total_price)}. View it any time
                under My Bookings.
              </p>
              <Link
                to="/my-bookings"
                className="mt-2 inline-block text-sm font-semibold underline"
              >
                Go to My Bookings
              </Link>
            </div>
          ) : null}

          <section className="mt-6 rounded-2xl border border-slate-200 p-5">
            <h2 className="text-lg font-bold text-ink">Book tickets</h2>

            {isPast ? (
              <p className="mt-2 text-sm font-medium text-red-600">
                This event has ended.
              </p>
            ) : soldOut ? (
              <p className="mt-2 text-sm font-medium text-red-600">
                Sold out — no seats are currently available.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate-soft">
                  {event.available_seats} available seats
                </p>
                <div className="mt-4 flex flex-wrap items-end gap-4">
                  <div>
                    <div className="flex items-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Decrease tickets"
                        disabled={tickets <= 1}
                        onClick={() =>
                          setTickets((value) => Math.max(1, value - 1))
                        }
                      >
                        −
                      </Button>
                      <div className="w-24">
                        <Input
                          label="Number of Tickets"
                          type="number"
                        min="1"
                        value={tickets}
                          onChange={(event) =>
                            setTickets(Number(event.target.value))
                          }
                        />
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Increase tickets"
                        disabled={tickets >= event.available_seats}
                        onClick={() =>
                          setTickets((value) =>
                            Math.min(event.available_seats, value + 1),
                          )
                        }
                      >
                        +
                      </Button>
                    </div>
                  </div>
                  <div className="ml-auto">
                    <p className="text-xs uppercase tracking-wide text-slate-soft">
                      Estimated total
                    </p>
                    <p className="text-xl font-extrabold text-primary">
                      {formatPrice(
                        Number(event.ticket_price) * tickets,
                      )}
                    </p>
                  </div>
                </div>
              </>
            )}

            {bookingError ? (
              <p
                role="alert"
                className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600"
              >
                {bookingError}
              </p>
            ) : null}

            <div className="mt-5">
              <Button
                size="lg"
                disabled={soldOut || isPast}
                onClick={handleBookClick}
              >
                Book Tickets
              </Button>
            </div>
            <p className="mt-3 text-xs text-slate-soft">
              Final availability, validation and pricing are confirmed by the
              server when you book.
            </p>
          </section>
        </div>
      </div>

      {showConfirm ? (
        <ConfirmModal
          title="Confirm your booking"
          confirmLabel="Confirm Booking"
          loading={submitting}
          onConfirm={handleConfirmBooking}
          onCancel={() => setShowConfirm(false)}
        >
          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt>Event</dt>
              <dd className="font-semibold text-ink">{event.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Tickets</dt>
              <dd className="font-semibold text-ink">{tickets}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Unit price</dt>
              <dd className="font-semibold text-ink">
                {formatPrice(event.ticket_price)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <dt>Estimated total</dt>
              <dd className="font-semibold text-primary">
                {formatPrice(Number(event.ticket_price) * tickets)}
              </dd>
            </div>
          </dl>
          <p className="mt-3">
            The server performs final validation and pricing — the amount you
            are charged is the booking total returned by the server.
          </p>
        </ConfirmModal>
      ) : null}
    </main>
  )
}
