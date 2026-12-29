// The customer's own bookings, newest first (the server sorts them).
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import DateTile from '../components/DateTile.jsx'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { when } from '../format.js'
import { useLoad } from '../hooks.js'

export default function MyBookings() {
  const { data: bookings, error, reload } = useLoad(api.getMyBookings)
  return (
    <Page wide title="My bookings" intro="Your tickets, newest first.">
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!bookings && !error && <Loading label="Loading your bookings" />}
      {bookings?.length === 0 && (
        <Empty title="No tickets yet">
          <p>Your tickets appear here after you book a seat.</p>
          <Link to="/events" className="btn btn-main mt-5">See events</Link>
        </Empty>
      )}
      <ul className="tiles">
        {bookings?.map(({ id, event, seat }) => (
          <li key={id}>
            <Link to={`/bookings/${id}`} className="card stub block transition-colors hover:border-control">
              <span className="flex items-start gap-5 p-6">
                <DateTile date={event.startsAt} />
                <span className="min-w-0">
                  <span className="block font-display text-3xl leading-tight font-bold wrap-break-word">{event.title}</span>
                  <span className="mt-2 block text-muted">{when(event.startsAt)}</span>
                </span>
              </span>
              <span className="tear block" />
              <span className="flex items-center justify-between px-6 py-4">
                <span>Seat <strong className="ml-1 font-display text-4xl">{seat.seatNo}</strong></span>
                <span className="font-semibold text-accent">View ticket</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}
