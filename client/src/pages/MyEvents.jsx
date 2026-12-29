// An organiser's own events. An admin sees everyone's (the server decides).
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { when } from '../format.js'
import { useAuth, useLoad } from '../hooks.js'

export default function MyEvents() {
  const { user } = useAuth()
  const { data: events, error, reload } = useLoad(api.getMyEvents)
  return (
    <Page title={user.role === 'admin' ? 'All events' : 'My events'}>
      <Link to="/organiser/new" className="btn btn-main mb-8">Create an event</Link>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!events && !error && <Loading label="Loading events" />}
      {events?.length === 0 && <Empty title="You have no events yet">Create one, and its seats go on sale straight away.</Empty>}
      <ul className="border-t border-line">
        {events?.map((event) => (
          <li key={event.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-5">
            <div>
              <h2 className="text-2xl">{event.title}</h2>
              <p className="text-muted">{when(event.startsAt)} at {event.venue}, {event.layout.rows * event.layout.seatsPerRow} seats</p>
            </div>
            <Link to={`/organiser/events/${event.id}`} className="link py-2" aria-label={`See sales for ${event.title}`}>See sales</Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}
