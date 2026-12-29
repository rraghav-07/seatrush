// One event as a ticket: its picture on top, the details on the stub below. The whole card is a link and lifts a little on hover.
import { Link } from 'react-router-dom'
import { money, when } from '../format.js'
import Poster from './Poster.jsx'

export default function EventCard({ event }) {
  const { categories, rows, seatsPerRow } = event.layout
  const cheapest = Math.min(...categories.map((c) => c.price))
  return (
    <li className="flex">
      <Link to={`/events/${event.id}`} data-event={event.id}
        className="card stub flex w-full flex-col transition duration-200 hover:-translate-y-1 hover:shadow-md focus-visible:-translate-y-1">
        <Poster title={event.title} date={event.startsAt} className="aspect-4/3 flex-1" />
        <span className="tear block" />
        <span className="block px-6 pt-5">
          <span className="block text-lg font-semibold">{when(event.startsAt)}</span>
          <span className="block text-muted">{event.venue}, {rows * seatsPerRow} seats</span>
        </span>
        <span className="flex items-center justify-between gap-3 px-6 pt-3 pb-5">
          <span className="font-semibold text-accent">View event</span>
          <span>From <strong className="text-lg">{money(cheapest)}</strong></span>
        </span>
      </Link>
    </li>
  )
}
