// One event as a ticket stub. The whole card is a link and lifts a little on hover.
import { Link } from 'react-router-dom'
import { money, when } from '../format.js'

export default function EventCard({ event }) {
  const cheapest = Math.min(...event.layout.categories.map((c) => c.price))
  return (
    <li className="flex">
      <Link to={`/events/${event.id}`} data-event={event.id}
        className="card stub flex w-full flex-col transition duration-200 hover:-translate-y-1 hover:shadow-md focus-visible:-translate-y-1">
        <span className="flex-1 p-5">
          <span className="block font-display text-3xl leading-tight font-bold">{event.title}</span>
          <span className="mt-3 block">{when(event.startsAt)}</span>
          <span className="block text-muted">{event.venue}</span>
        </span>
        <span className="tear block" />
        <span className="flex justify-between gap-3 px-5 py-4">
          <span className="font-semibold text-accent">View event</span>
          <span>From <strong>{money(cheapest)}</strong></span>
        </span>
      </Link>
    </li>
  )
}
