// M7 is done when a hold shows in a second window within about a second, and then as booked.
// Real Socket.IO clients play the browsers.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { after, afterEach, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import jwt from 'jsonwebtoken'
import { io as connectTo } from 'socket.io-client'
import { eventOf, getAddress, listenLive, makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'
import { config } from '../src/config.js'
import { withTimeout } from '../src/errors.js'
import { Seat } from '../src/models/Seat.js'
import { openStream, watchSeats } from '../src/realtime/changeStream.js'
import { dropConnections } from '../src/realtime/socket.js'
import { onRecovery, redis } from '../src/redis.js'
import { startServer } from '../src/server.js'

const LIMIT_MS = 2000 // for each live update
let asha
let ravi
let live
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
})
after(stopTests)

// --- Tools ---

const clients = []
afterEach(() => { for (const socket of clients.splice(0)) socket.disconnect() })
function connect(token) {
  const socket = connectTo(getAddress(), { auth: { token }, forceNew: true, reconnectionDelay: 200, reconnectionDelayMax: 500 })
  clients.push(socket)
  return socket
}
const next = (socket, event, ms = 5000) => withTimeout(new Promise((resolve) => { socket.once(event, resolve) }), ms)
const join = (socket, eventId) =>
  withTimeout(new Promise((resolve) => { socket.emit('event:join', { eventId }, resolve) }), 5000)

async function waitFor(check, ms = LIMIT_MS) {
  const end = Date.now() + ms
  while (!check()) {
    assert.ok(Date.now() < end, `nothing happened within ${ms} ms`)
    await wait(5)
  }
}
const setStatus = (seatId, status) => Seat.updateOne({ _id: seatId }, { status })
const holdLonger = (seatId) => Seat.updateOne({ _id: seatId }, { holdExpiresAt: new Date(Date.now() + 60_000) })
const hold = (seatId, user) => send('POST', `/seats/${seatId}/hold`, { token: user.token })
const tokenFor = (user, expiresIn) => jwt.sign({ role: 'customer' }, config.jwtSecret, { subject: user.id, expiresIn })

// Stands in for Socket.IO: remembers what was sent, and when connections were dropped
function fakeIo() {
  const log = []
  const socket = { conn: { close: () => log.push('dropped') } }
  return {
    log,
    to: (room) => ({ emit: (event, payload) => log.push({ room, event, payload }) }),
    of: () => ({ sockets: new Map([['one', socket]]) }),
  }
}

// --- The change stream alone. Only one can run, so these come before the live server. ---

test('the stream is ready while no seat changes, and gets a change made right after', async (t) => {
  const [[seatId]] = await makeEvents(1)
  const eventId = await eventOf(seatId)
  const io = fakeIo()
  const start = performance.now()
  const stop = await watchSeats(io)
  try {
    const ms = performance.now() - start
    t.diagnostic(`Measured: ready after ${Math.round(ms)} ms, with no seat changing`)
    assert.ok(ms < 5000)
    assert.deepEqual(io.log, [])

    await setStatus(seatId, 'held')
    await waitFor(() => io.log.length > 0)
    assert.deepEqual(io.log, [{ room: `event:${eventId}`, event: 'seat:update', payload: { eventId, seatNo: 'A1', status: 'held' } }])
    await assert.rejects(watchSeats(io), /already being watched/) // never a second loop
  } finally {
    await stop()
  }
})

test('if the port is in use, the change stream is stopped again', async () => {
  const { port } = new URL(getAddress()) // the plain test server already uses it
  await assert.rejects(startServer(Number(port)), { code: 'EADDRINUSE' })
  const stop = await watchSeats(fakeIo()) // would be refused if the old loop still ran
  await stop()
})

test('after an error the stream continues, and a change made during the break arrives', async (t) => {
  const printed = t.mock.method(console, 'error', () => {})
  const [[first], [second]] = await makeEvents(2)
  const io = fakeIo()
  const tokens = []
  let current
  const stop = await watchSeats(io, (token) => {
    tokens.push(token)
    current = openStream(token)
    return current
  })
  try {
    await setStatus(first, 'held')
    await waitFor(() => io.log.length === 1)
    t.mock.method(current, 'tryNext', async () => { throw new Error('made to fail by the test') })
    await waitFor(() => printed.mock.callCount() > 0, 5000)
    await setStatus(second, 'held') // nobody is watching now
    await waitFor(() => io.log.length === 2, 5000)
    assert.equal(io.log[1].payload?.eventId, await eventOf(second)) // and nobody was dropped
    assert.equal(tokens.length, 2)
    assert.ok(tokens[1], 'it should continue from the last change')
  } finally {
    await stop()
  }
})

