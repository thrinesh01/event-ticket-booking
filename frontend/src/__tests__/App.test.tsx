import { render, screen } from '@testing-library/react'
import { beforeEach, describe, it, expect, vi } from 'vitest'
import App from '../App'
import { TOKEN_STORAGE_KEY } from '../services/apiClient'
import * as authService from '../services/authService'
import * as eventService from '../services/eventService'

vi.mock('../services/authService')
vi.mock('../services/eventService')

describe('App', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    // Home is now a protected route: restore a logged-in session and
    // stub the upcoming-events call so the shell renders synchronously.
    localStorage.setItem(TOKEN_STORAGE_KEY, 'session-token')
    vi.mocked(authService.getMe).mockResolvedValue({
      id: '11111111-1111-1111-1111-111111111111',
      name: 'Test Customer',
      email: 'customer@example.com',
      role: 'CUSTOMER' as const,
    })
    vi.mocked(eventService.listUpcomingEvents).mockResolvedValue([])
  })

  it('renders the Eventora shell with navigation', async () => {
    render(<App />)

    expect(
      await screen.findByRole('heading', { name: /discover events/i })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /eventora/i })).toBeInTheDocument()
    // Desktop and mobile menus both render an Explore Events link.
    expect(
      screen.getAllByRole('link', { name: /explore events/i }).length
    ).toBeGreaterThan(0)
  })
})