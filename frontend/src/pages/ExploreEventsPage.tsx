import { useEffect, useState } from 'react'

import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import Input from '../components/ui/Input'
import Spinner from '../components/ui/Spinner'
import EventCard from '../components/events/EventCard'
import * as eventService from '../services/eventService'
import type { EventItem, EventSearchParams } from '../types/api'
import { getErrorMessage } from '../utils/errors'

const QUICK_CATEGORIES = [
  'Music',
  'Technology',
  'Sports',
  'Food',
  'Arts',
  'Workshop',
]

type SortValue =
  | 'date_time:asc'
  | 'date_time:desc'
  | 'ticket_price:asc'
  | 'ticket_price:desc'
  | 'name:asc'

function buildParams(
  name: string,
  category: string,
  minPrice: string,
  maxPrice: string,
  sort: SortValue,
): EventSearchParams {
  const params: EventSearchParams = {}
  if (name.trim()) params.name = name.trim()
  if (category.trim()) params.category = category.trim()
  const min = Number(minPrice)
  const max = Number(maxPrice)
  if (minPrice.trim() !== '' && !Number.isNaN(min)) params.min_price = min
  if (maxPrice.trim() !== '' && !Number.isNaN(max)) params.max_price = max
  const [sortBy, sortOrder] = sort.split(':')
  // Omit the backend defaults (date_time asc) so payloads stay minimal.
  if (!(sortBy === 'date_time' && sortOrder === 'asc')) {
    params.sort_by = sortBy as EventSearchParams['sort_by']
    params.sort_order = sortOrder as EventSearchParams['sort_order']
  }
  return params
}

export default function ExploreEventsPage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sort, setSort] = useState<SortValue>('date_time:asc')
  const [params, setParams] = useState<EventSearchParams | null>(null)
  const [events, setEvents] = useState<EventItem[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (params === null) {
      setEvents([])
      return
    }
    let cancelled = false
    setError('')
    eventService
      .searchEvents(params)
      .then((data) => {
        if (!cancelled) setEvents(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Could not load events.'))
          setEvents(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [params])

  function handleSearch() {
    setParams(buildParams(query, category, minPrice, maxPrice, sort))
  }

  function handleSortChange(value: SortValue) {
    setSort(value)
    // Apply sorting immediately so the select feels responsive.
    setParams(buildParams(query, category, minPrice, maxPrice, value))
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-ink">Explore Events</h1>
      <p className="mt-1 text-slate-soft">
        Search upcoming events by name, category and price.
      </p>

      <form
        className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault()
          handleSearch()
        }}
      >
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Search"
            type="search"
            placeholder="Event name…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Input
            label="Category"
            type="text"
            placeholder="e.g. Music"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
          <Input
            label="Min Price"
            type="number"
            min="0"
            step="any"
            placeholder="0"
            value={minPrice}
            onChange={(event) => setMinPrice(event.target.value)}
          />
          <Input
            label="Max Price"
            type="number"
            min="0"
            step="any"
            placeholder="Any"
            value={maxPrice}
            onChange={(event) => setMaxPrice(event.target.value)}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-soft">Popular:</span>
          {QUICK_CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setCategory(item)
                setParams(
                  buildParams(query, item, minPrice, maxPrice, sort),
                )
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                category === item
                  ? 'bg-primary text-white'
                  : 'bg-primary-light text-primary hover:bg-primary hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-end gap-4">
          <div>
            <label
              htmlFor="sort-by"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Sort By
            </label>
            <select
              id="sort-by"
              value={sort}
              onChange={(event) =>
                handleSortChange(event.target.value as SortValue)
              }
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            >
              <option value="date_time:asc">Date: Soonest first</option>
              <option value="date_time:desc">Date: Latest first</option>
              <option value="ticket_price:asc">Price: Low to high</option>
              <option value="ticket_price:desc">Price: High to low</option>
              <option value="name:asc">Name: A to Z</option>
            </select>
          </div>
          <Button type="submit" size="lg">
            Search
          </Button>
        </div>
      </form>


      <section className="mt-8">
        {error ? (
          <ErrorState message={error} onRetry={handleSearch} />
        ) : events === null ? (
          <Spinner label="Searching events…" />
        ) : events.length === 0 ? (
          <EmptyState
            title="No events found"
            message="Try a different search or clear the filters."
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

