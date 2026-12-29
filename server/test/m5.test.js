// M5 is done when, with HOLD_SECONDS=10, an unpaid hold is free within about 2 s of
// its end and another user can hold the seat. test.env sets the 10 seconds.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { expireHold, makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Seat } from '../src/models/Seat.js'
import { repeat } from '../src/repeat.js'
import { startSweeper, sweep } from '../src/services/sweeper.js'

let asha
let ravi
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
})
after(stopTests)

const hold = (seatId, user) => send('POST', `/seats/${seatId}/hold`, { token: user.token })
const actions = async (seatId) =>
  (await AuditLog.find({ seatId }).sort({ _id: 1 })).map((entry) => [entry.action, String(entry.userId)])

test('the sweeper frees a real 10-second hold in time', async (t) => {
  const [[seatId]] = await makeEvents(1, 1, [asha, ravi])
  const { data } = await hold(seatId, asha)
  const end = Date.parse(data.holdExpiresAt)
  assert.ok(Math.abs(end - Date.now() - 10_000) < 2000, 'the hold should last 10 seconds')

  const timer = startSweeper()
  try {
    // Look at the seat until it is free, or until 5 s after the end
    let freeAt = null
    while (!freeAt && Date.now() < end + 5000) {
      if ((await Seat.findById(seatId)).status === 'available') freeAt = Date.now()
      else await wait(100)
    }
    assert.ok(freeAt, 'the seat was not freed within 5 s')
    t.diagnostic(`Measured: seen free ${freeAt - end} ms after the hold ended`)
    assert.ok(freeAt >= end, 'the seat was freed too early')
    assert.ok(freeAt - end <= 2000, 'the seat was freed too late')
    assert.equal((await hold(seatId, ravi)).status, 200)
  } finally {
    clearInterval(timer)
  }
  await wait(500) // the audit entry is written just after the seat is freed
  assert.deepEqual((await actions(seatId)).toSorted(), [['EXPIRED', asha.id], ['HELD', asha.id], ['HELD', ravi.id]].toSorted())
})

test('without the sweeper, an expired hold can still be taken over', async () => {
  const [[seatId]] = await makeEvents(1, 1, [asha, ravi])
  await hold(seatId, asha)
  assert.equal((await hold(seatId, ravi)).status, 409) // not expired yet
  await expireHold(seatId)
  assert.equal((await hold(seatId, ravi)).status, 200)
  assert.deepEqual(await actions(seatId), [['HELD', asha.id], ['EXPIRED', asha.id], ['HELD', ravi.id]])
})

test('your own expired hold does not block you', async () => {
  const [[first, second]] = await makeEvents(1, 2, [asha])
  await hold(first, asha)
  await expireHold(first)
  assert.equal((await hold(second, asha)).status, 200)
  assert.equal((await Seat.findById(first)).status, 'available')
  assert.deepEqual(await actions(first), [['HELD', asha.id], ['EXPIRED', asha.id]])
})

test('a sweep frees only expired holds', async () => {
  const [[expired], [active]] = await makeEvents(2, 1, [asha])
  await hold(expired, asha)
  await hold(active, asha)
  await expireHold(expired)
  await sweep()
  const seat = await Seat.findById(expired)
  assert.deepEqual([seat.status, seat.holdBy, seat.holdExpiresAt], ['available', null, null])
  assert.equal((await Seat.findById(active)).status, 'held')
})

test('a repeated job never overlaps itself and survives a failed run', async (t) => {
  t.mock.method(console, 'error', () => {}) // the failure below is on purpose
  let runs = 0
  let active = 0
  let mostActive = 0
  const timer = repeat('Test job', 10, async () => {
    runs++
    active++
    mostActive = Math.max(mostActive, active)
    await wait(50) // much longer than the 10 ms between turns
    active--
    if (runs === 1) throw new Error('made to fail by the test')
  })
  await wait(500)
  clearInterval(timer)
  assert.ok(runs >= 2, 'it stopped after the failed run')
  assert.equal(mostActive, 1)
})
