import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import App from '../App'

describe('App', () => {
  it('displays the Event Ticket Booking heading', () => {
    render(<App />)

    expect(
      screen.getByRole('heading', { name: /event ticket booking/i })
    ).toBeInTheDocument()
  })
})