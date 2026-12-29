// The customer's own bookings, newest first (the server sorts them).
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { when } from '../format.js'
import { useLoad } from '../hooks.js'

export default function MyBookings() {
  const { data: bookings, error, reload } = useLoad(api.getMyBookings)
  return (
    <Page title="My bookings">
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!bookings && !error && <Loading label="Loading your bookings" />}
      {bookings?.length === 0 && (
        <Empty title="No tickets yet">
          <p>Your tickets appear here after you book a seat.</p>
          <Link to="/events" className="btn btn-main mt-5">See events</Link>
        </Empty>
      )}
      <ul className="grid gap-4 md:grid-cols-2">
        {bookings?.map(({ id, event, seat }) => (
          <li key={id}>
            <Link to={`/bookings/${id}`} className="card flex items-center gap-5 p-5 transition-colors hover:border-control">
              <strong className="w-16 font-display text-4xl">{seat.seatNo}</strong>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold">{event.title}</span>
                <span className="block text-muted">{when(event.startsAt)}</span>
                <span className="font-semibold text-accent">View ticket</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}
