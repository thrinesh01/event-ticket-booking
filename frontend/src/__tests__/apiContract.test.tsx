/**
 * API-client contract tests (integration level).
 *
 * Unlike the page tests in this folder — which mock the service layer —
 * these tests exercise the REAL apiClient (axios instance, request/response
 * interceptors, URL building, JSON body shaping) with only the HTTP
 * transport faked at the axios adapter level. No service is mocked, so a
 * wrong URL, a missing Authorization header, a wrongly-shaped body, or a
 * broken 401 handler fails here.
 *
 * The fake transport replays the exact response shapes the FastAPI backend
 * produces (verified by backend/tests/test_frontend_contract.py against
 * the real app + PostgreSQL). Browser-level E2E (Playwright/Cypress) is
 * intentionally not used: it would duplicate this layer at much higher
 * resource cost on this machine.
 */
import { act } from '@testing-library/react'
import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import apiClient, {
  TOKEN_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
} from '../services/apiClient'
import * as authService from '../services/authService'
import * as bookingService from '../services/bookingService'
import * as eventService from '../services/eventService'

/** FastAPI error envelope: detail is a string (business errors) or a
 * validation-error array (422 schema errors). */
interface FastApiErrorBody {
  detail: string | Array<{ loc: unknown[]; msg: string; type: string }>
}

interface CapturedRequest {
  url: string
  method: string
  data: unknown
  params: unknown
  headers: Record<string, string>
}

const requests: CapturedRequest[] = []

/**
 * Install a fake axios adapter that records every request and replies
 * with `responder`'s {status, data}. Deliberately mimics axios' real
 * behaviour: non-2xx rejects with an AxiosError carrying response data.
 */
function installFakeTransport(
  responder: (req: CapturedRequest) => { status: number; data: unknown },
) {
  apiClient.defaults.adapter = async (config) => {
    const captured: CapturedRequest = {
      url: String(config.url ?? ''),
      method: (config.method ?? 'get').toUpperCase(),
      data: config.data ? JSON.parse(String(config.data)) : undefined,
      params: config.params,
      headers: Object.fromEntries(
        Object.entries(config.headers ?? {}).map(([k, v]) => [k, String(v)]),
      ),
    }
    requests.push(captured)
    const { status, data } = responder(captured)
    const response = {
      data,
      status,
      statusText: '',
      headers: {},
      config,
    }
    if (status < 200 || status >= 300) {
      throw new axios.AxiosError(
        `Request failed with status code ${status}`,
        'ERR_BAD_REQUEST',
        config,
        { response },
        response,
      )
    }
    return response
  }
}

const customer = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Contract Customer',
  email: 'contract@example.com',
  role: 'CUSTOMER' as const,
}

const backendEvent = {
  id: '22222222-2222-2222-2222-222222222222',
  event_code: 'CONTRACT-1',
  name: 'Contract Concert',
  venue: 'Contract Hall',
  category: 'Music',
  date_time: '2027-06-15T13:00:00Z',
  ticket_price: '19.99', // Decimal serialized by FastAPI as a string
  available_seats: 10,
  created_at: '2026-12-13T10:00:00Z',
  updated_at: '2026-12-13T10:00:00Z',
}

beforeEach(() => {
  requests.length = 0
  localStorage.clear()
  vi.spyOn(window, 'dispatchEvent')
})

afterEach(() => {
  apiClient.defaults.adapter = undefined
  vi.restoreAllMocks()
})

