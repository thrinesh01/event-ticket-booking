import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import { TOKEN_STORAGE_KEY } from '../services/apiClient'
import * as authService from '../services/authService'
import * as eventService from '../services/eventService'

vi.mock('../services/authService')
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

const techSummit = {
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  event_code: 'TECH001',
  name: 'Future Tech Summit',
  venue: 'Innovation Hub',
  category: 'Technology',
  date_time: '2027-02-20T09:00:00Z',
  ticket_price: '1499.00',
  available_seats: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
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
  vi.mocked(eventService.listUpcomingEvents).mockResolvedValue([
    concert,
    techSummit,
  ])
  vi.mocked(eventService.searchEvents).mockResolvedValue([
    concert,
    techSummit,
  ])
})


describe('Home page', () => {
  it('shows upcoming events for a logged-in user', async () => {
    logIn()
    renderAt('/')
    expect(
      await screen.findByRole('heading', { name: /discover events/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /upcoming events/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /summer music fest/i }),
    ).toBeInTheDocument()
    expect(eventService.listUpcomingEvents).toHaveBeenCalled()
  })

  it('redirects unauthenticated users to login', async () => {
    renderAt('/')
    expect(
      await screen.findByRole('heading', { name: /welcome back/i }),
    ).toBeInTheDocument()
    expect(eventService.listUpcomingEvents).not.toHaveBeenCalled()
  })

  it('shows an empty state when no events exist', async () => {
    logIn()
    vi.mocked(eventService.listUpcomingEvents).mockResolvedValue([])
    renderAt('/')
    expect(
      await screen.findByText(/no upcoming events/i),
    ).toBeInTheDocument()
  })

  it('shows an error state when loading fails', async () => {
    logIn()
    vi.mocked(eventService.listUpcomingEvents).mockRejectedValue(
      new Error('Network down'),
    )
    renderAt('/')
    expect(
      await screen.findByText(/something went wrong/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /try again/i }),
    ).toBeInTheDocument()
  })
})

describe('Explore Events page', () => {
  it('renders the search controls', async () => {
    logIn()
    renderAt('/events')
    expect(await screen.findByLabelText(/search/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/category/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/min price/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/max price/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/sort by/i)).toBeInTheDocument()
  })

  it('searches by name without sending empty params', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt('/events')
    const box = await screen.findByLabelText(/search/i)
    await user.type(box, 'fest')
    await user.click(
      screen.getByRole('button', { name: /^search$/i }),
    )
    await waitFor(() => {
      expect(eventService.searchEvents).toHaveBeenCalledWith({
        name: 'fest',
      })
    })
  })

  it('filters by category', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt('/events')
    await user.type(await screen.findByLabelText(/category/i), 'Music')
    await user.click(
      screen.getByRole('button', { name: /^search$/i }),
    )
    await waitFor(() => {
      expect(eventService.searchEvents).toHaveBeenCalledWith({
        category: 'Music',
      })
    })
  })

  it('filters by price range', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt('/events')
    await user.type(await screen.findByLabelText(/min price/i), '100')
    await user.type(screen.getByLabelText(/max price/i), '1000')
    await user.click(
      screen.getByRole('button', { name: /^search$/i }),
    )
    await waitFor(() => {
      expect(eventService.searchEvents).toHaveBeenCalledWith({
        min_price: 100,
        max_price: 1000,
      })
    })
  })

  it('sorts by ticket price descending', async () => {
    const user = userEvent.setup()
    logIn()
    renderAt('/events')
    await user.selectOptions(
      await screen.findByLabelText(/sort by/i),
      'ticket_price:desc',
    )
    await waitFor(() => {
      expect(eventService.searchEvents).toHaveBeenCalledWith({
        sort_by: 'ticket_price',
        sort_order: 'desc',
      })
    })
  })

  it('shows an empty state when search returns nothing', async () => {
    logIn()
    vi.mocked(eventService.searchEvents).mockResolvedValue([])
    renderAt('/events')
    expect(
      await screen.findByText(/no events found/i),
    ).toBeInTheDocument()
  })
})

describe('Event details page', () => {
  it('shows event details', async () => {
    logIn()
    vi.mocked(eventService.getEvent).mockResolvedValue(concert)
    renderAt(`/events/${concert.id}`)
    expect(
      await screen.findByRole('heading', { name: /summer music fest/i }),
    ).toBeInTheDocument()
    expect(screen.getByText(/city arena/i)).toBeInTheDocument()
    // "120" appears in both the stat card and the booking panel.
    expect(screen.getAllByText(/120/i).length).toBeGreaterThan(0)
    expect(eventService.getEvent).toHaveBeenCalledWith(concert.id)
  })

  it('shows a not-found state for missing events', async () => {
    logIn()
    vi.mocked(eventService.getEvent).mockRejectedValue({
      response: { status: 404, data: { detail: 'Event not found' } },
      isAxiosError: true,
    })
    renderAt(`/events/${concert.id}`)
    expect(
      await screen.findByText(/event not found/i),
    ).toBeInTheDocument()
  })
})

