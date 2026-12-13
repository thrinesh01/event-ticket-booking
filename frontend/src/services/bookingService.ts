import apiClient from './apiClient'
import type { Booking } from '../types/api'

/**
 * POST /api/v1/events/{event_id}/book with { tickets } only.
 * The server derives the user from the JWT and snapshots the price;
 * never send a client-calculated price or user_id.
 */
export async function bookTickets(
  eventId: string,
  tickets: number,
): Promise<Booking> {
  const { data } = await apiClient.post<Booking>(
    `/api/v1/events/${eventId}/book`,
    { tickets },
  )
  return data
}

/** GET /api/v1/bookings/me -> the user's bookings (newest first). */
export async function getMyBookings(): Promise<Booking[]> {
  const { data } = await apiClient.get<Booking[]>('/api/v1/bookings/me')
  return data
}

/** POST /api/v1/bookings/{booking_id}/cancel -> updated booking. */
export async function cancelBooking(bookingId: string): Promise<Booking> {
  const { data } = await apiClient.post<Booking>(
    `/api/v1/bookings/${bookingId}/cancel`,
  )
  return data
}