describe('apiClient request shaping (real interceptors, fake transport)', () => {
  it('attaches the stored bearer token and JSON content type', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'contract-token')
    installFakeTransport(() => ({ status: 200, data: customer }))

    const me = await authService.getMe()

    expect(me).toEqual(customer)
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe('/api/v1/auth/me')
    expect(requests[0].method).toBe('GET')
    expect(requests[0].headers.Authorization).toBe('Bearer contract-token')
    expect(requests[0].headers['Content-Type']).toContain('application/json')
  })

  it('omits the Authorization header when no token is stored', async () => {
    installFakeTransport(() => ({ status: 200, data: [] }))

    await eventService.listUpcomingEvents()

    expect(requests[0].url).toBe('/api/v1/events')
    expect(requests[0].headers.Authorization).toBeUndefined()
  })

  it('register sends exactly {name,email,password} — never a role', async () => {
    installFakeTransport(() => ({ status: 201, data: customer }))

    const created = await authService.register({
      name: 'Contract Customer',
      email: 'contract@example.com',
      password: 'StrongPassword123!',
    })

    expect(created).toEqual(customer)
    expect(requests[0].method).toBe('POST')
    expect(requests[0].url).toBe('/api/v1/auth/register')
    expect(requests[0].data).toEqual({
      name: 'Contract Customer',
      email: 'contract@example.com',
      password: 'StrongPassword123!',
    })
    expect(requests[0].data).not.toHaveProperty('role')
  })

  it('login posts credentials and returns the token payload untouched', async () => {
    installFakeTransport(() => ({
      status: 200,
      data: { access_token: 'jwt-123', token_type: 'bearer' },
    }))

    const tokens = await authService.login({
      email: 'contract@example.com',
      password: 'StrongPassword123!',
    })

    expect(tokens).toEqual({ access_token: 'jwt-123', token_type: 'bearer' })
    expect(requests[0].url).toBe('/api/v1/auth/login')
    expect(requests[0].data).toEqual({
      email: 'contract@example.com',
      password: 'StrongPassword123!',
    })
  })

  it('bookTickets sends ONLY {tickets} — no price, no user_id', async () => {
    installFakeTransport(() => ({
      status: 201,
      data: {
        id: '33333333-3333-3333-3333-333333333333',
        user_id: customer.id,
        event_id: backendEvent.id,
        tickets: 2,
        unit_price: '19.99',
        total_price: '39.98',
        status: 'CONFIRMED',
        booked_at: '2026-12-13T10:00:00Z',
        cancelled_at: null,
        event: {
          id: backendEvent.id,
          event_code: 'CONTRACT-1',
          name: 'Contract Concert',
          venue: 'Contract Hall',
          category: 'Music',
          date_time: backendEvent.date_time,
          ticket_price: '19.99',
        },
      },
    }))

    const booking = await bookingService.bookTickets(backendEvent.id, 2)

    expect(booking.total_price).toBe('39.98')
    expect(booking.cancelled_at).toBeNull()
    expect(requests[0].method).toBe('POST')
    expect(requests[0].url).toBe(`/api/v1/events/${backendEvent.id}/book`)
    expect(requests[0].data).toEqual({ tickets: 2 })
  })
})


