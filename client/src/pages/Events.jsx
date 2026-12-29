// The list of all events.
import * as api from '../api.js'
import EventCard from '../components/EventCard.jsx'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'

export default function Events() {
  const { data: events, error, reload } = useLoad(api.getEvents)
  return (
    <Page title="Events" intro="Pick an event, then join its queue to reach the seat map.">
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!events && !error && <Loading label="Loading events" />}
      {events?.length === 0 && <Empty title="Nothing on sale yet">New events appear here as soon as an organiser adds one.</Empty>}
      <ul className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
        {events?.map((event) => <EventCard key={event.id} event={event} />)}
      </ul>
    </Page>
  )
}
