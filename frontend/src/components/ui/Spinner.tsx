export default function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 py-16"
      role="status"
      aria-label={label}
    >
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary-light border-t-primary" />
      <p className="text-sm text-slate-soft">{label}</p>
    </div>
  )
}
