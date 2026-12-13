export type UserRole = 'CUSTOMER' | 'ADMIN'

export interface User {
  id: string
  name: string
  email: string
  role: UserRole
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

export interface EventItem {
  id: string
  event_code: string
  name: string
  venue: string
  category: string
  date_time: string
  ticket_price: string
  available_seats: number
  created_at: string
  updated_at: string
}

export interface EventSummary {
  id: string
  event_code: string
  name: string
  venue: string
  category: string
  date_time: string
  ticket_price: string
}

export type BookingStatus = 'CONFIRMED' | 'CANCELLED'

export interface Booking {
  id: string
  user_id: string
  event_id: string
  tickets: number
  unit_price: string
  total_price: string
  status: BookingStatus
  booked_at: string
  cancelled_at: string | null
  event: EventSummary | null
}

/** Body for POST /api/v1/events (admin only). date_time must be ISO with timezone. */
export interface EventCreatePayload {
  event_code: string
  name: string
  venue: string
  category: string
  date_time: string
  ticket_price: number
  available_seats: number
}

/**
 * Body for PUT /api/v1/events/{id} (admin only). Partial by design:
 * event_code and available_seats are NOT updatable through this endpoint.
 */
export interface EventUpdatePayload {
  name?: string
  venue?: string
  category?: string
  date_time?: string
  ticket_price?: number
}

export interface EventSearchParams {
  name?: string
  venue?: string
  category?: string
  min_price?: number
  max_price?: number
  start_date?: string
  end_date?: string
  skip?: number
  limit?: number
  sort_by?: 'date_time' | 'ticket_price' | 'name'
  sort_order?: 'asc' | 'desc'
}
