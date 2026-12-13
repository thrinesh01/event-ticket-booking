import { useState, type FormEvent } from 'react'

import Button from '../ui/Button'
import Input from '../ui/Input'
import type {
  EventCreatePayload,
  EventItem,
  EventUpdatePayload,
} from '../../types/api'
import { getErrorMessage } from '../../utils/errors'

interface EventFormProps {
  /** When provided, the form edits this event (PUT mode). */
  event?: EventItem
  submitting: boolean
  onSubmit: (payload: EventCreatePayload | EventUpdatePayload) => Promise<void>
  onCancel: () => void
}

interface FieldErrors {
  event_code?: string
  name?: string
  venue?: string
  category?: string
  date_time?: string
  ticket_price?: string
  available_seats?: string
}

function toLocalInputValue(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function EventForm({
  event,
  submitting,
  onSubmit,
  onCancel,
}: EventFormProps) {
  const isEdit = event !== undefined
  const [eventCode, setEventCode] = useState(event?.event_code ?? '')
  const [name, setName] = useState(event?.name ?? '')
  const [venue, setVenue] = useState(event?.venue ?? '')
  const [category, setCategory] = useState(event?.category ?? '')
  const [dateTime, setDateTime] = useState(
    event ? toLocalInputValue(event.date_time) : '',
  )
  const [ticketPrice, setTicketPrice] = useState(
    event?.ticket_price ?? '',
  )
  const [availableSeats, setAvailableSeats] = useState(
    event ? String(event.available_seats) : '',
  )
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState('')

  function validate(): FieldErrors {
    const next: FieldErrors = {}
    if (!isEdit && !eventCode.trim()) {
      next.event_code = 'Event code is required.'
    }
    if (!name.trim()) next.name = 'Event name is required.'
    if (!venue.trim()) next.venue = 'Venue is required.'
    if (!category.trim()) next.category = 'Category is required.'

    if (!dateTime) {
      next.date_time = 'Date and time are required.'
    } else if (new Date(dateTime).getTime() <= Date.now()) {
      next.date_time = 'Event date and time must be in the future.'
    }

    const price = Number(ticketPrice)
    if (ticketPrice === '' || Number.isNaN(price) || price < 0) {
      next.ticket_price = 'Enter a valid price (0 or more).'
    }

    if (!isEdit) {
      const seats = Number(availableSeats)
      if (
        availableSeats === '' ||
        !Number.isInteger(seats) ||
        seats < 0
      ) {
        next.available_seats = 'Enter a whole number of seats (0 or more).'
      }
    }
    return next
  }

  async function handleSubmit(formEvent: FormEvent) {
    formEvent.preventDefault()
    if (submitting) return
    const fieldErrors = validate()
    setErrors(fieldErrors)
    setFormError('')
    if (Object.keys(fieldErrors).length > 0) return

    const isoDate = new Date(dateTime).toISOString()
    try {
      if (isEdit) {
        // PUT accepts only name/venue/category/date_time/ticket_price.
        await onSubmit({
          name: name.trim(),
          venue: venue.trim(),
          category: category.trim(),
          date_time: isoDate,
          ticket_price: Number(ticketPrice),
        })
      } else {
        await onSubmit({
          event_code: eventCode.trim(),
          name: name.trim(),
          venue: venue.trim(),
          category: category.trim(),
          date_time: isoDate,
          ticket_price: Number(ticketPrice),
          available_seats: Number(availableSeats),
        })
      }
    } catch (error) {
      setFormError(
        getErrorMessage(error, 'Could not save this event. Please try again.'),
      )
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <h2 className="text-xl font-extrabold text-ink">
        {isEdit ? 'Edit Event' : 'Create Event'}
      </h2>

      {formError ? (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600"
        >
          {formError}
        </p>
      ) : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {!isEdit ? (
          <Input
            label="Event Code"
            type="text"
            placeholder="e.g. CONC001"
            value={eventCode}
            error={errors.event_code}
            onChange={(e) => setEventCode(e.target.value)}
          />
        ) : null}
        <Input
          label="Event Name"
          type="text"
          placeholder="Event name"
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label="Venue"
          type="text"
          placeholder="Venue"
          value={venue}
          error={errors.venue}
          onChange={(e) => setVenue(e.target.value)}
        />
        <Input
          label="Category"
          type="text"
          placeholder="e.g. Music"
          value={category}
          error={errors.category}
          onChange={(e) => setCategory(e.target.value)}
        />
        <Input
          label="Date & Time"
          type="datetime-local"
          value={dateTime}
          error={errors.date_time}
          onChange={(e) => setDateTime(e.target.value)}
        />
        <Input
          label="Ticket Price"
          type="number"
          min="0"
          step="any"
          placeholder="499.00"
          value={ticketPrice}
          error={errors.ticket_price}
          onChange={(e) => setTicketPrice(e.target.value)}
        />
        {!isEdit ? (
          <Input
            label="Available Seats"
            type="number"
            min="0"
            step="1"
            placeholder="100"
            value={availableSeats}
            error={errors.available_seats}
            onChange={(e) => setAvailableSeats(e.target.value)}
          />
        ) : null}
      </div>

      <div className="mt-6 flex justify-end gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting
            ? 'Saving…'
            : isEdit
              ? 'Save Changes'
              : 'Create Event'}
        </Button>
      </div>
    </form>
  )
}

