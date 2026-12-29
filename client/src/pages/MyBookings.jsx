// The customer's own bookings, newest first (the server sorts them).
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import Poster from '../components/Poster.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { when } from '../format.js'
import { useLoad } from '../hooks.js'

export default function MyBookings() {
  const { data: bookings, error, reload } = useLoad(api.getMyBookings)
  return (
    <Page title="My bookings" intro="Your tickets, newest first.">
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
              <Poster title={event.title} date={event.startsAt} />
              <span className="tear block" />
              <span className="block px-6 pt-5">
                <span className="block text-lg font-semibold">{when(event.startsAt)}</span>
                <span className="block text-muted">{event.venue}</span>
              </span>
              <span className="flex items-center justify-between px-6 pt-2 pb-5">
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