const seatChange = { _id: 'token 1', fullDocument: { eventId: 'e1', seatNo: 'A1' }, updateDescription: { updatedFields: { status: 'held' } } }
const CASES = [
  { name: 'the token is no longer valid', firstReply: seatChange, code: 286 },
  { name: 'no change was sent yet', firstReply: null, code: 1 },
]
for (const { name, firstReply, code } of CASES) {
  test(`if ${name}, a new stream opens first and then clients are dropped once`, async (t) => {
    t.mock.method(console, 'error', () => {})
    const io = fakeIo()
    const tokens = []
    const stop = await watchSeats(io, (token) => {
      tokens.push(token)
      const isFirst = tokens.length === 1
      let calls = 0
      return {
        async tryNext() {
          await wait(20)
          calls++
          if (isFirst && calls === 1) return firstReply
          if (isFirst) throw Object.assign(new Error('made to fail by the test'), { code })
          if (calls === 1) io.log.push('new stream open')
          return null
        },
        close: async () => {},
      }
    })
    try {
      await waitFor(() => io.log.includes('dropped'), 5000)
      await wait(100)
      assert.deepEqual(tokens, [undefined, undefined])
      assert.deepEqual(io.log.filter((entry) => typeof entry === 'string'), ['new stream open', 'dropped'])
    } finally {
      await stop()
    }
  })
}

test('clients are dropped once per recovery of Redis, and not on the first start', () => {
  const client = new EventEmitter()
  let drops = 0
  onRecovery(client, () => { drops++ })
  client.emit('reconnecting') // the very first connection needed two tries
  client.emit('ready')
  assert.equal(drops, 0)
  for (const event of ['reconnecting', 'reconnecting', 'reconnecting', 'ready']) client.emit(event)
  assert.equal(drops, 1)
  client.emit('ready')
  assert.equal(drops, 1)
})

// --- The whole live server ---

test('the live server starts', async () => { live = await listenLive() })

test('a missing, invalid or expired token is refused, and the client does not try again', async () => {
  for (const token of [undefined, 'nonsense', tokenFor(asha, -10)]) {
    const socket = connect(token)
    let tries = 0
    socket.on('connect_error', () => { tries++ })
    const err = await next(socket, 'connect_error')
    assert.equal(err.data.code, 'UNAUTHENTICATED')
    assert.equal(socket.active, false) // Socket.IO has given up
    await wait(1000)
    assert.equal(tries, 1)
  }
})

test('the connection is cut when its token expires, and then refused', async () => {
  const token = tokenFor(asha, 3)
  const end = jwt.decode(token).exp * 1000
  const socket = connect(token)
  await next(socket, 'connect')
  const refused = next(socket, 'connect_error', 8000)
  await next(socket, 'disconnect')
  assert.ok(Date.now() >= end - 50, 'it was cut too early')
  assert.ok(Date.now() <= end + 1000, 'it was cut too late')
  assert.equal((await refused).data.code, 'UNAUTHENTICATED')
  assert.equal(socket.active, false)
})

test('the expiry timer is cleared when a client leaves', async (t) => {
  const token = tokenFor(asha, 3)
  const socket = connect(token)
  await next(socket, 'connect')
  const onServer = live.io.of('/').sockets.get(socket.id)
  const close = t.mock.method(onServer.conn, 'close')
  socket.disconnect()
  await waitFor(() => onServer.disconnected)
  await wait(200)
  const calls = close.mock.callCount()
  await wait(jwt.decode(token).exp * 1000 - Date.now() + 500)
  assert.equal(close.mock.callCount(), calls)
})

test('a user gets their own messages as soon as they are connected', async () => {
  const mine = connect(asha.token)
  const theirs = connect(ravi.token)
  await Promise.all([next(mine, 'connect'), next(theirs, 'connect')])
  let leaked = 0
  theirs.on('queue:admitted', () => { leaked++ })
  const message = next(mine, 'queue:admitted')
  live.io.to(`user:${asha.id}`).emit('queue:admitted', { eventId: 'e1' })
  assert.deepEqual(await message, { eventId: 'e1' })
  await wait(200)
  assert.equal(leaked, 0)
})

test('event:join gives every answer, and only admitted users get updates', async (t) => {
  const [[seatId]] = await makeEvents(1, 1, [asha])
  const eventId = await eventOf(seatId)
  const inside = connect(asha.token)
  const outside = connect(ravi.token)
  await Promise.all([next(inside, 'connect'), next(outside, 'connect')])

  // Asking for no answer, or sending nonsense, must not stop the server
  inside.emit('event:join')
  inside.emit('event:join', null, 'not a function')

  assert.deepEqual(await join(inside, eventId), { ok: true })
  assert.deepEqual(await join(outside, eventId), { ok: false, code: 'NOT_ADMITTED' })
  for (const id of [undefined, 'not-an-id', { $ne: null }, 'aaaaaaaaaaaaaaaaaaaaaaaa']) {
    assert.deepEqual(await join(inside, id), { ok: false, code: 'NOT_FOUND' })
  }

  let leaked = 0
  outside.on('seat:update', () => { leaked++ })
  const update = next(inside, 'seat:update')
  assert.equal((await hold(seatId, asha)).status, 200)
  assert.deepEqual(await update, { eventId, seatNo: 'A1', status: 'held' }) // no holdBy, nothing else
  await wait(200)
  assert.equal(leaked, 0)

  t.mock.method(console, 'error', () => {})
  t.mock.method(redis, 'exists', () => new Promise(() => {})) // Redis never answers
  const start = performance.now()
  assert.deepEqual(await join(inside, eventId), { ok: false, code: 'SERVER_ERROR' })
  assert.ok(performance.now() - start < 3500)
})

