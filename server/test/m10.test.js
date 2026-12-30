// M10 is done when the sales numbers match the real seats, everyone sees only what their
// role allows, and no password hash ever leaves the server.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import mongoose from 'mongoose'
import { expireHold, makeUser, send, startTests, stopTests } from './helpers.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Booking } from '../src/models/Booking.js'
import { Payment } from '../src/models/Payment.js'
import { Seat } from '../src/models/Seat.js'
import { User } from '../src/models/User.js'
import { sweep } from '../src/services/sweeper.js'
import { letIn } from '../src/services/waitingRoom.js'

let asha
let ravi
let organiser
let admin
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
  organiser = await makeUser('organiser')
  admin = await makeUser('admin')
  await User.updateOne({ _id: asha.id }, { name: 'Asha' })
  await User.updateOne({ _id: ravi.id }, { name: 'Ravi' })
})
after(stopTests)

// --- Tools ---

const PRICES = { A: 1500, B: 800 }

// An event with 6 seats, A1 to A3 and B1 to B3. Returns its id.
async function newEvent(owner, daysAhead = 1) {
  const body = {
    title: 'Sales test', type: 'Test', venue: 'Test hall', startsAt: new Date(Date.now() + daysAhead * 86_400_000),
    layout: { rows: 2, seatsPerRow: 3, categories: [
      { name: 'Gold', price: PRICES.A, rows: ['A'] }, { name: 'Silver', price: PRICES.B, rows: ['B'] },
    ] },
  }
  const { status, data } = await send('POST', '/events', { token: owner.token, body })
  assert.equal(status, 201)
  return data.id
}

// Makes an event and uses it: 2 seats booked, 1 held, 3 free again
async function sellSome() {
  const eventId = await newEvent(organiser)
  await letIn(eventId, [asha.id, ravi.id])
  const idOf = Object.fromEntries((await Seat.find({ eventId })).map((seat) => [seat.seatNo, seat.id]))
  const hold = async (user, seatNo) =>
    assert.equal((await send('POST', `/seats/${idOf[seatNo]}/hold`, { token: user.token })).status, 200)
  const pay = async (seatNo, payOk, status) => {
    const body = { seatId: idOf[seatNo], idempotencyKey: randomUUID(), payOk }
    assert.equal((await send('POST', '/bookings', { token: asha.token, body })).status, status)
  }

  await hold(asha, 'A1')
  await pay('A1', true, 201)
  await hold(asha, 'B1')
  await pay('B1', true, 201)
  await hold(asha, 'B2')
  await pay('B2', false, 200) // the payment fails
  await hold(asha, 'B3')
  assert.equal((await send('POST', `/seats/${idOf.B3}/release`, { token: asha.token })).status, 200)
  await hold(asha, 'A3')
  await expireHold(idOf.A3)
  await sweep()
  await hold(ravi, 'A2') // stays held
  return eventId
}
const sales = async (eventId) =>
  (await send('GET', `/organiser/events/${eventId}/analytics`, { token: organiser.token })).data

// --- Who can see what ---

test('an organiser gets only their own events and an admin gets all, by date', async () => {
  const one = await makeUser('organiser')
  const two = await makeUser('organiser')
  const later = await newEvent(one, 9)
  const theirs = await newEvent(two, 5)
  const sooner = await newEvent(one, 3)
  const idsFor = async ({ token }) => (await send('GET', '/organiser/events', { token })).data.map((event) => event.id)
  assert.deepEqual(await idsFor(one), [sooner, later])
  assert.deepEqual(await idsFor(two), [theirs])
  const all = await idsFor(admin)
  assert.deepEqual(all.filter((id) => [later, theirs, sooner].includes(id)), [sooner, theirs, later])
})

