// A payment just as the hold ends. First exact tests, which pause Asha's payment on purpose,
// then 240 rounds in which everyone acts around the same moment.
// Runs only if MongoDB and Redis are on this computer: npm run test:race, or on GitHub.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, mock, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { makeUser, startTests, stopTests } from './helpers.js'
import {
  checkRounds, CLOSE_MS, countAll, countLostPayments, describeRound, findMisses, has, KINDS, pay, playRounds, prepare, raviActs,
  runSweep, startRaceServer, until, usesLocalDatabases,
} from '../loadtest/race.js'
import { config } from '../src/config.js'
import { AuditLog } from '../src/models/AuditLog.js'

const skip = usesLocalDatabases(config) ? false : 'needs local databases: run npm run load:db, then npm run test:race'

test('only databases on this computer count as local', () => {
  const isLocal = (mongoUri, host = '127.0.0.1') => usesLocalDatabases({ mongoUri, redis: { host } })
  assert.ok(isLocal('mongodb://127.0.0.1:27018/?replicaSet=rs-load'))
  assert.ok(isLocal('mongodb://localhost', 'localhost'))
  for (const uri of ['mongodb+srv://cloud.example', 'mongodb+srv://localhost', 'mongodb://127.0.0.1:27018,cloud.example/',
    'mongodb://localhost@cloud.example/', 'mongodb://localhost.cloud.example/', 'mongodb://cloud.example/127.0.0.1']) {
    assert.ok(!isLocal(uri), uri)
  }
  assert.ok(!isLocal('mongodb://127.0.0.1', 'cloud.example'))
})

