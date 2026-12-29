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
  const { data: event } = useLoad(api.getEvent, id) // only for the panel
  const { data: counts, error, reload } = useLoad(api.getAnalytics, id)
  const total = counts && counts.available + counts.held + counts.booked

  return (
    <Page event={event} title={event ? `Sales for ${event.title}` : 'Sales'} intro={event && `${when(event.startsAt)} at ${event.venue}`}
      action={counts && <button type="button" className="btn btn-main" onClick={reload}>Refresh the counts</button>}>
      {error && <ErrorBox error={error} onRetry={error.code === 'NETWORK' ? reload : undefined} />}
      {!counts && !error && <Loading label="Loading sales" />}
      {counts && (
        <div className="grid gap-5 md:grid-cols-[1fr_2fr]">
          <p className="card grid content-center gap-2 p-6 sm:p-10">
            <span className="block text-lg text-muted">Value of booked seats</span>
            <strong className="font-display text-6xl lg:text-8xl" data-value>{money(counts.bookedValue)}</strong>
          </p>
          <dl className="card grid gap-6 p-6 sm:p-10">
            {['available', 'held', 'booked'].map((status) => (
              <div key={status} data-count={status}>
                <dt className="font-semibold">{LOOK[status].label}</dt>
                <dd>
                  <span><strong className="font-display text-3xl">{counts[status]}</strong> of {total} seats</span>
                  <span className="mt-2 block h-6 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <span className={`block h-full origin-left transition-transform duration-250 ${LOOK[status].colours}`} style={{ transform: `scaleX(${counts[status] / total})` }} />
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <Link to="/organiser" className="link mt-6">Back to events</Link>
    </Page>
  )
}
