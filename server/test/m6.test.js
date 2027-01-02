// M6 is done when an expired hold gives HOLD_EXPIRED, another user's hold gives NOT_HOLDER,
// the same key gives the same booking, and booking, payment and log exist together or not at all.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, mock, test } from 'node:test'
import { expireHold, makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Booking } from '../src/models/Booking.js'
import { Payment } from '../src/models/Payment.js'
import { Seat } from '../src/models/Seat.js'
import { sweep } from '../src/services/sweeper.js'

let asha
let ravi
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
})
after(stopTests)

const pay = (user, seatId, idempotencyKey = randomUUID(), payOk = true) =>
  send('POST', '/bookings', { token: user.token, body: { seatId, idempotencyKey, payOk } })

// Makes a new event with one seat, lets the user in and holds the seat
async function heldSeat(user) {
  const [[seatId]] = await makeEvents(1, 1, [user])
  assert.equal((await send('POST', `/seats/${seatId}/hold`, { token: user.token })).status, 200)
  return seatId
}
function assertError({ status, data }, expectedStatus, code) {
  assert.equal(status, expectedStatus)
  assert.equal(data.error.code, code)
}
const totals = async () => ({ bookings: await Booking.countDocuments(), payments: await Payment.countDocuments() })

test('paying books the seat, with one booking, payment and log entry', async () => {
  const seatId = await heldSeat(asha)
  const { status, data } = await pay(asha, seatId)
  assert.equal(status, 201)
  assert.deepEqual(Object.keys(data).sort(), ['createdAt', 'event', 'id', 'seat', 'status'])
  assert.deepEqual(Object.keys(data.event).sort(), ['id', 'photo', 'startsAt', 'title', 'type', 'venue'])
  assert.deepEqual(data.seat, { seatNo: 'A1', category: 'Only', price: 100 })
  assert.equal(data.status, 'confirmed')

  const seat = await Seat.findById(seatId)
  assert.deepEqual([seat.status, String(seat.bookingId), seat.holdBy], ['booked', data.id, null])
  const payments = await Payment.find({ bookingId: data.id })
  assert.deepEqual(payments.map((p) => [p.amount, p.status]), [[100, 'mock-paid']])
  assert.equal(await AuditLog.countDocuments({ seatId, action: 'BOOKED', bookingId: data.id }), 1)
})

test('an expired hold gives HOLD_EXPIRED, before and after the sweeper', async () => {
  // Two seats in two events, because the first refused payment already frees its seat
  const unswept = await heldSeat(asha)
  const swept = await heldSeat(asha)
  const before = await totals()
  const assertFreedOnce = async (seatId) => {
    const seat = await Seat.findById(seatId)
    assert.deepEqual([seat.status, seat.holdBy, seat.holdExpiresAt], ['available', null, null])
    const expired = await AuditLog.find({ seatId, action: 'EXPIRED' })
    assert.deepEqual(expired.map((entry) => String(entry.userId)), [asha.id]) // exactly one
  }

  // Without the sweeper: the refused payment frees the seat
  await expireHold(unswept)
  assertError(await pay(asha, unswept), 409, 'HOLD_EXPIRED')
  await assertFreedOnce(unswept)

  // With the sweeper: it frees the seat before anyone pays
  await expireHold(swept)
  assert.equal((await Seat.findById(swept)).status, 'held')
  await sweep()
  await assertFreedOnce(swept)
  assertError(await pay(asha, swept), 409, 'HOLD_EXPIRED')

  for (const seatId of [unswept, swept]) {
    await assertFreedOnce(seatId) // still exactly one entry
    assert.equal(await Booking.countDocuments({ seatId }), 0)
  }
  assert.deepEqual(await totals(), before) // no payment either
})

test("another user's hold or booking gives NOT_HOLDER", async () => {
  const seatId = await heldSeat(asha)
  assertError(await pay(ravi, seatId), 409, 'NOT_HOLDER')
  await pay(asha, seatId)
  const before = await totals()
  assertError(await pay(ravi, seatId), 409, 'NOT_HOLDER')
  assert.deepEqual(await totals(), before)
})

test('the same key again returns the same booking', async () => {
  const seatId = await heldSeat(asha)
  const key = randomUUID()
  const first = await pay(asha, seatId, key)
  const before = await totals()
  const second = await pay(asha, seatId, key)
  assert.deepEqual([first.status, second.status], [201, 200])
  assert.deepEqual(second.data, first.data)
  assert.deepEqual(await totals(), before)
})

