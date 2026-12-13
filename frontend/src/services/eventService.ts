import apiClient from './apiClient'
import type {
  EventCreatePayload,
  EventItem,
  EventSearchParams,
  EventUpdatePayload,
} from '../types/api'

/** GET /api/v1/events -> upcoming events ordered by date_time asc. */
export async function listUpcomingEvents(): Promise<EventItem[]> {
  const { data } = await apiClient.get<EventItem[]>('/api/v1/events')
  return data
}

/**
 * GET /api/v1/events/search with name/venue/category/price/date filters
 * and date_time|ticket_price|name sorting. Empty values are stripped at
 * the call site so only meaningful params are sent.
 */
export async function searchEvents(
  params: EventSearchParams,
): Promise<EventItem[]> {
  const { data } = await apiClient.get<EventItem[]>('/api/v1/events/search', {
    params,
  })
  return data
}

/** GET /api/v1/events/{event_id} -> EventResponse (404 if missing/deleted). */
export async function getEvent(eventId: string): Promise<EventItem> {
  const { data } = await apiClient.get<EventItem>(
    `/api/v1/events/${eventId}`,
  )
  return data
}


/** POST /api/v1/events (admin) -> 201 EventResponse; 409 on duplicate event_code. */
export async function createEvent(
  payload: EventCreatePayload,
): Promise<EventItem> {
  const { data } = await apiClient.post<EventItem>('/api/v1/events', payload)
  return data
}

/**
 * PUT /api/v1/events/{id} (admin) -> 200 EventResponse.
 * Only name/venue/category/date_time/ticket_price are updatable.
 */
export async function updateEvent(
  eventId: string,
  payload: EventUpdatePayload,
): Promise<EventItem> {
  const { data } = await apiClient.put<EventItem>(
    `/api/v1/events/${eventId}`,
    payload,
  )
  return data
}

/** DELETE /api/v1/events/{id} (admin) -> 204. Soft delete; bookings preserved. */
export async function deleteEvent(eventId: string): Promise<void> {
  await apiClient.delete(`/api/v1/events/${eventId}`)
}

/** POST /api/v1/events/{id}/add-seats (admin) with { additional_seats >= 1 }. */
export async function addSeats(
  eventId: string,
  additionalSeats: number,
): Promise<EventItem> {
  const { data } = await apiClient.post<EventItem>(
    `/api/v1/events/${eventId}/add-seats`,
    { additional_seats: additionalSeats },
  )
  return data
}

