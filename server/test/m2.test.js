// M2 is done when a 10 x 10 event creates exactly 100 seats and the index
// rejects a duplicate seatNo. Also covers event types and photos.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { makeUser, send, startTests, stopTests } from './helpers.js'
import { Event } from '../src/models/Event.js'
import { Seat } from '../src/models/Seat.js'
import { createEvent } from '../src/services/eventService.js'
import { letIn } from '../src/services/waitingRoom.js'

let organiser
let customer
before(async () => {
  await startTests()
  organiser = await makeUser('organiser')
  customer = await makeUser('customer')
})
after(stopTests)

const TEN_BY_TEN = { rows: 10, seatsPerRow: 10, categories: [
  { name: 'Gold', price: 1500, rows: ['A', 'B'] },
  { name: 'Silver', price: 800, rows: ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] },
] }
const ONE_SEAT = { rows: 1, seatsPerRow: 1, categories: [{ name: 'Only', price: 100, rows: ['A'] }] }
const newEvent = (changes) => ({
  title: 'Test night', type: 'Movie', venue: 'Test hall', photo: null, layout: ONE_SEAT,
  startsAt: new Date(Date.now() + 86_400_000).toISOString(), ...changes,
})
const post = (changes) => send('POST', '/events', { body: newEvent(changes), token: organiser.token })

// Text that passes as a small JPEG: "/9j/" is how the first bytes of every JPEG look in base64
const JPEG = 'data:image/jpeg;base64,/9j/'
const jpegOfLength = (length) => JPEG + 'A'.repeat(length - JPEG.length)

test('a 10 x 10 event creates exactly 100 seats', async () => {
  const { status, data } = await post({ layout: TEN_BY_TEN })
  assert.equal(status, 201)
  assert.deepEqual(Object.keys(data).sort(), ['id', 'layout', 'organiserId', 'photo', 'startsAt', 'title', 'type', 'venue'])
  assert.deepEqual(data.layout, TEN_BY_TEN)
  assert.equal(data.organiserId, organiser.id)
  assert.equal(await Seat.countDocuments({ eventId: data.id }), 100)
  assert.equal(await Seat.countDocuments({ eventId: data.id, category: 'Gold', price: 1500 }), 20)
})

test('the index rejects a duplicate seatNo', async () => {
  const { data } = await post()
  const again = Seat.create({ eventId: data.id, seatNo: 'A1', category: 'Only', price: 100 })
  await assert.rejects(again, { code: 11000 })
})

test('seats never expire by themselves, and one user can hold one seat per event', async () => {
  const indexes = await Seat.collection.indexes()
  assert.ok(indexes.every((index) => !('expireAfterSeconds' in index))) // no TTL index

  const { data } = await post({ layout: { ...ONE_SEAT, seatsPerRow: 2 } })
  const hold = (seatNo) => Seat.updateOne({ eventId: data.id, seatNo }, { status: 'held', holdBy: customer.id })
  await hold('A1')
  await assert.rejects(hold('A2'), { code: 11000 })
})

test('an event is not saved if its seats cannot be', async () => {
  const before = await Event.countDocuments()
  // Row A twice makes seat A1 twice, which the index refuses
  const layout = { ...ONE_SEAT, categories: [{ name: 'Only', price: 100, rows: ['A', 'A'] }] }
  await assert.rejects(createEvent({ ...newEvent({ layout }), organiserId: organiser.id }))
  assert.equal(await Event.countDocuments(), before)
})

test('events are listed by date, and unknown ones give NOT_FOUND', async () => {
  await post({ startsAt: new Date(Date.now() + 1000 * 86_400_000).toISOString() })
  await post()
  const { status, data } = await send('GET', '/events') // no token: guests may look
  assert.equal(status, 200)
  const dates = data.map((event) => event.startsAt)
  assert.deepEqual(dates, dates.toSorted())
  for (const id of ['not-an-id', 'aaaaaaaaaaaaaaaaaaaaaaaa']) {
    const reply = await send('GET', `/events/${id}`)
    assert.equal(reply.status, 404)
    assert.equal(reply.data.error.code, 'NOT_FOUND')
  }
})

test('the seat list is in order and never says who holds a seat', async () => {
  const { data: event } = await post({ layout: TEN_BY_TEN })
  const other = await makeUser('customer')
  await letIn(event.id, [customer.id, other.id]) // the seat list needs admission
  const holdExpiresAt = new Date(Date.now() + 60_000)
  await Seat.updateOne({ eventId: event.id, seatNo: 'A2' }, { status: 'held', holdBy: customer.id, holdExpiresAt })

  const { data: seats } = await send('GET', `/events/${event.id}/seats`, { token: customer.token })
  assert.deepEqual(seats.slice(0, 11).map((s) => s.seatNo), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'B1'])
  assert.deepEqual(Object.keys(seats[0]).sort(), ['category', 'id', 'mine', 'price', 'seatNo', 'status'])
  assert.equal(seats[1].mine, true)
  assert.equal(seats[1].holdExpiresAt, holdExpiresAt.toISOString())

  const { data: theirs } = await send('GET', `/events/${event.id}/seats`, { token: other.token })
  assert.equal(theirs[1].status, 'held')
  assert.equal(theirs[1].mine, false)
  assert.equal('holdExpiresAt' in theirs[1], false)
})

test('a good photo comes back unchanged', async () => {
  for (const photo of [null, '/posters/concert.webp', jpegOfLength(5000), jpegOfLength(1_000_000)]) {
    const { status, data } = await post({ photo })
    assert.equal(status, 201)
    // equal() would print a million characters if it failed
    assert.ok(data.photo === photo, 'reply of POST /events')
    assert.ok((await send('GET', `/events/${data.id}`)).data.photo === photo, 'GET /events/:id')
    const { data: all } = await send('GET', '/events')
    assert.ok(all.find((event) => event.id === data.id).photo === photo, 'GET /events')
  }
})

test('bad events and photos are refused and nothing is saved', async () => {
  const count = async () => [await Event.countDocuments(), await Seat.countDocuments()]
  const before = await count()
  const bad = {
    'photo of 1,000,001 characters': { photo: jpegOfLength(1_000_001) },
    'body over 1 MB': { photo: jpegOfLength(1_100_000) },
    'PNG': { photo: 'data:image/png;base64,iVBORw0KGgo=' },
    'SVG': { photo: 'data:image/svg+xml;base64,PHN2Zz4=' },
    'web address': { photo: 'https://example.com/a.jpg' },
    'not really a JPEG': { photo: 'data:image/jpeg;base64,aGVsbG8=' },
    'photo that is not text': { photo: 5 },
    'no title': { title: ' ' },
    'date in the past': { startsAt: '2020-01-01T00:00:00Z' },
    'no type': { type: undefined },
    'type of 31 characters': { type: 'x'.repeat(31) },
    'same row twice': { layout: { ...ONE_SEAT, rows: 2, categories: [{ name: 'Only', price: 100, rows: ['A', 'A'] }] } },
    '31 seats per row': { layout: { ...ONE_SEAT, seatsPerRow: 31 } },
    'free seats': { layout: { ...ONE_SEAT, categories: [{ name: 'Only', price: 0, rows: ['A'] }] } },
  }
  for (const [name, changes] of Object.entries(bad)) {
    const { status, data } = await post(changes)
    assert.equal(status, 400, name)
    assert.equal(data.error.code, 'VALIDATION', name)
  }
  assert.deepEqual(await count(), before)
})
