// A payment just as the hold ends: plays rounds and checks the database after them.
// Shared by test/race.test.js and runRace.js. Import it only after the test or load mode is set.
// In every round Asha holds a seat and pays. The sweeper and Ravi are her rivals.
// "game" is { address, version: 'safe' or 'broken', asha, ravi, delays: { payment: [], hold: [] } }.
// A user is { id, token, name }. "delays" fills itself and is used to aim.
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { setImmediate as nextTurn, setTimeout as wait } from 'node:timers/promises'
import express from 'express'
import mongoose from 'mongoose'
import { brokenBook } from './brokenBooking.js'
import { createApp } from '../src/app.js'
import { errorHandler } from '../src/errors.js'
import { requireAuth, requireRole } from '../src/middleware/auth.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { Booking } from '../src/models/Booking.js'
import { Event } from '../src/models/Event.js'
import { Payment } from '../src/models/Payment.js'
import { Seat } from '../src/models/Seat.js'
import { sweep } from '../src/services/sweeper.js'
import { letIn } from '../src/services/waitingRoom.js'

const PRICE = 100
const GROUP_SIZE = 4 // rounds at the same moment. More would make the requests wait for each other.
const SPREAD_MS = 20 // the seat checks are aimed from 20 ms before the end to 20 ms after it
// A close round: Asha's seat check was at most CLOSE_MS from the end of the hold, and the sweeper
// or Ravi tried to take the same seat at most RIVAL_MS from that check.
export const CLOSE_MS = 10
export const RIVAL_MS = 20

// Who takes part besides Asha's payment
export const KINDS = {
  'payment + sweeper': { sweeper: true },
  'payment + Ravi': { ravi: true },
  'payment + sweeper + Ravi': { sweeper: true, ravi: true },
  'double click + sweeper + Ravi': { sweeper: true, ravi: true, double: true },
}

// True only if every MongoDB host and the Redis host are this computer
export function usesLocalDatabases({ mongoUri, redis }) {
  const hosts = mongoUri.match(/^mongodb:\/\/(?:[^@/]*@)?([^/?]+)/)?.[1].split(',') ?? []
  const isLocal = (host) => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
  return hosts.length > 0 && hosts.every(isLocal) && isLocal(redis.host)
}

// --- Watching who does what ---

// What was seen for each seat:
// checks:  when a payment first checked the hold: { userId, at, delay }
// tries:   when someone tried to end or take over the hold: { who, at, delay }
//          "delay" is the time from the click to that moment, in ms
// endedBy: who really did it: 'sweeper', 'Ravi' or 'refused payment'
const seen = new Map()
const seenOf = (seatId) => {
  const id = String(seatId)
  if (!seen.has(id)) seen.set(id, { checks: [], tries: [], endedBy: [] })
  return seen.get(id)
}

// A note that Node carries through every await of one sweep or one request. It tells which
// click a database call belongs to, and the sweeper from a refused payment (both use freeExpired).
const note = new AsyncLocalStorage()
export const runSweep = () => note.run({ who: 'sweeper' }, sweep)
const whoFrees = () => note.getStore()?.who ?? 'refused payment'
const delayOf = (at) => at - note.getStore()?.clickedAt

// Looks at three database calls on their way, and changes nothing in them. Returns a function that stops it.
function watch() {
  const { findOne, findOneAndUpdate } = Seat
  const { insertMany } = AuditLog
  // Only a payment asks for one seat with a hold that has not ended. "at" is the time that it compares with.
  const noteCheck = ({ _id, holdBy, holdExpiresAt }) => {
    const request = note.getStore()
    if (!_id || !holdExpiresAt?.$gt || !request || request.hasChecked) return
    request.hasChecked = true // a transaction that starts again checks again, but only the first one counts
    const at = holdExpiresAt.$gt.getTime()
    seenOf(_id).checks.push({ userId: String(holdBy), at, delay: delayOf(at) })
  }
  Seat.findOne = function (filter, ...rest) { // the broken version checks with this
    noteCheck(filter ?? {})
    return findOne.call(this, filter, ...rest)
  }
  Seat.findOneAndUpdate = function (filter, ...rest) {
    noteCheck(filter)
    if (filter._id && filter.holdExpiresAt?.$lte) seenOf(filter._id).tries.push({ who: whoFrees(), at: filter.holdExpiresAt.$lte.getTime() })
    // A hold. Asha's own first hold is noted too, but it comes long before the end.
    if (filter.$or) seenOf(filter._id).tries.push({ who: 'Ravi', at: Date.now(), delay: delayOf(Date.now()) })
    return findOneAndUpdate.call(this, filter, ...rest)
  }
  AuditLog.insertMany = function (entries, ...rest) {
    // A takeover logs EXPIRED and HELD together. freeExpired logs only EXPIRED.
    const isTakeover = entries.some((entry) => entry.action === 'HELD')
    for (const { action, seatId } of entries) {
      if (action === 'EXPIRED') seenOf(seatId).endedBy.push(isTakeover ? 'Ravi' : whoFrees())
    }
    return insertMany.call(this, entries, ...rest)
  }
  return () => {
    Object.assign(Seat, { findOne, findOneAndUpdate })
    Object.assign(AuditLog, { insertMany })
  }
}

