// The three states every page needs besides its data: loading, empty and error.
import Icon from './Icon.jsx'

export function Loading({ label = 'Loading' }) {
  return (
    <div role="status" className="grid gap-4">
      <span className="text-muted">{label}…</span>
      <div className="h-24 animate-pulse rounded-(--card-corner) bg-line" />
      <div className="h-24 animate-pulse rounded-(--card-corner) bg-line" />
    </div>
  )
}

export function Empty({ title, children }) {
  return (
    <div className="card px-6 py-10 sm:px-10">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
    </div>
  )
}

// Red, with an icon and words. onRetry adds a button.
export function ErrorBox({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-(--card-corner) border border-error bg-card p-4 text-error">
      <Icon name="alert" />
      <p className="flex-1 font-semibold">{error.message}</p>
      {onRetry && <button type="button" className="btn btn-plain" onClick={onRetry}>Try again</button>}
    </div>
  )
}
