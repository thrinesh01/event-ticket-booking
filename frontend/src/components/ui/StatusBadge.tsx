import type { BookingStatus } from '../../types/api'

export default function StatusBadge({
  status,
}: {
  status: BookingStatus | string
}) {
  const isConfirmed = status === 'CONFIRMED'
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        isConfirmed
          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
          : 'bg-red-50 text-red-600 ring-1 ring-red-200'
      }`}
    >
      {isConfirmed ? 'Confirmed' : 'Cancelled'}
    </span>
  )
}
