// One event as a ticket stub. The whole card is a link and lifts a little on hover.
import { Link } from 'react-router-dom'
import { money, when } from '../format.js'
import DateTile from './DateTile.jsx'

export default function EventCard({ event }) {
  const { categories, rows, seatsPerRow } = event.layout
  const cheapest = Math.min(...categories.map((c) => c.price))
  return (
    <li className="flex">
      <Link to={`/events/${event.id}`} data-event={event.id}
        className="card stub flex w-full flex-col transition duration-200 hover:-translate-y-1 hover:shadow-md focus-visible:-translate-y-1">
        <span className="flex flex-1 items-start gap-5 p-6">
          <DateTile date={event.startsAt} />
          <span className="min-w-0">
            <span className="block font-display text-3xl leading-tight font-bold wrap-break-word">{event.title}</span>
            <span className="mt-2 block">{when(event.startsAt)}</span>
            <span className="block text-muted">{event.venue}, {rows * seatsPerRow} seats</span>
          </span>
        </span>
        <span className="tear block" />
        <span className="flex items-center justify-between gap-3 px-6 py-5">
          <span className="font-semibold text-accent">View event</span>
          <span>From <strong className="text-lg">{money(cheapest)}</strong></span>
        </span>
      </Link>
    </li>
  )
}