test('a page gets nothing about other events', async () => {
  const [[here], [elsewhere]] = await makeEvents(2, 1, [asha, ravi])
  const watcher = connect(ravi.token)
  await next(watcher, 'connect')
  await join(watcher, await eventOf(here))
  const seen = []
  watcher.on('seat:update', ({ eventId }) => seen.push(eventId))
  assert.equal((await hold(elsewhere, asha)).status, 200)
  assert.equal((await hold(here, asha)).status, 200)
  await waitFor(() => seen.length > 0)
  assert.deepEqual(seen, [await eventOf(here)]) // the other change came first, and was not sent
})

test('30 holds each reach a second window in time, and then a booking', async (t) => {
  const events = await makeEvents(30, 1, [asha, ravi])
  const watcher = connect(ravi.token)
  await next(watcher, 'connect')
  const arrived = new Map() // "event status" -> when
  watcher.on('seat:update', ({ eventId, status }) => arrived.set(`${eventId} ${status}`, performance.now()))

  const times = [] // Infinity = timed out, so it counts as slower than everything else
  const statuses = []
  for (const [seatId] of events) {
    const eventId = await eventOf(seatId)
    assert.deepEqual(await join(watcher, eventId), { ok: true })
    const sent = performance.now() // before the request, so its own time counts too
    const request = hold(seatId, asha)
    while (!arrived.has(`${eventId} held`) && performance.now() < sent + LIMIT_MS) await wait(2)
    const ms = (arrived.get(`${eventId} held`) ?? Infinity) - sent
    times.push(ms <= LIMIT_MS ? ms : Infinity)
    statuses.push((await request).status)
  }

  times.sort((a, b) => a - b)
  const timeOf = (share) => times[Math.ceil(share * times.length) - 1]
  const show = (ms) => (ms === Infinity ? `over ${LIMIT_MS}` : Math.round(ms))
  const timedOut = times.filter((ms) => ms === Infinity).length
  t.diagnostic(`Measured: sent ${times.length}, received ${times.length - timedOut}, timed out ${timedOut}, ` +
    `median ${show(timeOf(0.5))} ms, 95th percentile ${show(timeOf(0.95))} ms, slowest ${show(timeOf(1))} ms`)
  assert.ok(statuses.every((status) => status === 200))
  assert.equal(timedOut, 0)
  assert.ok(timeOf(0.5) <= 1000, 'the median should be within about a second')

  const [seatId] = events[0]
  const eventId = await eventOf(seatId)
  await holdLonger(seatId) // the 30 rounds can take longer than its 10 seconds
  const body = { seatId, idempotencyKey: 'live', payOk: true }
  assert.equal((await send('POST', '/bookings', { token: asha.token, body })).status, 201)
  await waitFor(() => arrived.has(`${eventId} booked`))
})

test('dropped clients reconnect by themselves', async () => {
  const socket = connect(asha.token)
  await next(socket, 'connect')
  const back = next(socket, 'disconnect').then(() => next(socket, 'connect'))
  dropConnections(live.io)
  await back
})

test('a seat that changed while the server was down is right after the restart', async () => {
  const [[seatId]] = await makeEvents(1, 1, [asha])
  const eventId = await eventOf(seatId)
  // Does what the seat page does: join on every connection, then load
  let seats = null
  const page = connect(asha.token)
  page.on('connect', async () => {
    const answer = await join(page, eventId)
    if (answer.ok) seats = (await send('GET', `/events/${eventId}/seats`, { token: asha.token })).data
  })
  await waitFor(() => seats, 5000)
  assert.equal(seats[0].status, 'available')

  const { port } = live
  await live.stop()
  seats = null
  await Seat.updateOne({ _id: seatId }, { status: 'held', holdBy: ravi.id, holdExpiresAt: new Date(Date.now() + 60_000) })
  live = await listenLive(port)

  await waitFor(() => seats, 10_000) // it came back, joined and loaded without our help
  assert.equal(seats[0].status, 'held')
  const update = next(page, 'seat:update', LIMIT_MS)
  assert.equal((await send('POST', `/seats/${seatId}/release`, { token: ravi.token })).status, 200)
  assert.deepEqual(await update, { eventId, seatNo: 'A1', status: 'available' }) // and live updates work again
})
