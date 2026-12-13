import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import App from '../App'

describe('App', () => {
  it('renders the Eventora shell with navigation', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /discover events/i })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /eventora/i })).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /explore events/i })
    ).toBeInTheDocument()
  })
})