test('20 rounds: the same key twice at once makes one booking', async () => {
  for (let round = 0; round < 20; round++) {
    const seatId = await heldSeat(asha)
    const key = randomUUID()
    const before = await totals()
    const replies = await Promise.all([pay(asha, seatId, key), pay(asha, seatId, key)])
    assert.deepEqual(replies.map(({ status }) => status).toSorted(), [200, 201])
    assert.equal(replies[0].data.id, replies[1].data.id)
    assert.deepEqual(await totals(), { bookings: before.bookings + 1, payments: before.payments + 1 })
  }
})

test('two users may use the same key', async () => {
  const key = randomUUID()
  const first = await pay(asha, await heldSeat(asha), key)
  const second = await pay(ravi, await heldSeat(ravi), key)
  assert.deepEqual([first.status, second.status], [201, 201])
  assert.notEqual(first.data.id, second.data.id)
})

test('a new key for a seat you already booked returns that booking', async () => {
  const seatId = await heldSeat(asha)
  const first = await pay(asha, seatId)
  const before = await totals()
  const again = await pay(asha, seatId) // e.g. the reply was lost and the page was refreshed
  assert.equal(again.status, 200)
  assert.deepEqual(again.data, first.data)
  assertError(await pay(asha, seatId, randomUUID(), false), 409, 'NOT_HOLDER') // a failed payment changes nothing
  assertError(await pay(ravi, seatId), 409, 'NOT_HOLDER')
  assert.deepEqual(await totals(), before)
  assert.equal((await Seat.findById(seatId)).status, 'booked')
})

test('two different keys at once make one booking', async () => {
  const seatId = await heldSeat(asha)
  const before = await totals()
  const replies = await Promise.all([pay(asha, seatId), pay(asha, seatId)])
  assert.deepEqual(replies.map(({ status }) => status).toSorted(), [200, 201])
  assert.equal(replies[0].data.id, replies[1].data.id)
  assert.deepEqual(await totals(), { bookings: before.bookings + 1, payments: before.payments + 1 })
})

test('a failed payment frees the seat', async () => {
  const seatId = await heldSeat(asha)
  const before = await totals()
  assert.deepEqual(await pay(asha, seatId, randomUUID(), false), { status: 200, data: { released: true } })
  assert.equal((await Seat.findById(seatId)).status, 'available')
  assert.deepEqual(await totals(), { bookings: before.bookings, payments: before.payments + 1 })
  const last = await Payment.findOne().sort({ _id: -1 })
  assert.deepEqual([last.status, last.amount, last.bookingId], ['mock-failed', 100, null])
  assert.equal(await AuditLog.countDocuments({ seatId, action: 'PAYMENT_FAILED' }), 1)
})

test('if the audit entry fails, nothing is saved, and trying again works', async () => {
  const seatId = await heldSeat(asha)
  const key = randomUUID()
  const before = await totals()
  // The audit entry is the last of the four writes, so the other three must be undone
  const broken = mock.method(AuditLog, 'create', async () => { throw new Error('made to fail by the test') })
  const quiet = mock.method(console, 'error', () => {})
  try {
    for (const payOk of [true, false]) assertError(await pay(asha, seatId, key, payOk), 500, 'SERVER_ERROR')
    assert.equal(broken.mock.callCount(), 2)
  } finally {
    broken.mock.restore()
    quiet.mock.restore()
  }
  assert.deepEqual(await totals(), before)
  const seat = await Seat.findById(seatId)
  assert.deepEqual([seat.status, String(seat.holdBy)], ['held', asha.id])
  assert.equal((await pay(asha, seatId, key)).status, 201)
})

test('my bookings lists only my own, newest first', async () => {
  const meera = await makeUser('customer')
  const ids = []
  for (let i = 0; i < 3; i++) ids.push((await pay(meera, await heldSeat(meera))).data.id)
  const { status, data } = await send('GET', '/bookings/me', { token: meera.token })
  assert.equal(status, 200)
  assert.deepEqual(data.map((booking) => booking.id), ids.toReversed())
  assert.equal(data[0].seat.seatNo, 'A1')
})

test('bad requests are refused', async () => {
  const seatId = await heldSeat(asha)
  const good = { seatId, idempotencyKey: 'key', payOk: true }
  const bad = [undefined, {}, { ...good, payOk: 'yes' }, { ...good, idempotencyKey: '' }, { ...good, idempotencyKey: { $ne: '' } }]
  for (const body of bad) assertError(await send('POST', '/bookings', { token: asha.token, body }), 400, 'VALIDATION')
  assertError(await pay(asha, 'not-an-id'), 404, 'NOT_FOUND')
  assertError(await pay(asha, 'aaaaaaaaaaaaaaaaaaaaaaaa'), 404, 'NOT_FOUND')
  assertError(await send('POST', '/bookings', { body: good }), 401, 'UNAUTHENTICATED')
  assertError(await pay(await makeUser('organiser'), seatId), 403, 'FORBIDDEN')
})
