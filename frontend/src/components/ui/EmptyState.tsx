interface EmptyStateProps {
  title: string
  message?: string
}

export default function EmptyState({ title, message }: EmptyStateProps) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-light text-2xl">
        🎟️
      </div>
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      {message ? <p className="mt-1 text-sm text-slate-soft">{message}</p> : null}
    </div>
  )
}
