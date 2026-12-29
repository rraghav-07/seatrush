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
            <Link to={`/bookings/${id}`} className="card stub block transition-colors hover:border-control">
              <span className="block p-5">
                <span className="block font-display text-2xl font-bold">{event.title}</span>
                <span className="block text-muted">{when(event.startsAt)}</span>
              </span>
              <span className="tear block" />
              <span className="flex items-center justify-between px-5 py-3">
                <span>Seat <strong className="ml-1 font-display text-3xl">{seat.seatNo}</strong></span>
                <span className="font-semibold text-accent">View ticket</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}
