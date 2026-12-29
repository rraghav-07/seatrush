// M3 is done when two parallel naive requests for one seat both succeed: a double hold.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { listen, makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'

const ROUNDS = 20
let asha
let ravi
before(async () => {
  await startTests()
  asha = await makeUser('customer')
  ravi = await makeUser('customer')
})
after(stopTests)

const naive = (seatId, user) => send('POST', `/naive/seats/${seatId}/hold`, { token: user.token })

test('the naive routes are off by default', async () => {
  const [[seatId]] = await makeEvents(1)
  assert.equal((await naive(seatId, asha)).status, 404)
})

test('two parallel naive holds can both succeed', async (t) => {
  await listen({ naive: true })
  let doubleHolds = 0
  for (const [seatId] of await makeEvents(ROUNDS, 1, [asha, ravi])) {
    const replies = await Promise.all([naive(seatId, asha), naive(seatId, ravi)])
    // A round that shows no bug must be a normal refusal, nothing else
    for (const { status, data } of replies) if (status !== 200) assert.equal(data.error.code, 'SEAT_UNAVAILABLE')
    if (replies.every(({ status }) => status === 200)) doubleHolds++
  }
  t.diagnostic(`Measured: ${doubleHolds} double holds in ${ROUNDS} rounds`)
  assert.ok(doubleHolds > 0, 'The bug did not show in this run')
})

test('one after the other, the second naive hold is refused', async () => {
  const [[seatId]] = await makeEvents(1, 1, [asha, ravi])
  assert.equal((await naive(seatId, asha)).status, 200)
  const { status, data } = await naive(seatId, ravi)
  assert.equal(status, 409)
  assert.equal(data.error.code, 'SEAT_UNAVAILABLE')
})

test('a second seat in the same event gives HOLD_LIMIT, not a 500', async () => {
  const [[first, second]] = await makeEvents(1, 2, [asha])
  assert.equal((await naive(first, asha)).status, 200)
  const { status, data } = await naive(second, asha)
  assert.equal(status, 409)
  assert.equal(data.error.code, 'HOLD_LIMIT')
})