test('every role gets exactly what it may see', async () => {
  const other = await makeUser('organiser')
  const callers = [{}, asha, organiser, other, admin] // {} = not logged in
  const eventId = await newEvent(organiser)
  const table = {
    '/organiser/events': [401, 403, 200, 200, 200],
    [`/organiser/events/${eventId}/analytics`]: [401, 403, 200, 403, 200],
    '/organiser/events/aaaaaaaaaaaaaaaaaaaaaaaa/analytics': [401, 403, 404, 404, 404],
    '/organiser/events/not-an-id/analytics': [401, 403, 404, 404, 404],
    '/admin/audit': [401, 403, 403, 403, 200],
    '/admin/users': [401, 403, 403, 403, 200],
  }
  const CODES = { 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND' }
  for (const [path, expected] of Object.entries(table)) {
    for (const [i, { token }] of callers.entries()) {
      const { status, data } = await send('GET', path, { token })
      assert.equal(status, expected[i], `${path}, caller ${i}`)
      assert.equal(data.error?.code, CODES[status])
    }
  }
})

// --- Sales ---

test('a new event has only available seats', async () => {
  assert.deepEqual(await sales(await newEvent(organiser)), { available: 6, held: 0, booked: 0, bookedValue: 0 })
})

test('sales match the seats', async () => {
  const eventId = await sellSome()
  const result = await sales(eventId)
  assert.deepEqual(result, { available: 3, held: 1, booked: 2, bookedValue: 2300 }) // 1500 + 800, by hand

  // Counted again without the aggregation
  const seats = await Seat.find({ eventId })
  const withStatus = (status) => seats.filter((seat) => seat.status === status)
  assert.deepEqual(result, {
    available: withStatus('available').length,
    held: withStatus('held').length,
    booked: withStatus('booked').length,
    bookedValue: withStatus('booked').reduce((sum, seat) => sum + seat.price, 0),
  })
})

test('the paid payments of an event add up to its booked value', async () => {
  await sellSome() // another event, whose payments must not be counted
  const eventId = await sellSome()
  // A payment has no eventId. It belongs to an event through its booking.
  const bookings = await Booking.find({ eventId })
  const paid = await Payment.find({ bookingId: { $in: bookings.map((booking) => booking._id) }, status: 'mock-paid' })
  assert.equal(paid.length, 2)
  const total = paid.reduce((sum, payment) => sum + payment.amount, 0)
  assert.equal(total, 2300)
  assert.equal(total, (await sales(eventId)).bookedValue)
})

test('sales of one event do not change the numbers of another', async () => {
  const eventId = await newEvent(organiser)
  const before = await sales(eventId)
  await sellSome()
  assert.deepEqual(await sales(eventId), before)
})

// --- Audit log ---

test('the audit log shows every action, newest first, with names', async () => {
  const eventId = await sellSome()
  const seats = await Seat.find({ eventId })
  const { data } = await send('GET', '/admin/audit', { token: admin.token })
  // Only this event: the sweeper may just have freed old holds of the tests above
  const entries = data.filter((entry) => seats.some((seat) => seat.id === entry.seatId))

  assert.deepEqual(entries.map((entry) => [entry.action, entry.seatNo, entry.userName]).reverse(), [
    ['HELD', 'A1', 'Asha'], ['BOOKED', 'A1', 'Asha'],
    ['HELD', 'B1', 'Asha'], ['BOOKED', 'B1', 'Asha'],
    ['HELD', 'B2', 'Asha'], ['PAYMENT_FAILED', 'B2', 'Asha'],
    ['HELD', 'B3', 'Asha'], ['RELEASED', 'B3', 'Asha'],
    ['HELD', 'A3', 'Asha'], ['EXPIRED', 'A3', 'Asha'],
    ['HELD', 'A2', 'Ravi'],
  ])
  const FIELDS = ['action', 'at', 'bookingId', 'eventTitle', 'id', 'seatId', 'seatNo', 'userId', 'userName']
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(), FIELDS)
    assert.equal(entry.eventTitle, 'Sales test')
    assert.equal(entry.userId, entry.userName === 'Ravi' ? ravi.id : asha.id)
    assert.ok(Date.parse(entry.at) > 0)
    const seat = seats.find((one) => one.id === entry.seatId)
    assert.equal(entry.bookingId, entry.action === 'BOOKED' ? String(seat.bookingId) : null)
  }
})

test('the audit log stops at 500, also between entries with the same time', async () => {
  await AuditLog.deleteMany({}) // seatrush_test only: startTests has checked the database
  const seatId = new mongoose.Types.ObjectId()
  const sameTime = new Date('2026-01-01T10:00:00Z')
  const tied = [1, 2, 3, 4].map((n) => 'f'.repeat(23) + n) // higher than any normal id
  const newer = Array.from({ length: 498 }, (_, i) =>
    ({ _id: new mongoose.Types.ObjectId(), action: 'HELD', seatId, at: new Date(sameTime.getTime() + (i + 1) * 1000) }))
  // Saved in a mixed order, so the right result cannot be luck
  const mixed = [3, 1, 4, 2].map((n) => ({ _id: tied[n - 1], action: 'HELD', seatId, at: sameTime }))
  await AuditLog.insertMany([...mixed, ...newer])

  const { data } = await send('GET', '/admin/audit', { token: admin.token })
  const expected = [...newer.map((entry) => String(entry._id)).reverse(), tied[3], tied[2]]
  assert.deepEqual(data.map((entry) => entry.id), expected) // 498 newer ones, then 2 of the 4
  // This seat and user do not exist: still text to show, never null
  const { seatNo, eventTitle, userName } = data[0]
  assert.deepEqual([seatNo, eventTitle, userName], ['Unknown', 'Unknown event', 'Unknown user'])
})

// --- Users ---

test('the users list has five fields, and never a password hash', async () => {
  const { data } = await send('GET', '/admin/users', { token: admin.token })
  assert.equal(data.length, await User.countDocuments())
  for (const user of data) assert.deepEqual(Object.keys(user).sort(), ['createdAt', 'email', 'id', 'name', 'role'])
  const { name, role } = data.find((user) => user.id === asha.id)
  assert.deepEqual([name, role], ['Asha', 'customer'])

  const text = JSON.stringify(data)
  assert.ok(!text.includes('passwordHash'))
  for (const { passwordHash } of await User.find()) assert.ok(!text.includes(passwordHash))
})
