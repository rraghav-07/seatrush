// One event: when, where, prices, and the way into the queue.
import { Link, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import { money, when } from '../format.js'
import { useAuth, useLoad } from '../hooks.js'

export default function EventDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { data: event, error, reload } = useLoad(api.getEvent, id)

  if (error?.code === 'NOT_FOUND') {
    return (
      <Page title="Event not found" intro="This event does not exist, or it has been removed."
        action={<Link to="/events" className="btn btn-main">See all events</Link>} />
    )
  }
  if (!event) return <Page title="Event">{error ? <ErrorBox error={error} onRetry={reload} /> : <Loading label="Loading event" />}</Page>

  return (
    <Page event={event} title={event.title} intro={`${when(event.startsAt)} at ${event.venue}`}>
      <div className="grid items-start gap-8 lg:grid-cols-[2fr_1fr]">
        <section>
          <h2 className="text-3xl">Prices</h2>
          <ul className="tiles mt-4">
            {event.layout.categories.map((c) => (
              <li key={c.name} className="card max-w-none! p-6 sm:p-8">
                <h3 className="text-2xl">{c.name}</h3>
                <p className="mt-4 font-display text-6xl font-bold">{money(c.price)}</p>
                <p className="mt-4 text-muted">{c.rows.length > 1 ? 'Rows' : 'Row'} {c.rows.join(', ')}. {c.rows.length * event.layout.seatsPerRow} seats.</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="card p-6 sm:p-8 lg:mt-13">
          <h2 className="text-3xl">Get a seat</h2>
          <p className="mt-2 mb-5 text-muted">You join a queue first. When it is your turn, the seat map opens and you have five minutes to pay for the seat you hold.</p>
          {/* Guests go through login first: the queue page is guarded */}
          {(!user || user.role === 'customer') && (
            <Link to={`/events/${id}/queue`} className="btn btn-main w-full">{user ? 'Join the queue' : 'Log in to join the queue'}</Link>
          )}
          {user && user.role !== 'customer' && <p className="font-semibold">Only customer accounts can book seats.</p>}
        </section>
      </div>
    </Page>
  )
}
