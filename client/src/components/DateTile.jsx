// The day and month of an event in a soft square. Only for the eye: the full
// date is always written next to it.
export default function DateTile({ date }) {
  const part = (options) => new Date(date).toLocaleDateString('en-IN', options)
  return (
    <span aria-hidden="true" className="grid size-20 shrink-0 place-content-center rounded-3xl bg-paper text-center text-ink">
      <span className="font-display text-4xl leading-none font-bold">{part({ day: 'numeric' })}</span>
      <span className="mt-1 text-sm font-semibold text-muted">{part({ month: 'short' })}</span>
    </span>
  )
}
