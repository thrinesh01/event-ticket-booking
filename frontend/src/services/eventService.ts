import apiClient from './apiClient'
import type { EventItem, EventSearchParams } from '../types/api'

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
