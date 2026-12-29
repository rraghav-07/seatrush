// One booking as a ticket. Right after booking it opens with a short reveal.
import { Link, useLocation, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import { money, when } from '../format.js'
import { useLoad } from '../hooks.js'

export default function Ticket() {
  const { id } = useParams()
  const { state } = useLocation()
  // There is no endpoint for one booking, so find it in the user's own list
  const { data: bookings, error, reload } = useLoad(api.getMyBookings)
  const booking = bookings?.find((b) => b.id === id)

  if (error) return <Page narrow title="Ticket"><ErrorBox error={error} onRetry={reload} /></Page>
  if (!bookings) return <Page narrow title="Ticket"><Loading label="Loading your ticket" /></Page>
  if (!booking) {
    return (
      <Page narrow title="Ticket not found" intro="This ticket is not in your account.">
        <Link to="/bookings" className="btn btn-main">See my bookings</Link>
      </Page>
    )
  }

  const { event, seat } = booking
  return (
    <Page narrow title={state?.justBooked ? `Seat ${seat.seatNo} is yours` : 'Your ticket'}>
      <article className={`card stub ${state?.justBooked ? 'animate-reveal' : ''}`} data-ticket>
        <div className="p-6">
          <h2 className="text-4xl">{event.title}</h2>
          <p className="mt-3 text-lg">{when(event.startsAt)}</p>
          <p className="text-lg text-muted">{event.venue}</p>
        </div>
        <div className="tear" />
        <div className="flex items-end justify-between gap-4 p-6">
          <p><span className="block text-muted">Seat</span><strong className="font-display text-7xl leading-none">{seat.seatNo}</strong></p>
          <p className="text-right"><span className="block text-muted">{seat.category}</span><strong className="text-xl">{money(seat.price)}</strong></p>
        </div>
        <div className="border-t border-line px-6 py-3 text-sm text-muted">
          <p>Booked {when(booking.createdAt)}</p>
          <p className="break-all">Booking number {booking.id}</p>
        </div>
      </article>
      <Link to="/bookings" className="link mt-6 inline-block">See all my bookings</Link>
    </Page>
  )
}
