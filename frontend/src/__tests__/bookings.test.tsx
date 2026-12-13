import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import { TOKEN_STORAGE_KEY } from '../services/apiClient'
import * as authService from '../services/authService'
import * as bookingService from '../services/bookingService'
import * as eventService from '../services/eventService'

vi.mock('../services/authService')
vi.mock('../services/bookingService')
vi.mock('../services/eventService')

const customer = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Test Customer',
  email: 'customer@example.com',
  role: 'CUSTOMER' as const,
}

const concert = {
  id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  event_code: 'CONC001',
  name: 'Summer Music Fest',
  venue: 'City Arena',
  category: 'Music',
  date_time: '2027-01-15T18:00:00Z',
  ticket_price: '499.00',
  available_seats: 120,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const booking = {
  id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
  user_id: customer.id,
  event_id: concert.id,
  tickets: 2,
  unit_price: '499.00',
  total_price: '998.00',
  status: 'CONFIRMED' as const,
  booked_at: '2026-06-01T10:00:00Z',
  cancelled_at: null,
  event: {
    id: concert.id,
    event_code: concert.event_code,
    name: concert.name,
    venue: concert.venue,
    category: concert.category,
    date_time: concert.date_time,
    ticket_price: '499.00',
  },
}

function renderAt(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

function logIn() {
  localStorage.setItem(TOKEN_STORAGE_KEY, 'session-token')
  vi.mocked(authService.getMe).mockResolvedValue(customer)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(authService.getMe).mockRejectedValue(new Error('No token'))
  vi.mocked(eventService.getEvent).mockResolvedValue(concert)
  vi.mocked(bookingService.getMyBookings).mockResolvedValue([booking])
})


describe('Event booking', () => {
  it('books tickets and shows a success state', async () => {
    const user = userEvent.setup()
    logIn()
    vi.mocked(bookingService.bookTickets).mockResolvedValue(booking)

    renderAt(`/events/${concert.id}`)
    await user.click(
      await screen.findByRole('button', { name: /increase tickets/i }),
    )
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(
      await screen.findByText(/booking successful/i),
    ).toBeInTheDocument()
    expect(bookingService.bookTickets).toHaveBeenCalledWith(concert.id, 2)
    // Availability is refreshed after booking.
    expect(eventService.getEvent).toHaveBeenCalledTimes(2)
  })

  it('rejects quantities above available seats', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt(`/events/${concert.id}`)
    const input = await screen.findByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.type(input, '121')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))

    expect(
      await screen.findByText(/only 120 seats available/i),
    ).toBeInTheDocument()
    expect(bookingService.bookTickets).not.toHaveBeenCalled()
  })

  it('rejects zero or negative quantities', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt(`/events/${concert.id}`)
    const input = await screen.findByLabelText(/number of tickets/i)
    await user.clear(input)
    await user.type(input, '0')
    await user.click(screen.getByRole('button', { name: /^book tickets$/i }))

    expect(
      await screen.findByText(/at least 1 ticket/i),
    ).toBeInTheDocument()
    expect(bookingService.bookTickets).not.toHaveBeenCalled()
  })

  it('shows sold-out feedback and disables booking', async () => {
    logIn()
    vi.mocked(eventService.getEvent).mockResolvedValue({
      ...concert,
      available_seats: 0,
    })
    renderAt(`/events/${concert.id}`)

    // Hero badge plus the booking-panel message both render.
    expect(
      (await screen.findAllByText(/sold out/i)).length,
    ).toBeGreaterThan(0)
    expect(
      screen.getByRole('button', { name: /^book tickets$/i }),
    ).toBeDisabled()
  })

  it('surfaces backend booking errors', async () => {
    const user = userEvent.setup()
    logIn()
    vi.mocked(bookingService.bookTickets).mockRejectedValue({
      response: {
        status: 422,
        data: { detail: 'Not enough available seats' },
      },
      isAxiosError: true,
    })

    renderAt(`/events/${concert.id}`)
    await user.click(
      await screen.findByRole('button', { name: /^book tickets$/i }),
    )
    await user.click(screen.getByRole('button', { name: /confirm booking/i }))

    expect(
      await screen.findByText(/not enough available seats/i),
    ).toBeInTheDocument()
  })

  it('prevents duplicate submissions while pending', async () => {
    const user = userEvent.setup()
    logIn()
    let resolveBooking!: (value: typeof booking) => void
    vi.mocked(bookingService.bookTickets).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBooking = resolve
        }),
    )

    renderAt(`/events/${concert.id}`)
    await user.click(
      await screen.findByRole('button', { name: /^book tickets$/i }),
    )
    const confirm = screen.getByRole('button', { name: /confirm booking/i })
    await user.click(confirm)
    await user.click(confirm)

    expect(bookingService.bookTickets).toHaveBeenCalledTimes(1)
    resolveBooking(booking)
    expect(
      await screen.findByText(/booking successful/i),
    ).toBeInTheDocument()
  })

  it('does not allow booking a past event', async () => {
    logIn()
    vi.mocked(eventService.getEvent).mockResolvedValue({
      ...concert,
      date_time: '2020-01-01T00:00:00Z',
    })
    renderAt(`/events/${concert.id}`)

    expect(
      await screen.findByText(/event has ended/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /^book tickets$/i }),
    ).toBeDisabled()
  })
})



