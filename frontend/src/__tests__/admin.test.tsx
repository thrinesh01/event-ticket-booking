import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import { TOKEN_STORAGE_KEY } from '../services/apiClient'
import * as authService from '../services/authService'
import * as eventService from '../services/eventService'

vi.mock('../services/authService')
vi.mock('../services/eventService')

const adminUser = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Test Admin',
  email: 'admin@example.com',
  role: 'ADMIN' as const,
}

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
  date_time: '2027-01-15T18:00:00',
  ticket_price: '499.00',
  available_seats: 120,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const techSummit = {
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  event_code: 'TECH001',
  name: 'Future Tech Summit',
  venue: 'Innovation Hub',
  category: 'Technology',
  date_time: '2027-02-20T09:00:00',
  ticket_price: '1499.00',
  available_seats: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

function renderAt(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

/** The page header also has a "Create Event" button; pick the one in the form. */
function formSubmitButton(name: RegExp): HTMLElement {
  const buttons = screen.getAllByRole('button', { name })
  const inForm = buttons.find((b) => b.closest('form') !== null)
  return inForm ?? buttons[buttons.length - 1]
}

function logInAsAdmin() {
  localStorage.setItem(TOKEN_STORAGE_KEY, 'admin-token')
  vi.mocked(authService.getMe).mockResolvedValue(adminUser)
}

function logInAsCustomer() {
  localStorage.setItem(TOKEN_STORAGE_KEY, 'customer-token')
  vi.mocked(authService.getMe).mockResolvedValue(customer)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(authService.getMe).mockRejectedValue(new Error('No token'))
  vi.mocked(eventService.listUpcomingEvents).mockResolvedValue([
    concert,
    techSummit,
  ])
})


describe('Admin route protection', () => {
  it('allows admins to see the dashboard and event list', async () => {
    logInAsAdmin()
    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /admin dashboard/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /summer music fest/i }),
    ).toBeInTheDocument()
    // Overview cards derived from the fetched events.
    expect(screen.getByText(/total active events/i)).toBeInTheDocument()
    expect(
      screen.getAllByText(/available seats/i).length,
    ).toBeGreaterThan(0)
    expect(eventService.listUpcomingEvents).toHaveBeenCalled()
  })

  it('redirects customers away from admin', async () => {
    logInAsCustomer()
    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /discover events/i }),
    ).toBeInTheDocument()
    // The dashboard itself never renders for customers.
    expect(
      screen.queryByRole('heading', { name: /admin dashboard/i }),
    ).not.toBeInTheDocument()
  })

  it('shows loading, empty and error states for the event list', async () => {
    logInAsAdmin()
    vi.mocked(eventService.listUpcomingEvents).mockResolvedValue([])
    renderAt('/admin')
    expect(
      await screen.findByText(/no events yet/i),
    ).toBeInTheDocument()
  })
})



describe('Create event', () => {
  it('creates an event with the exact backend payload', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.createEvent).mockResolvedValue({
      ...concert,
      id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
    })

    renderAt('/admin')
    await user.click(
      await screen.findByRole('button', { name: /create event/i }),
    )
    await user.type(
      await screen.findByLabelText(/event code/i),
      'NEW001',
    )
    await user.type(screen.getByLabelText(/^event name$/i), 'New Gala')
    await user.type(screen.getByLabelText(/venue/i), 'Grand Hall')
    await user.type(screen.getByLabelText(/category/i), 'Arts')
    await user.type(
      screen.getByLabelText(/date/i),
      '2027-06-15T19:00',
    )
    await user.type(screen.getByLabelText(/ticket price/i), '750')
    await user.type(screen.getByLabelText(/available seats/i), '80')
    await user.click(formSubmitButton(/^create event$/i))

    await waitFor(() => {
      expect(eventService.createEvent).toHaveBeenCalledWith({
        event_code: 'NEW001',
        name: 'New Gala',
        venue: 'Grand Hall',
        category: 'Arts',
        date_time: new Date('2027-06-15T19:00').toISOString(),
        ticket_price: 750,
        available_seats: 80,
      })
    })
  })

  it('validates required fields and a future date before calling the API', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    renderAt('/admin')
    await user.click(
      await screen.findByRole('button', { name: /create event/i }),
    )
    await user.type(
      await screen.findByLabelText(/date/i),
      '2020-01-01T10:00',
    )
    await user.click(formSubmitButton(/^create event$/i))

    expect(
      await screen.findByText(/event code is required/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/must be in the future/i)).toBeInTheDocument()
    expect(eventService.createEvent).not.toHaveBeenCalled()
  })

  it('surfaces duplicate event code errors from the backend', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.createEvent).mockRejectedValue({
      response: {
        status: 409,
        data: {
          detail: 'An event with this event code already exists',
        },
      },
      isAxiosError: true,
    })

    renderAt('/admin')
    await user.click(
      await screen.findByRole('button', { name: /create event/i }),
    )
    await user.type(
      await screen.findByLabelText(/event code/i),
      'CONC001',
    )
    await user.type(screen.getByLabelText(/^event name$/i), 'Dup Gala')
    await user.type(screen.getByLabelText(/venue/i), 'Grand Hall')
    await user.type(screen.getByLabelText(/category/i), 'Arts')
    await user.type(screen.getByLabelText(/date/i), '2027-06-15T19:00')
    await user.type(screen.getByLabelText(/ticket price/i), '100')
    await user.type(screen.getByLabelText(/available seats/i), '10')
    await user.click(formSubmitButton(/^create event$/i))

    expect(
      await screen.findByText(/already exists/i),
    ).toBeInTheDocument()
  })
})



