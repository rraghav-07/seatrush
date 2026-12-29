// npm run compare: fires parallel holds at the naive and the atomic route and prints
// what really happened, side by side. For more rounds or users: npm run compare -- 100 10
// It uses only seatrush_test, like the tests, so do not run it together with npm test.
// It only prints and never writes a file. docs/results/compare-holds.md is the saved record
// of one run; save new results in a new file.
import { eventOf, listen, makeEvents, makeUser, send, startTests, stopTests } from '../test/helpers.js'
import { letIn } from '../src/services/waitingRoom.js'

const [rounds = 50, users = 5] = process.argv.slice(2).map(Number)
const ROUTES = { naive: '/naive/seats', atomic: '/seats' }

const newResult = () => ({ seats: 0, requests: 0, holds: 0, doubleHolds: 0, noHolder: 0, taken: 0, limit: 0, other: 0, times: [] })
const results = { naive: newResult(), atomic: newResult() }

// One request: how it ended, and how long it took
async function tryHold(route, seatId, token) {
  const start = performance.now()
  let outcome
  try {
    const { status, data } = await send('POST', `${ROUTES[route]}/${seatId}/hold`, { token })
    outcome = status === 200 ? 'HELD' : data.error.code
  } catch {
    outcome = 'NO_REPLY'
  }
  return { outcome, ms: performance.now() - start }
}

// Everyone tries to hold the same new seat at the same moment
async function playRound(route, seatId, people) {
  const tries = await Promise.all(people.map(({ token }) => tryHold(route, seatId, token)))
  const count = (outcome) => tries.filter((one) => one.outcome === outcome).length
  const [held, taken, limit] = ['HELD', 'SEAT_UNAVAILABLE', 'HOLD_LIMIT'].map(count)
  const result = results[route]
  result.seats++
  result.requests += tries.length
  result.holds += held
  result.taken += taken
  result.limit += limit
  result.other += tries.length - held - taken - limit
  if (held > 1) result.doubleHolds++
  if (held === 0) result.noHolder++
  result.times.push(...tries.map((one) => one.ms))
}

// The time within which this share of the requests finished
function timeOf({ times }, share) {
  const sorted = times.toSorted((a, b) => a - b)
  return Math.round(sorted[Math.ceil(share * sorted.length) - 1])
}

function print() {
  const row = (label, read) => console.log(label.padEnd(30), String(read(results.naive)).padStart(8), String(read(results.atomic)).padStart(8))
  console.log(`\nMeasured on ${new Date().toLocaleString()}: ${rounds} rounds, ${users} users per seat, Node ${process.version}\n`)
  console.log(''.padEnd(30), 'naive'.padStart(8), 'atomic'.padStart(8))
  row('Seats tried', (r) => r.seats)
  row('Hold requests', (r) => r.requests)
  row('Successful holds', (r) => r.holds)
  row('Seats with a double hold', (r) => r.doubleHolds)
  row('Seats nobody got', (r) => r.noHolder)
  row('Refused: SEAT_UNAVAILABLE', (r) => r.taken)
  row('Refused: HOLD_LIMIT', (r) => r.limit)
  row('Unexpected errors', (r) => r.other)
  row('Median time (ms)', (r) => timeOf(r, 0.5))
  row('95% finished within (ms)', (r) => timeOf(r, 0.95))

  const both = Object.values(results)
  const problems = []
  if (both.some((r) => r.limit > 0)) problems.push('This run is not valid: HOLD_LIMIT should be 0, because every round uses a new event.')
  if (both.some((r) => r.other > 0)) problems.push('This run is not valid: there were unexpected errors.')
  if (results.atomic.doubleHolds > 0) problems.push('The atomic route let two users hold one seat. That must never happen.')
  for (const problem of problems) console.warn(`\nWARNING: ${problem}`)
  if (problems.length > 0) process.exitCode = 1
}

const isWhole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
if (!isWhole(rounds, 1, 500) || !isWhole(users, 2, 50)) {
  console.error('Use 1 to 500 rounds and 2 to 50 users, for example: npm run compare -- 100 10')
  process.exit(1)
}

try {
  await startTests()
  await listen({ naive: true })
  const people = []
  for (let i = 0; i < users; i++) people.push(await makeUser('customer'))
  // Two new events per round, one for each route, so an old hold never gets in the way
  const events = await makeEvents(rounds * 2)
  // Open the connections first, so the first round is not slower than the others
  await Promise.all(people.map(({ token }) => send('GET', '/bookings/me', { token })))

  for (let round = 0; round < rounds; round++) {
    const order = round % 2 === 0 ? ['naive', 'atomic'] : ['atomic', 'naive'] // take turns going first
    for (const [i, route] of order.entries()) {
      const [seatId] = events[round * 2 + i]
      // Just before each round, so no admission runs out in a long run. It is not part of the measured time.
      await letIn(await eventOf(seatId), people.map(({ id }) => id))
      await playRound(route, seatId, people)
    }
  }
  print()
} catch (err) {
  console.error(`The comparison stopped, so there are no results. ${err.message}`)
  process.exitCode = 1
} finally {
  await stopTests()
}
