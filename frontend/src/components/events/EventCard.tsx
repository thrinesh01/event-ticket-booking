import { Link } from 'react-router-dom'

import type { EventItem } from '../../types/api'
import { formatDate, formatPrice } from '../../utils/formatters'
import { getCategoryGradient, getEventImage } from '../../utils/eventImages'

export default function EventCard({ event }: { event: EventItem }) {
  const soldOut = event.available_seats <= 0

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className={`relative h-40 bg-gradient-to-br ${getCategoryGradient(event.category)}`}>
        <img
          src={getEventImage(event.category)}
          alt={event.name}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={(e) => {
            ;(e.currentTarget as HTMLImageElement).style.display = 'none'
          }}
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-ink">
          {event.category}
        </span>
        {soldOut ? (
          <span className="absolute right-3 top-3 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">
            Sold out
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-lg font-bold text-ink">{event.name}</h3>
        <p className="mt-1 text-sm text-slate-soft">{event.venue}</p>
        <p className="text-sm text-slate-soft">{formatDate(event.date_time)}</p>

        <div className="mt-4 flex items-end justify-between border-t border-slate-100 pt-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-soft">
              From
            </p>
            <p className="text-lg font-extrabold text-primary">
              {formatPrice(event.ticket_price)}
            </p>
          </div>
          <Link
            to={`/events/${event.id}`}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-dark"
          >
            View Details
          </Link>
        </div>
      </div>
    </article>
  )
}
