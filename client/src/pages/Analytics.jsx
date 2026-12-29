// Sales for one event: real counts from the server, drawn as simple bars.
import { Link, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import { money, when } from '../format.js'
import { useLoad } from '../hooks.js'
import { LOOK } from '../seatLook.js'

export default function Analytics() {
  const { id } = useParams()
  const { data: event } = useLoad(api.getEvent, id) // only for the title and date
  const { data: counts, error, reload } = useLoad(api.getAnalytics, id)
  const total = counts && counts.available + counts.held + counts.booked

  return (
    <Page title={event ? `Sales for ${event.title}` : 'Sales'} intro={event && `${when(event.startsAt)} at ${event.venue}`}>
      {error && <ErrorBox error={error} onRetry={error.code === 'NETWORK' ? reload : undefined} />}
      {!counts && !error && <Loading label="Loading sales" />}
      {counts && (
        <div className="grid items-start gap-10 md:grid-cols-[1fr_2fr]">
          <p>
            <span className="block text-muted">Value of booked seats</span>
            <strong className="font-display text-6xl" data-value>{money(counts.bookedValue)}</strong>
          </p>
          <dl className="grid gap-5">
            {['available', 'held', 'booked'].map((status) => (
              <div key={status} data-count={status}>
                <dt className="font-semibold">{LOOK[status].label}</dt>
                <dd>
                  <span><strong className="font-display text-2xl">{counts[status]}</strong> of {total} seats</span>
                  <span className="mt-1 block h-4 overflow-hidden rounded bg-line" aria-hidden="true">
                    <span className={`block h-full origin-left transition-transform duration-250 ${LOOK[status].colours}`} style={{ transform: `scaleX(${counts[status] / total})` }} />
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="mt-10 flex flex-wrap items-center gap-5">
        {counts && <button type="button" className="btn btn-main" onClick={reload}>Refresh the counts</button>}
        <Link to="/organiser" className="link">Back to events</Link>
      </div>
    </Page>
  )
}
