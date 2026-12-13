import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import App from '../App'
import {
  TOKEN_STORAGE_KEY,
  UNAUTHORIZED_EVENT,
} from '../services/apiClient'
import * as authService from '../services/authService'

vi.mock('../services/authService')

const customer = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Test Customer',
  email: 'customer@example.com',
  role: 'CUSTOMER' as const,
}

const admin = {
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Test Admin',
  email: 'admin@example.com',
  role: 'ADMIN' as const,
}

function renderAt(path: string) {
  // App renders its own BrowserRouter, so set the URL directly.
  window.history.pushState({}, '', path)
  return render(<App />)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(authService.getMe).mockRejectedValue(
    new Error('No token'),
  )
})

describe('Login page', () => {
  it('renders email and password fields', async () => {
    renderAt('/login')
    expect(await screen.findByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /log in/i }),
    ).toBeInTheDocument()
  })

  it('shows validation errors for empty fields', async () => {
    const user = userEvent.setup()
    renderAt('/login')
    await user.click(
      await screen.findByRole('button', { name: /log in/i }),
    )
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument()
    expect(authService.login).not.toHaveBeenCalled()
  })

  it('logs in successfully and navigates home', async () => {
    const user = userEvent.setup()
    vi.mocked(authService.login).mockResolvedValue({
      access_token: 'test-token',
      token_type: 'bearer',
    })
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/login')
    await user.type(await screen.findByLabelText(/email/i), 'customer@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(
      await screen.findByRole('heading', { name: /discover events/i }),
    ).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('test-token')
    expect(authService.login).toHaveBeenCalledWith({
      email: 'customer@example.com',
      password: 'StrongPassword123!',
    })
  })

  it('shows the backend error for invalid credentials', async () => {
    const user = userEvent.setup()
    vi.mocked(authService.login).mockRejectedValue({
      response: { status: 401, data: { detail: 'Invalid email or password' } },
      isAxiosError: true,
    })

    renderAt('/login')
    await user.type(await screen.findByLabelText(/email/i), 'customer@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPassword1!')
    await user.click(screen.getByRole('button', { name: /log in/i }))

    expect(
      await screen.findByText(/invalid email or password/i),
    ).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })
})


describe('Registration page', () => {
  it('renders name, email and password fields', async () => {
    renderAt('/register')
    expect(await screen.findByLabelText(/full name/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument()
  })

  it('validates short password before calling the API', async () => {
    const user = userEvent.setup()
    renderAt('/register')
    await user.type(await screen.findByLabelText(/full name/i), 'Test Customer')
    await user.type(screen.getByLabelText(/email/i), 'customer@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'short')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(
      await screen.findByText(/at least 8 characters/i),
    ).toBeInTheDocument()
    expect(authService.register).not.toHaveBeenCalled()
  })

  it('registers without a role field and directs user to login', async () => {
    const user = userEvent.setup()
    vi.mocked(authService.register).mockResolvedValue(customer)

    renderAt('/register')
    await user.type(await screen.findByLabelText(/full name/i), 'Test Customer')
    await user.type(screen.getByLabelText(/email/i), 'customer@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(
      await screen.findByRole('heading', { name: /welcome back/i }),
    ).toBeInTheDocument()
    const payload = vi.mocked(authService.register).mock.calls[0][0]
    expect(payload).toEqual({
      name: 'Test Customer',
      email: 'customer@example.com',
      password: 'StrongPassword123!',
    })
    expect(payload).not.toHaveProperty('role')
  })

  it('shows duplicate-email error from the backend', async () => {
    const user = userEvent.setup()
    vi.mocked(authService.register).mockRejectedValue({
      response: {
        status: 409,
        data: { detail: 'Email is already registered' },
      },
      isAxiosError: true,
    })

    renderAt('/register')
    await user.type(await screen.findByLabelText(/full name/i), 'Test Customer')
    await user.type(screen.getByLabelText(/email/i), 'customer@example.com')
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPassword123!')
    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(
      await screen.findByText(/email is already registered/i),
    ).toBeInTheDocument()
  })
})

describe('Auth restoration and route protection', () => {
  it('restores the user from an existing token', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'saved-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/')

    expect(
      await screen.findByText(/hi, test customer/i),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /my bookings/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /logout/i })).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /admin dashboard/i }),
    ).not.toBeInTheDocument()
  })

  it('clears token and stays logged out when restoration fails', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'expired-token')
    vi.mocked(authService.getMe).mockRejectedValue({
      response: { status: 401, data: { detail: 'Could not validate credentials' } },
      isAxiosError: true,
    })

    renderAt('/')

    expect(
      await screen.findByRole('link', { name: /^login$/i }),
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    })
  })

  it('redirects unauthenticated users from /my-bookings to login', async () => {
    renderAt('/my-bookings')
    expect(
      await screen.findByRole('heading', { name: /welcome back/i }),
    ).toBeInTheDocument()
  })

  it('redirects customers away from /admin', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'customer-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /discover events/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: /admin dashboard/i }),
    ).not.toBeInTheDocument()
  })

  it('allows admins through to /admin and shows the admin nav link', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'admin-token')
    vi.mocked(authService.getMe).mockResolvedValue(admin)

    renderAt('/admin')

    expect(
      await screen.findByRole('heading', { name: /admin dashboard/i }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /admin dashboard/i }),
    ).toBeInTheDocument()
  })

  it('logout clears the token and returns to logged-out navigation', async () => {
    const user = userEvent.setup()
    localStorage.setItem(TOKEN_STORAGE_KEY, 'saved-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/')
    await user.click(
      await screen.findByRole('button', { name: /logout/i }),
    )

    expect(
      await screen.findByRole('link', { name: /^login$/i }),
    ).toBeInTheDocument()
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })
})


describe('Session expiry synchronization', () => {
  it('loses authentication when an unauthorized event is received', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'session-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/my-bookings')
    expect(
      await screen.findByRole('heading', { name: /my bookings/i }),
    ).toBeInTheDocument()

    // Simulate the apiClient 401 interceptor firing after login.
    await act(async () => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    })

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
    expect(
      await screen.findByRole('link', { name: /^login$/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /logout/i }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/hi, test customer/i)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: /my bookings/i }),
    ).not.toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: /welcome back/i }),
    ).toBeInTheDocument()
  })

  it('stays logged in after a successful authenticated request', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'session-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/my-bookings')
    expect(
      await screen.findByRole('heading', { name: /my bookings/i }),
    ).toBeInTheDocument()

    // Successful requests must not emit the unauthorized event.
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('session-token')
    expect(screen.getByText(/hi, test customer/i)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: /my bookings/i }),
    ).toBeInTheDocument()
  })

  it('does not log out on non-401 errors', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'session-token')
    vi.mocked(authService.getMe).mockResolvedValue(customer)

    renderAt('/')
    expect(
      await screen.findByText(/hi, test customer/i),
    ).toBeInTheDocument()

    await act(async () => {
      window.dispatchEvent(new Event('eventora:server-error'))
    })

    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBe('session-token')
    expect(screen.getByText(/hi, test customer/i)).toBeInTheDocument()
  })
})