describe('My Bookings', () => {
  it('renders confirmed bookings with historical prices', async () => {
    logIn()
    renderAt('/my-bookings')

    expect(
      await screen.findByRole('heading', { name: /confirmed bookings/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /summer music fest/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/499\.00/)).toBeInTheDocument()
    expect(screen.getByText(/998\.00/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /cancel booking/i }),
    ).toBeInTheDocument()
    expect(bookingService.getMyBookings).toHaveBeenCalled()
  })

  it('cancels a booking after confirmation', async () => {
    const user = userEvent.setup()
    logIn()
    vi.mocked(bookingService.cancelBooking).mockResolvedValue({
      ...booking,
      status: 'CANCELLED' as const,
      cancelled_at: '2026-06-02T10:00:00Z',
    })

    renderAt('/my-bookings')
    await user.click(
      await screen.findByRole('button', { name: /cancel booking/i }),
    )
    await user.click(
      screen.getByRole('button', { name: /yes, cancel booking/i }),
    )

    expect(
      await screen.findByRole('heading', { name: /cancelled bookings/i }),
    ).toBeInTheDocument()
    expect(bookingService.cancelBooking).toHaveBeenCalledWith(booking.id)
    expect(
      screen.getByRole('heading', { name: /summer music fest/i }),
    ).toBeInTheDocument()
  })

  it('shows cancellation errors from the backend', async () => {
    const user = userEvent.setup()
    logIn()
    vi.mocked(bookingService.cancelBooking).mockRejectedValue({
      response: {
        status: 422,
        data: {
          detail: 'Cannot cancel a booking for an event that has started',
        },
      },
      isAxiosError: true,
    })

    renderAt('/my-bookings')
    await user.click(
      await screen.findByRole('button', { name: /cancel booking/i }),
    )
    await user.click(
      screen.getByRole('button', { name: /yes, cancel booking/i }),
    )

    expect(
      await screen.findByText(/event that has started/i),
    ).toBeInTheDocument()
  })

  it('does not offer cancellation for already-cancelled bookings', async () => {
    logIn()
    vi.mocked(bookingService.getMyBookings).mockResolvedValue([
      { ...booking, status: 'CANCELLED' as const },
    ])

    renderAt('/my-bookings')
    expect(
      await screen.findByRole('heading', { name: /cancelled bookings/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /cancel booking/i }),
    ).not.toBeInTheDocument()
  })

  it('redirects unauthenticated users to login', async () => {
    renderAt('/my-bookings')
    expect(
      await screen.findByRole('heading', { name: /welcome back/i }),
    ).toBeInTheDocument()
    expect(bookingService.getMyBookings).not.toHaveBeenCalled()
  })

  it('shows an empty state when there are no bookings', async () => {
    logIn()
    vi.mocked(bookingService.getMyBookings).mockResolvedValue([])
    renderAt('/my-bookings')
    expect(
      await screen.findByText(/no bookings yet/i),
    ).toBeInTheDocument()
  })
})

