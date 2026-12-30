// The k6 script. run.js starts it once per run, after writing data.json.
// Each virtual user goes through the events in the same order and tries one seat in each, without pausing.
import http from 'k6/http'
import { Counter } from 'k6/metrics'

const ADDRESS = 'http://127.0.0.1:4100' // fixed: only the load server
const PATHS = { naive: '/naive/seats', atomic: '/seats' }
const { route, tokens, events } = JSON.parse(open('./data.json')) // events: the seat ids of each event

export const options = {
  scenarios: {
    rush: { executor: 'per-vu-iterations', vus: tokens.length, iterations: events.length, maxDuration: '10m' },
  },
  summaryTrendStats: ['med', 'p(95)'],
}

const held = new Counter('held')
const taken = new Counter('taken')
const errors = new Counter('errors')

export default function () {
  const user = __VU - 1 // k6 counts users from 1
  const seats = events[__ITER]
  const seatId = seats[user % seats.length] // 50 users and 10 seats: 5 users want each seat
  const res = http.post(`${ADDRESS}${PATHS[route]}/${seatId}/hold`, null, {
    headers: { Authorization: `Bearer ${tokens[user]}` },
    tags: { name: 'hold' }, // one name for all addresses, or k6 keeps numbers for each seat
    timeout: '30s',
  })
  if (res.status === 200) held.add(1)
  else if (res.status === 409 && res.json('error.code') === 'SEAT_UNAVAILABLE') taken.add(1) // a correct answer
  else errors.add(1) // any other reply, or none
}

// Saves the numbers for run.js, instead of printing k6's own summary
export function handleSummary({ metrics }) {
  const count = (name) => metrics[name]?.values.count ?? 0 // a counter that was never used may be missing
  const time = metrics.http_req_duration.values
  return {
    [__ENV.RESULT]: JSON.stringify({
      requests: count('http_reqs'), perSecond: metrics.http_reqs.values.rate,
      median: time.med, p95: time['p(95)'],
      held: count('held'), taken: count('taken'), errors: count('errors'),
    }),
  }
}
