// An organiser's own events. An admin sees everyone's (the server decides).
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import DateTile from '../components/DateTile.jsx'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { when } from '../format.js'
import { useAuth, useLoad } from '../hooks.js'

export default function MyEvents() {
  const { user } = useAuth()
  const { data: events, error, reload } = useLoad(api.getMyEvents)
  return (
    <Page wide title={user.role === 'admin' ? 'All events' : 'My events'} intro="See how each event is selling, or add a new one."
      action={<Link to="/organiser/new" className="btn btn-main">Create an event</Link>}>
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!events && !error && <Loading label="Loading events" />}
      {events?.length === 0 && <Empty title="You have no events yet">Create one, and its seats go on sale straight away.</Empty>}
      <ul className="tiles">
        {events?.map((event) => (
          <li key={event.id} className="card flex flex-col gap-6 p-6">
            <div className="flex flex-1 items-start gap-5">
              <DateTile date={event.startsAt} />
              <div className="min-w-0">
                <h2 className="text-3xl">{event.title}</h2>
                <p className="mt-2">{when(event.startsAt)}</p>
                <p className="text-muted">{event.venue}, {event.layout.rows * event.layout.seatsPerRow} seats</p>
              </div>
            </div>
            <Link to={`/organiser/events/${event.id}`} className="btn btn-plain" aria-label={`See sales for ${event.title}`}>See sales</Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}
