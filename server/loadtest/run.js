// npm run load: 2 warm-ups and 12 measured runs of k6, on local databases only. Needs
// npm run load:server in another terminal. Saves every run in a new file in docs/results/.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import mongoose from 'mongoose'
import { checkServer } from './checkServer.js' // loads no settings

process.env.LOAD_TEST = 'true' // before config.js is loaded, so the imports below are dynamic
const { connectMongo } = await import('../src/db.js')
const { makeToken } = await import('../src/middleware/auth.js')
const { AuditLog } = await import('../src/models/AuditLog.js')
const { Event } = await import('../src/models/Event.js')
const { Seat } = await import('../src/models/Seat.js')
const { User } = await import('../src/models/User.js')
const { connectRedis, redis } = await import('../src/redis.js')
const { createEvent } = await import('../src/services/eventService.js')
const { letIn } = await import('../src/services/waitingRoom.js')

const ADDRESS = 'http://127.0.0.1:4100' // fixed, the same as in holds.js
const EVENTS = 50
const SEATS = 10 // per event
const ALL_SEATS = EVENTS * SEATS
const SIZES = [50, 200] // users
const REPEATS = 3
const pathOf = (file) => fileURLToPath(new URL(file, import.meta.url))
const DATA = pathOf('data.json')
const RESULT = pathOf('result.json')

// Every run in order. The routes take turns going first.
const PLAN = [
  { route: 'naive', users: SIZES[0], repeat: 'warm-up' },
  { route: 'atomic', users: SIZES[0], repeat: 'warm-up' },
  ...SIZES.flatMap((users) => Array.from({ length: REPEATS }, (_, i) => i + 1).flatMap((repeat) =>
    (repeat % 2 === 1 ? ['naive', 'atomic'] : ['atomic', 'naive']).map((route) => ({ route, users, repeat })))),
]

// --- One run ---

// Empties the local database, then makes new users and events. Everyone is logged in and admitted.
async function prepare(route, userCount) {
  if (mongoose.connection.db.databaseName !== 'seatrush_load') throw new Error('This is not the load test database.')
  for (const model of [AuditLog, Seat, Event, User]) await model.deleteMany({})
  for await (const found of redis.scanIterator({ MATCH: 'load:*', COUNT: 1000 })) {
    const keys = [found].flat()
    if (keys.length > 0) await redis.del(keys)
  }

  const users = await User.insertMany(Array.from({ length: userCount }, (_, i) =>
    ({ name: `Load user ${i + 1}`, email: `load${i + 1}@test.example`, passwordHash: 'not used', role: 'customer' })))
  const events = []
  for (let i = 1; i <= EVENTS; i++) {
    const event = await createEvent({
      title: `Load event ${i}`, type: 'Test', venue: 'Test hall',
      startsAt: new Date(Date.now() + 86_400_000), organiserId: new mongoose.Types.ObjectId(),
      layout: { rows: 1, seatsPerRow: SEATS, categories: [{ name: 'Only', price: 100, rows: ['A'] }] },
    })
    await letIn(event.id, users.map((user) => user.id))
    events.push((await Seat.find({ eventId: event._id })).map((seat) => seat.id))
  }

  // Every run must start the same way
  const [all, free, logged] = await Promise.all([
    Seat.countDocuments(), Seat.countDocuments({ status: 'available', holdBy: null }), AuditLog.countDocuments(),
  ])
  if (all !== ALL_SEATS || free !== ALL_SEATS || logged !== 0) {
    throw new Error(`The run must start with ${ALL_SEATS} free seats and 0 holds, but there are ${free} free of ${all}, and ${logged} log entries.`)
  }
  writeFileSync(DATA, JSON.stringify({ route, tokens: users.map((user) => makeToken(user)), events }))
}

async function attack() {
  rmSync(RESULT, { force: true }) // so an old result can never be read by mistake
  const k6 = spawn('k6', ['run', '--quiet', '--no-usage-report', '-e', `RESULT=${RESULT}`, pathOf('holds.js')], { stdio: 'inherit' })
  const [code] = await once(k6, 'exit')
  if (code !== 0) throw new Error(`k6 stopped with code ${code}.`)
  const result = JSON.parse(readFileSync(RESULT, 'utf8'))
  if (![result.perSecond, result.median, result.p95].every(Number.isFinite)) throw new Error('k6 gave its numbers in an unknown format.')
  return result
}

// A seat remembers only its last holder, but the log has one HELD entry for every successful hold.
// Nothing is released and no hold ends during a run, so two users for one seat is a double hold.
async function countHolds() {
  const seats = await AuditLog.aggregate([
    { $match: { action: 'HELD' } },
    { $group: { _id: '$seatId', users: { $addToSet: '$userId' } } }, // each user once
  ])
  return {
    logged: await AuditLog.countDocuments({ action: 'HELD' }),
    otherEntries: await AuditLog.countDocuments({ action: { $ne: 'HELD' } }),
    heldSeats: await Seat.countDocuments({ status: 'held' }),
    doubleHeld: seats.filter((seat) => seat.users.length > 1).length,
  }
}

