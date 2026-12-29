// The kind of event, such as "Movie", as a small label on its photo.
// Shows nothing for an event that was saved without a type.
export default function EventType({ type }) {
  return type && <span className="min-w-0 rounded-2xl bg-paper px-4 py-1 text-sm font-semibold wrap-break-word text-ink">{type}</span>
}