// The normal app without its sweeper, plus the broken route, which exists only here
export async function startRaceServer(betweenSteps) {
  const stopWatching = watch()
  const app = express()
  app.use(express.json()) // createApp skips bodies that are already read
  app.use((req, res, next) => note.run({ clickedAt: Number(req.get('x-clicked-at')) }, next))
  app.post('/broken/bookings', requireAuth, requireRole('customer'), async (req, res) => {
    const { booking, isNew } = await brokenBook({ ...req.body, userId: req.user.id }, betweenSteps)
    res.status(isNew ? 201 : 200).json({ id: booking.id })
  })
  app.use(createApp())
  app.use(errorHandler)
  const server = createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    address: `http://127.0.0.1:${server.address().port}`,
    stop() { stopWatching(); server.close(); server.closeAllConnections() },
  }
}

// --- One request each ---

// Remembers the answer, and when the request was sent and answered
async function post(address, path, user, body) {
  const sentAt = Date.now()
  const res = await fetch(address + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}`, 'x-clicked-at': String(sentAt) },
    body: body && JSON.stringify(body),
  })
  const data = await res.json()
  return { user, sentAt, doneAt: Date.now(), status: res.status, code: data.error?.code, bookingId: data.id }
}

export async function pay(game, round, user, key = randomUUID()) {
  const path = game.version === 'broken' ? '/broken/bookings' : '/bookings'
  const reply = await post(game.address, path, user, { seatId: round.seatId, idempotencyKey: key, payOk: true })
  round.payments.push(reply)
  return reply
}

// Ravi tries up to 4 times to hold the seat. If he gets it, he pays at once.
export async function raviActs(game, round, { pays = true } = {}) {
  for (let i = 0; i < 4; i++) {
    const reply = await post(game.address, `/seats/${round.seatId}/hold`, game.ravi)
    round.raviHolds.push(reply)
    if (reply.status === 200) return pays ? pay(game, round, game.ravi) : reply
    await until(Date.now() + 5)
  }
}

// --- A group of rounds ---

// Timers can be about 15 ms late on Windows. So this stops waiting early and then looks at the
// clock again and again. nextTurn lets the server and the databases continue in between.
export async function until(time) {
  if (time - Date.now() > 30) await wait(time - Date.now() - 30)
  while (Date.now() < time) await nextTurn()
}

const median = (numbers) => numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)]
// How long a request needs to reach the seat: the median of the last 20. The first guess is 10 ms.
const usualDelay = (delays) => median(delays.slice(-20)) ?? 10

// A new event for each round, because a user can hold only one seat per event.
// Asha's holds are real. Then their end is moved to a moment very soon.
export async function prepare(game, count, group, kind, msToEnd = 500) {
  const events = await Event.insertMany(Array.from({ length: count }, (_, i) => ({
    title: `Race event ${i + 1}`, type: 'Test', venue: 'Test hall',
    layout: { rows: 1, seatsPerRow: 1, categories: [{ name: 'Only', price: PRICE, rows: ['A'] }] },
    startsAt: new Date(Date.now() + 86_400_000), organiserId: new mongoose.Types.ObjectId(),
  })))
  const seats = await Seat.insertMany(events.map((event) => ({ eventId: event._id, seatNo: 'A1', category: 'Only', price: PRICE })))
  const rounds = seats.map((seat, i) => ({ group, number: i + 1, kind, seatId: seat.id, payments: [], raviHolds: [] }))

  await Promise.all(events.map((event) => letIn(event.id, [game.asha.id, game.ravi.id])))
  const holds = await Promise.all(rounds.map((round) => post(game.address, `/seats/${round.seatId}/hold`, game.asha)))
  if (holds.some((reply) => reply.status !== 200)) throw new Error('Asha could not hold every seat, so the rounds cannot start.')

  const end = Date.now() + msToEnd
  await Seat.updateMany({ _id: { $in: rounds.map((round) => round.seatId) } }, { holdExpiresAt: new Date(end) })
  for (const round of rounds) round.end = end
  return rounds
}

// The real sweeper job again and again, from just before the end until everyone is done
async function sweepUntil(isDone, end) {
  await until(end - 10)
  for (let last = false; !last;) {
    last = isDone() && Date.now() > end // read first, so one full sweep comes after everything else
    await runSweep()
    await until(Date.now() + 3)
  }
}

// Plays and checks this many rounds: small groups, one after the other, and every kind in turn.
export async function playRounds(game, total) {
  const kinds = Object.keys(KINDS)
  const rounds = []
  for (let group = 1; rounds.length < total; group++) {
    const turn = Math.floor((group - 1) / kinds.length) // the same for one group of each kind
    rounds.push(...await playGroup(game, kinds[(group - 1) % kinds.length], group, turn))
  }
  return rounds
}

async function playGroup(game, kind, group, turn) {
  const { sweeper, ravi, double } = KINDS[kind]
  const rounds = await prepare(game, GROUP_SIZE, group, kind, 200)
  const { end } = rounds[0]
  // Click earlier by the time that a request usually needs, so that the seat check is on time
  const payDelay = usualDelay(game.delays.payment)
  const holdDelay = usualDelay(game.delays.hold)

  let done = false
  const everyone = rounds.map(async (round, number) => {
    const i = turn * GROUP_SIZE + number // counts the rounds of this kind
    // Jumps through all whole ms from -20 to +20, each about equally often
    const clickAt = end - payDelay - SPREAD_MS + (i * 17) % (2 * SPREAD_MS + 1)
    const key = randomUUID()
    const click = async (time, ownKey) => { await until(time); await pay(game, round, game.asha, ownKey) }
    await Promise.all([
      click(clickAt, key),
      // 0 to 40 ms later, with the same key in every second round
      double && click(clickAt + (i * 23) % 41, i % 2 === 0 ? key : randomUUID()),
      ravi && until(end - holdDelay + 2 + (i * 5) % 9).then(() => raviActs(game, round)), // 2 to 10 ms after the end
    ])
  })
  await Promise.all([
    Promise.all(everyone).finally(() => { done = true }),
    sweeper && sweepUntil(() => done, end),
  ])
  await checkRounds(game, rounds)
  for (const round of rounds) { // for the aim of the next group
    game.delays.payment.push(...round.payDelays)
    game.delays.hold.push(...round.holdDelays)
  }
  return rounds
}

// --- The checks ---

// Sets round.problems: [{ type, text }]. Everything must be finished before this runs.
// two-bookings:    the seat was sold twice
// taken-from-ravi: Ravi was told that he has the seat, but only Asha has a booking
// wrong-refusal:   a user was refused, but has a booking for this seat
// other:           anything else that does not fit together
export async function checkRounds(game, rounds) {
  const seatId = { $in: rounds.map((round) => round.seatId) }
  const [seats, bookings, logs] = await Promise.all([Seat.find({ _id: seatId }), Booking.find({ seatId }), AuditLog.find({ seatId })])
  const payments = await Payment.find({ bookingId: { $in: bookings.map((booking) => booking._id) } })
  for (const round of rounds) {
    const mine = (doc) => String(doc.seatId) === round.seatId
    checkRound(game, round, {
      seat: seats.find((seat) => seat.id === round.seatId), bookings: bookings.filter(mine), logs: logs.filter(mine), payments,
    })
  }
}

function checkRound({ asha, ravi }, round, { seat, bookings, logs, payments }) {
  const problems = []
  const add = (type, text) => problems.push({ type, text })
  const expect = (isRight, text) => { if (!isRight) add('other', text) }
  const of = (user) => bookings.filter((booking) => String(booking.userId) === user.id)
  const logged = (action, user) => logs.filter((entry) => entry.action === action && (!user || String(entry.userId) === user.id)).length
  const raviHeld = round.raviHolds.some((reply) => reply.status === 200)

  // The two main results. They are counted separately, and one seat can have both.
  if (bookings.length > 1) add('two-bookings', `${bookings.length} bookings (Asha ${of(asha).length}, Ravi ${of(ravi).length})`)
  if (raviHeld && of(ravi).length === 0 && of(asha).length > 0) add('taken-from-ravi', 'Ravi was told he has the seat, but Asha has the booking')

  // Every booking has one payment and one log entry, and the seat belongs to it
  for (const { id, userId } of bookings) {
    const paid = payments.filter((payment) => String(payment.bookingId) === id)
    expect(paid.length === 1 && paid[0].status === 'mock-paid' && paid[0].amount === PRICE, 'a booking without exactly one right payment')
    const entries = logs.filter((entry) => entry.action === 'BOOKED' && String(entry.bookingId) === id)
    expect(entries.length === 1 && entries[0].userId.equals(userId), 'a booking without exactly one BOOKED entry')
  }
  expect(logged('BOOKED') === bookings.length, 'BOOKED entries do not match the bookings')
  const holder = seat.holdBy && String(seat.holdBy)
  if (bookings.length > 0) {
    expect(seat.status === 'booked' && bookings.some((booking) => booking.id === String(seat.bookingId)), 'there is a booking, but the seat does not show it')
    expect(!holder && !seat.holdExpiresAt, 'someone still holds a booked seat')
  } else {
    expect(seat.status !== 'booked', 'the seat is booked without a booking')
    expect(seat.status !== 'available' || !holder, 'a free seat has a holder')
    if (raviHeld) expect(holder === ravi.id, 'Ravi was told he has the seat, but he does not hold it')
    else if (KINDS[round.kind]?.sweeper) expect(seat.status === 'available', 'the sweeper did not free the seat')
  }

  // Every answer must be true
  for (const user of [asha, ravi]) {
    const replies = round.payments.filter((reply) => reply.user === user)
    for (const { status, code, bookingId, sentAt } of replies) {
      const who = user.name
      if (status === 200 || status === 201) {
        expect(of(user).some((booking) => booking.id === bookingId), `${who} was given a booking that does not exist`)
        if (status === 201 && user === asha) expect(sentAt <= round.end, 'Asha paid after the end and still got the seat')
      } else if (status === 409 && ['HOLD_EXPIRED', 'NOT_HOLDER'].includes(code)) {
        if (of(user).length > 0) add('wrong-refusal', `${who} was refused with ${code}, but has the booking`)
        else if (user === ravi && of(asha).length === 0) add('other', 'Ravi had the seat, but could not pay')
      } else add('other', `${who} got the answer ${status} ${code ?? ''} to a payment`)
    }
    expect(replies.filter((reply) => reply.status === 201).length === of(user).length, 'the number of 201 answers and bookings differs')
  }
  for (const { status, code, sentAt } of round.raviHolds) {
    expect(status === 200 || code === 'SEAT_UNAVAILABLE', `Ravi got the answer ${status} ${code ?? ''} to a hold`)
    if (status !== 200 && sentAt > round.end) expect(bookings.length > 0, 'Ravi was refused after the end, but nobody had booked')
  }

  // The log tells the same story
  expect(logged('HELD', asha) === 1 && logged('HELD', ravi) === Number(raviHeld), 'HELD entries do not match the holds')
  const ended = raviHeld || seat.status === 'available'
  expect(logged('EXPIRED', asha) === Number(ended) && logged('EXPIRED') === Number(ended), `there should be ${Number(ended)} EXPIRED entries, not ${logged('EXPIRED')}`)

  const { checks, tries, endedBy } = seenOf(round.seatId)
  expect(endedBy.length === logged('EXPIRED'), 'the EXPIRED entries do not match what was seen')

  // What happened, for the counts
  const ashaChecks = checks.filter((check) => check.userId === asha.id)
  const checkAt = Math.min(...ashaChecks.map((check) => check.at)) // after a double click only the earliest counts
  // Before the end, nobody can take the seat yet
  const rivalTries = tries.filter(({ who, at }) => who !== 'refused payment' && at >= round.end)
  Object.assign(round, {
    problems,
    ashaWon: of(asha).length > 0,
    endedBy: endedBy[0] ?? null,
    checkOffset: checkAt - round.end, // below 0: in time
    payDelays: ashaChecks.map((check) => check.delay),
    holdDelays: tries.filter(({ who, at }) => who === 'Ravi' && at > round.end - 100).map((attempt) => attempt.delay),
    close: Math.abs(checkAt - round.end) <= CLOSE_MS && rivalTries.some(({ at }) => Math.abs(at - checkAt) <= RIVAL_MS),
  })
}

// Payments store no seat, so this looks at all of them: each mock-paid one needs a real booking
export async function countLostPayments() {
  const found = await Payment.aggregate([
    { $match: { status: 'mock-paid' } },
    { $lookup: { from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking' } },
    { $match: { booking: { $size: 0 } } },
  ])
  return found.length
}

// --- Counting and printing ---

export const has = (round, type) => round.problems.some((problem) => problem.type === type)

export function countAll(rounds) {
  const count = (test) => rounds.filter(test).length
  const delays = rounds.flatMap((round) => round.payDelays)
  return {
    rounds: rounds.length,
    // From Asha's click to her seat check
    medianDelay: median(delays),
    slowestDelay: Math.max(...delays),
    justBefore: count(({ checkOffset }) => checkOffset < 0 && checkOffset >= -CLOSE_MS),
    justAfter: count(({ checkOffset }) => checkOffset >= 0 && checkOffset <= CLOSE_MS),
    close: count((round) => round.close),
    ashaWonClose: count((round) => round.close && round.ashaWon),
    endWonClose: count((round) => round.close && !round.ashaWon),
    // In all rounds, close or not. These four always add up to endWon.
    endWon: count((round) => !round.ashaWon),
    sweeperFreed: count((round) => !round.ashaWon && round.endedBy === 'sweeper'),
    raviTook: count((round) => !round.ashaWon && round.endedBy === 'Ravi'),
    paymentFreed: count((round) => !round.ashaWon && round.endedBy === 'refused payment'),
    nobodyFreed: count((round) => !round.ashaWon && !round.endedBy),
    twoBookings: count((round) => has(round, 'two-bookings')),
    takenFromRavi: count((round) => has(round, 'taken-from-ravi')),
    wrongRefusals: count((round) => has(round, 'wrong-refusal')),
    // A seat with one of the two main results also breaks smaller checks, so it is not counted again
    other: count((round) => has(round, 'other') && !has(round, 'two-bookings') && !has(round, 'taken-from-ravi')),
  }
}

// Was the race really hit? Returns what was too low, so an empty list means yes.
// Of 240 rounds, 30 must be close, and each side must win 5 of those. More rounds need more, in proportion.
export function findMisses(counts) {
  const of240 = (number) => Math.ceil((counts.rounds * number) / 240)
  return [
    ['close rounds', counts.close, of240(30)],
    ['close rounds won by Asha', counts.ashaWonClose, of240(5)],
    ['close rounds won by the end of the hold', counts.endWonClose, of240(5)],
    ['holds ended by the sweeper', counts.sweeperFreed, 1],
    ['holds ended by Ravi', counts.raviTook, 1],
  ].filter(([, count, least]) => count < least).map(([what, count, least]) => `only ${count} ${what}, at least ${least} needed`)
}

// One failed round in full. Times are in ms from the end of the hold.
export function describeRound(round) {
  const from = (time) => `${time >= round.end ? '+' : ''}${time - round.end}`
  const show = (who) => ({ sentAt, doneAt, status, code }) => `${who} ${from(sentAt)}..${from(doneAt)} ms: ${status} ${code ?? 'ok'}`
  return [
    `Group ${round.group}, round ${round.number} (${round.kind})`,
    ...round.problems.map(({ type, text }) => `  PROBLEM ${type}: ${text}`),
    ...round.payments.toSorted((a, b) => a.sentAt - b.sentAt).map((reply) => `  ${show(`${reply.user.name} pays`)(reply)}`),
    ...round.raviHolds.map((reply) => `  ${show('Ravi holds')(reply)}`),
    `  Asha's seat check: ${from(round.end + round.checkOffset)} ms. The old hold was ended by: ${round.endedBy ?? 'nobody'}`,
  ].join('\n')
}
