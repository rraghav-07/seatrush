// M4 is done when, in 100 rounds of two parallel holds, exactly one gets 200 and the other 409.
import assert from 'node:assert/strict'
import { after, before, mock, test } from 'node:test'
import { makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Seat } from '../src/models/Seat.js'

let asha
let ravi
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
})
after(stopTests)

const hold = (seatId, user) => send('POST', `/seats/${seatId}/hold`, { token: user?.token })
const release = (seatId, user) => send('POST', `/seats/${seatId}/release`, { token: user.token })
function assertError({ status, data }, expectedStatus, code) {
  assert.equal(status, expectedStatus)
  assert.equal(data.error.code, code)
}

test('100 rounds: two users, one seat, exactly one winner', async (t) => {
  const events = await makeEvents(100, 1, [asha, ravi])
  for (const [seatId] of events) {
    const replies = await Promise.all([hold(seatId, asha), hold(seatId, ravi)])
    const winner = replies.findIndex(({ status }) => status === 200)
    assert.notEqual(winner, -1, 'nobody got the seat')
    assertError(replies[1 - winner], 409, 'SEAT_UNAVAILABLE')
    // The database agrees with the replies
    const seat = await Seat.findById(seatId)
    assert.equal(String(seat.holdBy), [asha, ravi][winner].id)
    assert.equal(seat.holdExpiresAt.toISOString(), replies[winner].data.holdExpiresAt)
  }
  t.diagnostic(`Measured: ${events.length} rounds, each with one 200 and one 409`)
})

test('20 rounds: one user, two seats at once, only one hold', async () => {
  for (const seatIds of await makeEvents(20, 2, [asha])) {
    const replies = await Promise.all(seatIds.map((seatId) => hold(seatId, asha)))
    const winner = replies.findIndex(({ status }) => status === 200)
    assert.notEqual(winner, -1, 'no seat was held')
    assertError(replies[1 - winner], 409, 'HOLD_LIMIT')
    assert.equal(await Seat.countDocuments({ _id: { $in: seatIds }, status: 'held' }), 1)
  }
})

test('HOLD_LIMIT names the seat you hold, also if you ask for the same one again', async () => {
  const [[first, second]] = await makeEvents(1, 2, [asha])
  assert.equal((await hold(first, asha)).data.seatNo, 'A1')
  for (const seatId of [first, second]) {
    const reply = await hold(seatId, asha)
    assertError(reply, 409, 'HOLD_LIMIT')
    assert.match(reply.data.error.message, /seat A1/)
  }
})

test('only the holder can release a seat, and then it is free', async () => {
  const [[seatId]] = await makeEvents(1, 1, [asha, ravi])
  await hold(seatId, asha)
  assertError(await release(seatId, ravi), 409, 'NOT_HOLDER')
  assert.deepEqual(await release(seatId, asha), { status: 200, data: { released: true } })
  assertError(await release(seatId, asha), 409, 'NOT_HOLDER')
  assert.equal((await hold(seatId, ravi)).status, 200)

  const entries = await AuditLog.find({ seatId }).sort({ _id: 1 })
  assert.deepEqual(entries.map((entry) => [entry.action, String(entry.userId)]),
    [['HELD', asha.id], ['RELEASED', asha.id], ['HELD', ravi.id]])
})

test('unknown seats, guests and other roles are refused', async () => {
  const [[seatId]] = await makeEvents(1)
  assertError(await hold('not-an-id', asha), 404, 'NOT_FOUND')
  assertError(await hold('aaaaaaaaaaaaaaaaaaaaaaaa', asha), 404, 'NOT_FOUND')
  assertError(await release('aaaaaaaaaaaaaaaaaaaaaaaa', asha), 404, 'NOT_FOUND')
  assertError(await hold(seatId), 401, 'UNAUTHENTICATED')
  assertError(await hold(seatId, await makeUser('organiser')), 403, 'FORBIDDEN')
})

test('a hold still counts if its audit entry cannot be written', async () => {
  const [[seatId]] = await makeEvents(1, 1, [asha])
  const broken = mock.method(AuditLog, 'insertMany', async () => { throw new Error('made to fail by the test') })
  const quiet = mock.method(console, 'error', () => {})
  try {
    assert.equal((await hold(seatId, asha)).status, 200)
    assert.equal(broken.mock.callCount(), 1)
  } finally {
    broken.mock.restore()
    quiet.mock.restore()
  }
  assert.equal((await Seat.findById(seatId)).status, 'held')
})
