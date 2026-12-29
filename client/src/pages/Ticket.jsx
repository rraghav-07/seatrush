// One booking as a ticket. Right after booking it opens with a short reveal.
import { Link, useLocation, useParams } from 'react-router-dom'
import * as api from '../api.js'
import DateTile from '../components/DateTile.jsx'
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

  if (error) return <Page small title="Ticket"><ErrorBox error={error} onRetry={reload} /></Page>
  if (!bookings) return <Page small title="Ticket"><Loading label="Loading your ticket" /></Page>
  if (!booking) {
    return (
      <Page small title="Ticket not found" intro="This ticket is not in your account."
        action={<Link to="/bookings" className="btn btn-main">See my bookings</Link>} />
    )
  }

  const { event, seat } = booking
  const details = [['Paid', money(seat.price)], ['Booked', when(booking.createdAt)], ['Booking number', booking.id]]
  return (
    <Page small title={state?.justBooked ? `Seat ${seat.seatNo} is yours` : 'Your ticket'}
      action={<Link to="/bookings" className="btn btn-plain">See all my bookings</Link>}>
      {/* A wide ticket: the event on the left, the seat on a dark stub to tear off. On a phone the stub is below. */}
      <article className={`card stub md:grid md:grid-cols-[2fr_auto_1fr] ${state?.justBooked ? 'animate-reveal' : ''}`} data-ticket>
        <div className="flex flex-col justify-between gap-10 p-6 sm:p-10">
          <div className="flex items-start gap-5 sm:gap-8">
            <DateTile date={event.startsAt} />
            <div className="min-w-0">
              <h2 className="text-4xl sm:text-5xl lg:text-7xl">{event.title}</h2>
              <p className="mt-3 text-lg lg:text-xl">{when(event.startsAt)}</p>
              <p className="text-lg text-muted lg:text-xl">{event.venue}</p>
            </div>
          </div>
          <dl className="grid gap-x-10 gap-y-4 lg:flex">
            {details.map(([name, value]) => <div key={name}><dt className="text-sm text-muted">{name}</dt><dd className="font-semibold break-all">{value}</dd></div>)}
          </dl>
        </div>
        <div className="tear tear-side" />
        <div className="on-stage house-light grid place-content-center gap-3 p-8 text-center md:min-h-96">
          <p className="text-lg">Seat</p>
          <p className="font-display text-9xl leading-none font-bold lg:text-[11rem]">{seat.seatNo}</p>
          <p className="text-lg">{seat.category}</p>
        </div>
      </article>
    </Page>
  )
}