describe('apiClient request shaping — discovery and admin ops', () => {
  it('searchEvents forwards params under the backend query names', async () => {
    installFakeTransport(() => ({ status: 200, data: [backendEvent] }))

    const events = await eventService.searchEvents({
      name: 'jazz',
      category: 'Music',
      min_price: 10,
      max_price: 50,
      sort_by: 'ticket_price',
      sort_order: 'desc',
    })

    expect(events).toHaveLength(1)
    expect(events[0].ticket_price).toBe('19.99')
    expect(requests[0].url).toBe('/api/v1/events/search')
    expect(requests[0].params).toEqual({
      name: 'jazz',
      category: 'Music',
      min_price: 10,
      max_price: 50,
      sort_by: 'ticket_price',
      sort_order: 'desc',
    })
  })

  it('addSeats sends {additional_seats} to the add-seats endpoint', async () => {
    installFakeTransport(() => ({
      status: 200,
      data: { ...backendEvent, available_seats: 15 },
    }))

    const updated = await eventService.addSeats(backendEvent.id, 5)

    expect(updated.available_seats).toBe(15)
    expect(requests[0].method).toBe('POST')
    expect(requests[0].url).toBe(`/api/v1/events/${backendEvent.id}/add-seats`)
    expect(requests[0].data).toEqual({ additional_seats: 5 })
  })

  it('cancelBooking posts to the booking cancel endpoint', async () => {
    installFakeTransport(() => ({
      status: 200,
      data: { id: 'booking-1', status: 'CANCELLED', cancelled_at: '2026-12-13T11:00:00Z' },
    }))

    await bookingService.cancelBooking('booking-1')

    expect(requests[0].method).toBe('POST')
    expect(requests[0].url).toBe('/api/v1/bookings/booking-1/cancel')
  })

  it('getMyBookings hits /bookings/me and preserves the nested event summary', async () => {
    installFakeTransport(() => ({
      status: 200,
      data: [
        {
          id: 'booking-1',
          user_id: customer.id,
          event_id: backendEvent.id,
          tickets: 2,
          unit_price: '19.99',
          total_price: '39.98',
          status: 'CONFIRMED',
          booked_at: '2026-12-13T10:00:00Z',
          cancelled_at: null,
          event: {
            id: backendEvent.id,
            event_code: 'CONTRACT-1',
            name: 'Contract Concert',
            venue: 'Contract Hall',
            category: 'Music',
            date_time: backendEvent.date_time,
            ticket_price: '19.99',
          },
        },
      ],
    }))

    const bookings = await bookingService.getMyBookings()

    expect(requests[0].url).toBe('/api/v1/bookings/me')
    expect(bookings[0].event?.name).toBe('Contract Concert')
    expect(bookings[0].event?.ticket_price).toBe('19.99')
  })
})

describe('apiClient 401 handling (scenario A.8, F)', () => {
  it('clears the token and dispatches the unauthorized event on 401', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'expired-token')
    installFakeTransport(() => ({
      status: 401,
      data: { detail: 'Could not validate credentials' },
    }))

    await expect(authService.getMe()).rejects.toBeTruthy()

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    const dispatched = vi
      .mocked(window.dispatchEvent)
      .mock.calls.map(([event]) => (event as Event).type)
    expect(dispatched).toContain(UNAUTHORIZED_EVENT)
  })

  it('keeps the token and stays silent on non-401 errors', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'good-token')
    installFakeTransport(() => ({
      status: 403,
      data: { detail: 'Admin access required' },
    }))

    await act(async () => {
      await expect(eventService.createEvent({
        event_code: 'CONTRACT-403',
        name: 'Nope',
        venue: 'Nowhere',
        category: 'Music',
        date_time: '2027-06-15T13:00:00Z',
        ticket_price: 10,
        available_seats: 5,
      })).rejects.toBeTruthy()
    })

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('good-token')
    const dispatched = vi
      .mocked(window.dispatchEvent)
      .mock.calls.map(([event]) => (event as Event).type)
    expect(dispatched).not.toContain(UNAUTHORIZED_EVENT)
  })

  it('rejects with the backend error body intact for 409 details', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'good-token')
    installFakeTransport(() => ({
      status: 409,
      data: { detail: 'An event with this event code already exists' },
    }))

    const error = await eventService
      .createEvent({
        event_code: 'CONTRACT-DUP',
        name: 'Dup',
        venue: 'Hall',
        category: 'Music',
        date_time: '2027-06-15T13:00:00Z',
        ticket_price: 10,
        available_seats: 5,
      })
      .catch((e: unknown) => e)

    // utils/errors.ts consumes error.response.data.detail — it must survive.
    expect(axios.isAxiosError(error)).toBe(true)
    const axiosError = error as InstanceType<typeof axios.AxiosError<FastApiErrorBody>>
    expect(axiosError.response?.status).toBe(409)
    expect(axiosError.response?.data?.detail).toBe(
      'An event with this event code already exists',
    )
  })
})