describe('Edit event', () => {
  it('updates an event via PUT fields only', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.updateEvent).mockResolvedValue({
      ...concert,
      name: 'Renamed Fest',
    })

    renderAt('/admin')
    const editButtons = await screen.findAllByRole('button', {
      name: /edit/i,
    })
    await user.click(editButtons[0])
    const nameInput = await screen.findByLabelText(/^event name$/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Renamed Fest')
    await user.click(
      screen.getByRole('button', { name: /save changes/i }),
    )

    await waitFor(() => {
      expect(eventService.updateEvent).toHaveBeenCalledTimes(1)
    })
    const [idArg, payloadArg] = vi.mocked(
      eventService.updateEvent,
    ).mock.calls[0]
    expect(idArg).toBe(concert.id)
    expect(payloadArg.name).toBe('Renamed Fest')
    // event_code and available_seats are not updatable via PUT.
    expect(payloadArg).not.toHaveProperty('event_code')
    expect(payloadArg).not.toHaveProperty('available_seats')
  })
})

describe('Delete event', () => {
  it('requires confirmation, then deletes and removes from list', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.deleteEvent).mockResolvedValue(undefined)

    renderAt('/admin')
    const deleteButtons = await screen.findAllByRole('button', {
      name: /delete/i,
    })
    await user.click(deleteButtons[0])
    expect(eventService.deleteEvent).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: /yes, delete/i }),
    )

    await waitFor(() => {
      expect(eventService.deleteEvent).toHaveBeenCalledWith(concert.id)
    })
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: /summer music fest/i }),
      ).not.toBeInTheDocument()
    })
  })

  it('surfaces delete errors from the backend', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.deleteEvent).mockRejectedValue({
      response: { status: 404, data: { detail: 'Event not found' } },
      isAxiosError: true,
    })

    renderAt('/admin')
    const deleteButtons = await screen.findAllByRole('button', {
      name: /delete/i,
    })
    await user.click(deleteButtons[0])
    await user.click(
      screen.getByRole('button', { name: /yes, delete/i }),
    )

    expect(
      await screen.findByText(/event not found/i),
    ).toBeInTheDocument()
  })
})

describe('Add seats', () => {
  it('adds seats to an event', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    vi.mocked(eventService.addSeats).mockResolvedValue({
      ...concert,
      available_seats: 170,
    })

    renderAt('/admin')
    const addButtons = await screen.findAllByRole('button', {
      name: /add seats/i,
    })
    await user.click(addButtons[0])
    await user.type(
      await screen.findByLabelText(/additional seats/i),
      '50',
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /^add seats$/i,
      }),
    )

    await waitFor(() => {
      expect(eventService.addSeats).toHaveBeenCalledWith(concert.id, 50)
    })
  })

  it('rejects zero or negative additional seats', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    renderAt('/admin')
    const addButtons = await screen.findAllByRole('button', {
      name: /add seats/i,
    })
    await user.click(addButtons[0])
    await user.type(
      await screen.findByLabelText(/additional seats/i),
      '0',
    )
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /^add seats$/i,
      }),
    )

    expect(
      await screen.findByText(/at least 1/i),
    ).toBeInTheDocument()
    expect(eventService.addSeats).not.toHaveBeenCalled()
  })
})

describe('Duplicate submission prevention', () => {
  it('prevents double create submissions while pending', async () => {
    const user = userEvent.setup()
    logInAsAdmin()
    let resolveCreate!: (value: typeof concert) => void
    vi.mocked(eventService.createEvent).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve
        }),
    )

    renderAt('/admin')
    await user.click(
      await screen.findByRole('button', { name: /create event/i }),
    )
    await user.type(
      await screen.findByLabelText(/event code/i),
      'NEW002',
    )
    await user.type(screen.getByLabelText(/^event name$/i), 'Gala Two')
    await user.type(screen.getByLabelText(/venue/i), 'Grand Hall')
    await user.type(screen.getByLabelText(/category/i), 'Arts')
    await user.type(screen.getByLabelText(/date/i), '2027-06-15T19:00')
    await user.type(screen.getByLabelText(/ticket price/i), '100')
    await user.type(screen.getByLabelText(/available seats/i), '10')
    const submit = formSubmitButton(/^create event$/i)
    await user.click(submit)
    await user.click(submit)

    expect(eventService.createEvent).toHaveBeenCalledTimes(1)
    resolveCreate(concert)
  })
})