describe('a payment just as the hold ends', { skip }, () => {
  let server
  let game
  let onBrokenStep = async () => {} // runs between the two steps of the broken version
  before(async () => {
    await startTests()
    server = await startRaceServer((userId) => onBrokenStep(userId))
    game = {
      address: server.address, version: 'safe', delays: { payment: [], hold: [] },
      asha: { ...await makeUser('customer'), name: 'Asha' },
      ravi: { ...await makeUser('customer'), name: 'Ravi' },
    }
  })
  after(async () => {
    server?.stop()
    await stopTests()
  })

  // --- Exact tests: Asha's payment passes its check in time, but is saved after the end ---

  // Two places to pause. Each returns a function that undoes it.
  // Safe version: before the last write of the transaction. log() uses insertMany, so nobody else is paused.
  function pauseSafe(stop) {
    const create = AuditLog.create.bind(AuditLog)
    const { mock: pause } = mock.method(AuditLog, 'create', async (...args) => {
      await stop()
      return create(...args)
    })
    return () => pause.restore()
  }
  // Broken version: between its two steps
  function pauseBroken(stop) {
    onBrokenStep = (userId) => (userId === game.asha.id ? stop() : undefined)
    return () => { onBrokenStep = async () => {} }
  }

  // Asha pays and is paused, the hold ends, and the rival starts. Asha continues when the rival
  // has answered or after 500 ms: a rival that waits for Asha would otherwise wait forever.
  async function playPaused(t, rival, { version = 'safe', key = randomUUID() } = {}) {
    const thisGame = { ...game, version }
    const [round] = await prepare(thisGame, 1, 'exact', 'exact test')
    let arrived
    let go
    const hasPaused = new Promise((resolve) => { arrived = resolve })
    const gate = new Promise((resolve) => { go = resolve })
    let isFirst = true
    const undo = (version === 'safe' ? pauseSafe : pauseBroken)(async () => {
      if (!isFirst) return // only Asha's first try waits
      isFirst = false
      arrived()
      await gate
    })
    const running = []
    try {
      const payment = pay(thisGame, round, game.asha, key)
      running.push(payment)
      await Promise.race([hasPaused, payment.then(() => { throw new Error('The payment was never paused.') })])
      await until(round.end + 20)
      const other = rival(thisGame, round)
      running.push(other)
      const first = await Promise.race([other.then(() => 'answered at once'), wait(500, 'waited for the payment')])
      t.diagnostic(`The rival ${first}`)
      go()
      await Promise.all(running)
    } finally {
      go() // also after a failure, so that nothing stays paused
      undo()
      await Promise.allSettled(running)
    }
    await checkRounds(thisGame, [round])
    return round
  }
  const assertRight = (round) => assert.ok(round.problems.length === 0, `\n${describeRound(round)}`)

  test('the sweeper does not free a seat while its payment is being saved', async (t) => {
    const round = await playPaused(t, runSweep)
    assertRight(round)
    assert.ok(round.ashaWon)
  })

  test('Ravi does not get a seat while its payment is being saved', async (t) => {
    const round = await playPaused(t, raviActs)
    assertRight(round)
    assert.ok(round.ashaWon)
  })

  for (const sameKey of [true, false]) {
    test(`a second click after the end, with ${sameKey ? 'the same key' : 'a new key'}, gets the booking of the first`, async (t) => {
      const key = randomUUID()
      const secondClick = (thisGame, same) => pay(thisGame, same, game.asha, sameKey ? key : randomUUID())
      const round = await playPaused(t, secondClick, { key })
      assertRight(round) // HOLD_EXPIRED and NOT_HOLDER are both wrong: the seat is booked for her
      assert.deepEqual(round.payments.map((reply) => reply.status).toSorted(), [200, 201])
    })
  }

  // --- The checks must find the bugs of the broken version ---

  test('broken version: the checks find a seat that was sold twice', async (t) => {
    const round = await playPaused(t, raviActs, { version: 'broken' })
    assert.ok(has(round, 'two-bookings'), `\n${describeRound(round)}`)
  })

  test('broken version: the checks find a seat that was taken from Ravi', async (t) => {
    const round = await playPaused(t, (thisGame, same) => raviActs(thisGame, same, { pays: false }), { version: 'broken' })
    assert.ok(has(round, 'taken-from-ravi'), `\n${describeRound(round)}`)
  })

  // --- 240 rounds: 60 of each kind, 4 at a time, all with the safe version ---

  const rounds = []
  const printAll = (t, failed) => { for (const round of failed) t.diagnostic(describeRound(round)) }

  test('240 rounds: only the known double-click bug may appear here', async (t) => {
    rounds.push(...await playRounds(game, 240))
    // The known bug needs a double click. The next test reports it.
    const isKnown = (round) => KINDS[round.kind].double && round.problems.every((problem) => problem.type === 'wrong-refusal')
    const failed = rounds.filter((round) => round.problems.length > 0 && !isKnown(round))
    printAll(t, failed)
    assert.equal(failed.length, 0, `NEW problem in ${failed.length} rounds, printed in full as "Group ..., round ..."`)
    assert.equal(await countLostPayments(), 0, 'NEW problem: a mock-paid payment without a booking')
  })

  test('240 rounds: a double click never says "refused" about a seat that is booked', (t) => {
    assert.equal(rounds.length, 240)
    const failed = rounds.filter((round) => KINDS[round.kind].double && has(round, 'wrong-refusal'))
    printAll(t, failed)
    assert.equal(failed.length, 0, `KNOWN double-click bug in ${failed.length} rounds, printed in full as "Group ..., round ..."`)
  })

  test('240 rounds: the race was really hit, and every side won', (t) => {
    assert.equal(rounds.length, 240)
    const counts = countAll(rounds)
    t.diagnostic(`Measured: from click to seat check, median ${counts.medianDelay} ms, slowest ${counts.slowestDelay} ms. ` +
      `${counts.justBefore} checks came in the last ${CLOSE_MS} ms before the end, and ${counts.justAfter} in the first ${CLOSE_MS} ms after it`)
    t.diagnostic(`Measured: ${counts.close} close rounds of ${counts.rounds}. Asha won ${counts.ashaWonClose} of them, the end of the hold ${counts.endWonClose}`)
    t.diagnostic(`In all rounds the end of the hold won ${counts.endWon}. The old hold was ended by the sweeper: ${counts.sweeperFreed}, ` +
      `by Ravi: ${counts.raviTook}, by the refused payment: ${counts.paymentFreed}, by nobody: ${counts.nobodyFreed}`)
    assert.equal(counts.sweeperFreed + counts.raviTook + counts.paymentFreed + counts.nobodyFreed, counts.endWon)
    assert.deepEqual(findMisses(counts), [])
  })
})
