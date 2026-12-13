import { useEffect, useState } from 'react'

import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Spinner from '../components/ui/Spinner'
import StatusBadge from '../components/ui/StatusBadge'
import * as bookingService from '../services/bookingService'
import type { Booking } from '../types/api'
import { getErrorMessage } from '../utils/errors'
import { formatDateTime, formatPrice } from '../utils/formatters'

function BookingCard({
  booking,
  onCancelRequest,
}: {
  booking: Booking
  onCancelRequest?: (booking: Booking) => void
}) {
  const ev = booking.event
  const cancellable =
    booking.status === 'CONFIRMED' &&
    ev !== null &&
    new Date(ev.date_time).getTime() > Date.now()

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-ink">
            {ev ? ev.name : 'Event unavailable'}
          </h3>
          {ev ? (
            <p className="mt-0.5 text-sm text-slate-soft">
              {ev.venue} · {formatDateTime(ev.date_time)}
            </p>
          ) : null}
          <p className="mt-0.5 text-sm text-slate-soft">
            Booked on {formatDateTime(booking.booked_at)}
            {booking.cancelled_at
              ? ` · Cancelled on ${formatDateTime(booking.cancelled_at)}`
              : ''}
          </p>
        </div>
        <StatusBadge status={booking.status} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-sm">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-soft">
            Tickets
          </dt>
          <dd className="mt-0.5 font-semibold text-ink">{booking.tickets}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-soft">
            Unit Price
          </dt>
          <dd className="mt-0.5 font-semibold text-ink">
            {formatPrice(booking.unit_price)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-soft">
            Total Paid
          </dt>
          <dd className="mt-0.5 font-semibold text-ink">
            {formatPrice(booking.total_price)}
          </dd>
        </div>
      </dl>

      {cancellable && onCancelRequest ? (
        <div className="mt-5 flex justify-end">
          <Button
            variant="danger"
            size="sm"
            onClick={() => onCancelRequest(booking)}
          >
            Cancel Booking
          </Button>
        </div>
      ) : null}
    </article>
  )
}

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState<Booking[] | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [pendingCancel, setPendingCancel] = useState<Booking | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState('')

  useEffect(() => {
    let cancelled = false
    bookingService
      .getMyBookings()
      .then((data) => {
        if (!cancelled) setBookings(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load your bookings.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  async function handleCancelConfirm() {
    if (!pendingCancel || cancelling) return
    setCancelling(true)
    setCancelError('')
    try {
      const updated = await bookingService.cancelBooking(pendingCancel.id)
      setBookings((current) =>
        current === null
          ? current
          : current.map((b) => (b.id === updated.id ? updated : b)),
      )
      setPendingCancel(null)
    } catch (err) {
      setCancelError(
        getErrorMessage(err, 'Could not cancel this booking. Please try again.'),
      )
      setPendingCancel(null)
    } finally {
      setCancelling(false)
    }
  }

  const confirmed = (bookings ?? []).filter(
    (b) => b.status === 'CONFIRMED',
  )
  const cancelledList = (bookings ?? []).filter(
    (b) => b.status === 'CANCELLED',
  )

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-ink">My Bookings</h1>
      <p className="mt-1 text-slate-soft">
        Your ticket history with the prices you paid.
      </p>

      {cancelError ? (
        <p
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600"
        >
          {cancelError}
        </p>
      ) : null}

      {error ? (
        <div className="mt-8">
          <ErrorState
            message={error}
            onRetry={() => {
              setError('')
              setReloadKey((key) => key + 1)
            }}
          />
        </div>
      ) : bookings === null ? (
        <Spinner label="Loading your bookings…" />
      ) : bookings.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="No bookings yet"
            message="When you book tickets, they will appear here."
          />
        </div>
      ) : (
        <>
          <section className="mt-8">
            <h2 className="text-xl font-extrabold text-ink">
              Confirmed Bookings
            </h2>
            {confirmed.length === 0 ? (
              <p className="mt-3 text-sm text-slate-soft">
                No confirmed bookings right now.
              </p>
            ) : (
              <div className="mt-4 grid gap-5 lg:grid-cols-2">
                {confirmed.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    onCancelRequest={setPendingCancel}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="mt-12">
            <h2 className="text-xl font-extrabold text-ink">
              Cancelled Bookings
            </h2>
            {cancelledList.length === 0 ? (
              <p className="mt-3 text-sm text-slate-soft">
                Nothing cancelled yet.
              </p>
            ) : (
              <div className="mt-4 grid gap-5 lg:grid-cols-2">
                {cancelledList.map((booking) => (
                  <BookingCard key={booking.id} booking={booking} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {pendingCancel ? (
        <ConfirmModal
          title="Cancel this booking?"
          confirmLabel="Yes, cancel booking"
          confirmVariant="danger"
          loading={cancelling}
          onConfirm={handleCancelConfirm}
          onCancel={() => setPendingCancel(null)}
        >
          <p>
            You are about to cancel{' '}
            <span className="font-semibold text-ink">
              {pendingCancel.event?.name ?? 'this booking'}
            </span>{' '}
            ({pendingCancel.tickets}{' '}
            {pendingCancel.tickets === 1 ? 'ticket' : 'tickets'}). The seats
            will be released back to the event.
          </p>
        </ConfirmModal>
      ) : null}
    </main>
  )
}