// Every reason why a run is not valid. An empty list means it is valid.
function findProblems(run) {
  const problems = []
  // The four hard conditions
  if (run.heldSeats !== ALL_SEATS) problems.push(`${run.heldSeats} of ${ALL_SEATS} seats held at the end`)
  if (run.held !== run.logged) problems.push(`${run.held} successful replies, but ${run.logged} HELD log entries`)
  if (run.errors > 0) problems.push(`${run.errors} errors`)
  if (run.route === 'atomic' && run.doubleHeld > 0) problems.push(`${run.doubleHeld} double-held seats on the atomic route`)
  // Is the measurement itself complete?
  const expected = run.users * EVENTS
  if (run.requests !== expected) problems.push(`${run.requests} requests instead of ${expected}`)
  if (run.held + run.taken + run.errors !== run.requests) problems.push('the answers do not add up to the requests')
  if (run.otherEntries > 0) problems.push(`${run.otherEntries} log entries that are not HELD`)
  return problems
}

async function play({ route, users, repeat }) {
  await checkServer(ADDRESS) // before every run, and before any data is touched
  await prepare(route, users)
  const run = { route, users, repeat, ...await attack(), ...await countHolds() }
  return { ...run, problems: findProblems(run) }
}

// --- The report ---

function k6Version() {
  try {
    return execFileSync('k6', ['version'], { encoding: 'utf8' }).match(/v[\d.]+/)?.[0] ?? 'unknown'
  } catch {
    throw new Error('k6 was not found. Install it, then open a new terminal.')
  }
}

async function getSpecs(k6) {
  const cpus = os.cpus()
  const mongo = await mongoose.connection.db.admin().serverInfo()
  const redisVersion = (await redis.info('server')).match(/redis_version:(\S+)/)?.[1]
  return [
    `- **Laptop:** ${cpus[0].model.trim()}, ${cpus.length} logical processors, ${Math.round(os.totalmem() / 2 ** 30)} GB memory`,
    `- **System:** ${os.version()} (${os.release()})`,
    `- **Versions:** Node ${process.version}, k6 ${k6}, MongoDB ${mongo.version}, Redis ${redisVersion}. Both databases ran in Docker.`,
  ]
}

// A run that broke halfway has no numbers, so it shows "-"
const show = (number, digits = 0) => (Number.isFinite(number) ? number.toFixed(digits) : '-')
const validText = ({ problems }) => (problems.length > 0 ? `**NOT VALID:** ${problems.join('; ').replace(/[|\r\n]+/g, ' ')}` : 'yes')
const rowOf = (run) => `| ${[
  run.users, run.route, run.repeat, show(run.perSecond), `${show(run.median, 1)} ms`, `${show(run.p95, 1)} ms`,
  show(run.held), show(run.taken), show(run.errors), `**${show(run.doubleHeld)}**`, validText(run),
].join(' | ')} |`

const makeReport = (runs, specs, started) => `# Load test: naive and atomic holds

Written by \`npm run load\`, started on ${started}. These are the first ${runs.length} of ${PLAN.length} planned runs, in the order they ran. Failed runs are never left out or repeated.

In each run, every user sent one hold request in each of ${EVENTS} events with ${SEATS} seats, as fast as the answers came. With 50 users, 5 wanted each seat. With 200 users, 20 did. Before each run the database was checked: ${ALL_SEATS} free seats and 0 holds. The first run of each route is a warm-up, so do not use its times.

| Users | Route | Run | Requests per second | Median | 95th percentile | Held | Just taken | Errors | Double-held seats | Valid |
|---|---|---|---|---|---|---|---|---|---|---|
${runs.map(rowOf).join('\n')}

- **Double-held seats** are counted in the database: seats that the audit log shows as held by two or more users.
- **Just taken** is the correct answer to everyone who came too late. It is not an error.
- **Valid** means: all ${ALL_SEATS} seats held at the end, one HELD log entry per successful reply, no errors, and no double-held seat on the atomic route. The numbers must also be complete.

## Where it ran

${specs.join('\n')}

## Limits

- k6, the server and both databases shared one laptop and competed for its processor.
- There was no internet in between, so these times cannot be compared with the Atlas results.
- There was one server and one MongoDB member. This does not show how a real site would grow.
- Fast users can get ahead of slow ones, so not every request for a seat arrives at the same moment.
- The naive route saves more holds, so the two routes do not do the same amount of work.
- Only holds were tested, not login, the queue, payment or live updates to browsers.
`

// --- All runs ---

try {
  await checkServer(ADDRESS) // first of all: before the databases and k6
  const k6 = k6Version()
  await connectMongo()
  await connectRedis()
  const specs = await getSpecs(k6)

  const started = new Date().toLocaleString('sv-SE') // e.g. 2026-12-31 14:05:09
  const file = `load-${started.replace(' ', '-').replaceAll(':', '')}.md`
  const runs = []
  for (const next of PLAN) {
    // A run that breaks is kept too, with its reason
    const run = await play(next).catch((err) => ({ ...next, broken: true, problems: [err.message] }))
    runs.push(run)
    // Saved after every run. wx: the first time, never overwrite an older report.
    writeFileSync(pathOf(`../../docs/results/${file}`), makeReport(runs, specs, started), { flag: runs.length === 1 ? 'wx' : 'w' })
    console.log(`${run.users} users, ${run.route}, ${run.repeat}: ${show(run.perSecond)} requests/s, ${show(run.doubleHeld)} double-held seats, valid: ${validText(run)}`)
    if (run.broken) break // the server or a database is probably gone
  }

  console.log(`\n${runs.length} of ${PLAN.length} runs saved in docs/results/${file}`)
  if (runs.some((run) => run.problems.length > 0)) {
    console.error('NOT VALID: at least one run failed. The reason is in the last column.')
    process.exitCode = 1
  }
} catch (err) {
  console.error(`The load test stopped. ${err.message}`)
  process.exitCode = 1
} finally {
  if (redis.isOpen) redis.destroy()
  await mongoose.disconnect()
}
