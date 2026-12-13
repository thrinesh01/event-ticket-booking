import { useEffect, useState } from 'react'

import EventForm from '../../components/admin/EventForm'
import Button from '../../components/ui/Button'
import ConfirmModal from '../../components/ui/ConfirmModal'
import EmptyState from '../../components/ui/EmptyState'
import ErrorState from '../../components/ui/ErrorState'
import Input from '../../components/ui/Input'
import Spinner from '../../components/ui/Spinner'
import * as eventService from '../../services/eventService'
import type {
  EventCreatePayload,
  EventItem,
  EventUpdatePayload,
} from '../../types/api'
import { getErrorMessage } from '../../utils/errors'
import { formatDateTime, formatPrice } from '../../utils/formatters'

type Panel = 'none' | 'create' | 'edit' | 'add-seats' | 'delete'

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-soft">
        {label}
      </p>
      <p className="mt-1 text-3xl font-extrabold text-ink">{value}</p>
    </div>
  )
}

export default function AdminPage() {
  const [events, setEvents] = useState<EventItem[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [panel, setPanel] = useState<Panel>('none')
  const [selected, setSelected] = useState<EventItem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [additionalSeats, setAdditionalSeats] = useState('')
  const [seatsError, setSeatsError] = useState('')

  useEffect(() => {
    let cancelled = false
    eventService
      .listUpcomingEvents()
      .then((data) => {
        if (!cancelled) setEvents(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(getErrorMessage(err, 'Could not load events.'))
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  function openPanel(next: Panel, target: EventItem | null = null) {
    setActionError('')
    setSeatsError('')
    setAdditionalSeats('')
    setSelected(target)
    setPanel(next)
  }

  function closePanel() {
    setPanel('none')
    setSelected(null)
  }

  function upsertEvent(updated: EventItem) {
    setEvents((current) =>
      current === null
        ? [updated]
        : current.some((e) => e.id === updated.id)
          ? current.map((e) => (e.id === updated.id ? updated : e))
          : [...current, updated].sort(
              (a, b) =>
                new Date(a.date_time).getTime() -
                new Date(b.date_time).getTime(),
            ),
    )
  }

  async function handleCreate(payload: EventCreatePayload | EventUpdatePayload) {
    setSubmitting(true)
    try {
      const created = await eventService.createEvent(
        payload as EventCreatePayload,
      )
      upsertEvent(created)
      closePanel()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEdit(payload: EventCreatePayload | EventUpdatePayload) {
    if (!selected) return
    setSubmitting(true)
    try {
      const updated = await eventService.updateEvent(
        selected.id,
        payload as EventUpdatePayload,
      )
      upsertEvent(updated)
      closePanel()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDeleteConfirm() {
    if (!selected || submitting) return
    setSubmitting(true)
    setActionError('')
    try {
      await eventService.deleteEvent(selected.id)
      setEvents((current) =>
        current === null
          ? current
          : current.filter((e) => e.id !== selected.id),
      )
      closePanel()
    } catch (err) {
      setActionError(
        getErrorMessage(err, 'Could not delete this event. Please try again.'),
      )
      closePanel()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddSeats() {
    if (!selected || submitting) return
    const count = Number(additionalSeats)
    if (!Number.isInteger(count) || count < 1) {
      setSeatsError('Additional seats must be at least 1.')
      return
    }
    setSubmitting(true)
    setSeatsError('')
    setActionError('')
    try {
      const updated = await eventService.addSeats(selected.id, count)
      upsertEvent(updated)
      closePanel()
    } catch (err) {
      setActionError(
        getErrorMessage(err, 'Could not add seats. Please try again.'),
      )
      closePanel()
    } finally {
      setSubmitting(false)
    }
  }

  const list = events ?? []
  const totalSeats = list.reduce((sum, e) => sum + e.available_seats, 0)
  const soldOutCount = list.filter((e) => e.available_seats <= 0).length

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-ink">Admin Dashboard</h1>
          <p className="mt-1 text-slate-soft">
            Manage events, seats and availability.
          </p>
        </div>
        <Button size="lg" onClick={() => openPanel('create')}>
          Create Event
        </Button>
      </div>

      {actionError ? (
        <p
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600"
        >
          {actionError}
        </p>
      ) : null}

      {loadError ? (
        <div className="mt-8">
          <ErrorState message={loadError} />
        </div>
      ) : events === null ? (
        <Spinner label="Loading events…" />
      ) : (
        <>
          <section className="mt-8 grid gap-4 sm:grid-cols-3">
            <StatCard label="Total Active Events" value={list.length} />
            <StatCard label="Available Seats" value={totalSeats} />
            <StatCard label="Sold Out Events" value={soldOutCount} />
          </section>

          {panel === 'create' ? (
            <div className="mt-8">
              <EventForm
                submitting={submitting}
                onSubmit={handleCreate}
                onCancel={closePanel}
              />
            </div>
          ) : null}

          {panel === 'edit' && selected ? (
            <div className="mt-8">
              <EventForm
                event={selected}
                submitting={submitting}
                onSubmit={handleEdit}
                onCancel={closePanel}
              />
            </div>
          ) : null}

          <section className="mt-10">
            <h2 className="text-xl font-extrabold text-ink">Events</h2>
            {list.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No events yet"
                  message="Create your first event to get started."
                />
              </div>
            ) : (
              <div className="mt-4 grid gap-5 md:grid-cols-2">
                {list.map((event) => (
                  <article
                    key={event.id}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold text-ink">
                          {event.name}
                        </h3>
                        <p className="mt-0.5 text-sm text-slate-soft">
                          {event.event_code} · {event.category}
                        </p>
                        <p className="text-sm text-slate-soft">
                          {event.venue} · {formatDateTime(event.date_time)}
                        </p>
                      </div>
                      {event.available_seats <= 0 ? (
                        <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-600 ring-1 ring-red-200">
                          Sold out
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                          On sale
                        </span>
                      )}
                    </div>

                    <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm">
                      <div>
                        <dt className="text-xs uppercase tracking-wide text-slate-soft">
                          Ticket Price
                        </dt>
                        <dd className="mt-0.5 font-semibold text-ink">
                          {formatPrice(event.ticket_price)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wide text-slate-soft">
                          Available Seats
                        </dt>
                        <dd className="mt-0.5 font-semibold text-ink">
                          {event.available_seats}
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-5 flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openPanel('edit', event)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openPanel('add-seats', event)}
                      >
                        Add Seats
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => openPanel('delete', event)}
                      >
                        Delete
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}


      {panel === 'add-seats' && selected ? (
        <ConfirmModal
          title="Add Seats"
          confirmLabel="Add Seats"
          loading={submitting}
          onCancel={closePanel}
          onConfirm={handleAddSeats}
        >
          <p>{`How many seats should be added to "${selected.name}"?`}</p>
          <div className="mt-4">
            <Input
              label="Additional Seats"
              type="number"
              min="1"
              step="1"
              placeholder="e.g. 50"
              value={additionalSeats}
              error={seatsError}
              onChange={(e) => setAdditionalSeats(e.target.value)}
            />
          </div>
        </ConfirmModal>
      ) : null}

      {panel === 'delete' && selected ? (
        <ConfirmModal
          title="Delete Event"
          confirmLabel="Yes, Delete"
          confirmVariant="danger"
          loading={submitting}
          onCancel={closePanel}
          onConfirm={handleDeleteConfirm}
        >
          <p>
            {`Delete "${selected.name}"? This removes it from sale. Existing bookings are kept.`}
          </p>
        </ConfirmModal>
      ) : null}
    </main>
  )
}

