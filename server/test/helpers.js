// Shared by the tests: starts a test server, sends requests, and cleans up safely.
process.env.NODE_ENV = 'test' // must come before config.js loads, so the imports below are dynamic
const { createServer } = await import('node:http')
const { default: mongoose } = await import('mongoose')
const { createApp } = await import('../src/app.js')
const { connectMongo, createIndexes } = await import('../src/db.js')
const { connectRedis, redis } = await import('../src/redis.js')
const { startServer } = await import('../src/server.js')
const { makeToken } = await import('../src/middleware/auth.js')
const { Event } = await import('../src/models/Event.js')
const { Seat } = await import('../src/models/Seat.js')
const { User } = await import('../src/models/User.js')
const { letIn } = await import('../src/services/waitingRoom.js')

// The last check before anything is deleted
export function assertTestDatabase(name) {
  if (name !== 'seatrush_test') throw new Error('Refusing to clean up: this is not the test database.')
}
export const isTestKey = (key) => key.startsWith('test:')

export async function cleanUp() {
  const { db } = mongoose.connection
  assertTestDatabase(db.databaseName) // the database we are really connected to
  for (const { name } of await db.listCollections().toArray()) {
    await db.collection(name).deleteMany({}) // keeps the indexes
  }
  for await (const found of redis.scanIterator({ MATCH: 'test:*' })) {
    for (const key of [found].flat()) if (isTestKey(key)) await redis.del(key)
  }
}

let server
let live
let address
export const getAddress = () => address

// Port 0 = any free port, so tests also work while the real server is running.
// The options go to createApp, e.g. { naive: true }.
export async function listen(options) {
  server?.close()
  server = createServer(createApp(options))
  await new Promise((resolve) => server.listen(0, resolve))
  address = `http://localhost:${server.address().port}`
}

// The same with live updates, started like the real server. Returns { io, port, stop }.
export async function listenLive(port = 0) {
  live = await startServer(port)
  address = `http://localhost:${live.port}`
  return live
}

export async function startTests() {
  await connectMongo()
  await createIndexes()
  await connectRedis()
  await cleanUp()
  await listen()
}

export async function stopTests() {
  try {
    if (redis.isReady) await cleanUp()
  } finally {
    // Close everything even after a failure, or the test run would never end
    await live?.stop()
    server?.close()
    server?.closeAllConnections()
    if (redis.isOpen) redis.destroy()
    await mongoose.disconnect()
  }
}

// Sends one request, like realSend in the frontend's api.js.
export async function send(method, path, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(address + path, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, data: await res.json() }
}

// Makes an account directly in the database and logs it in.
let count = 0
export async function makeUser(role) {
  const user = await User.create({ name: `Test ${role}`, email: `${role}${++count}@test.example`, passwordHash: 'not used', role })
  return { id: user.id, token: makeToken(user) }
}

// Makes new events and returns the seat ids of each: [['id of A1', 'id of A2'], ...]
// A user can hold one seat per event, so a test that repeats takes a new event each time.
// The given users are let in, with the same function that the real worker uses.
export async function makeEvents(eventCount, seatsPerEvent = 1, users = []) {
  const layout = { rows: 1, seatsPerRow: seatsPerEvent, categories: [{ name: 'Only', price: 100, rows: ['A'] }] }
  const events = await Event.insertMany(Array.from({ length: eventCount }, (_, i) => ({
    title: `Test event ${i + 1}`, type: 'Test', venue: 'Test hall', layout,
    startsAt: new Date(Date.now() + 86_400_000), organiserId: new mongoose.Types.ObjectId(),
  })))
  const seats = await Seat.insertMany(events.flatMap((event) =>
    Array.from({ length: seatsPerEvent }, (_, i) => ({ eventId: event._id, seatNo: `A${i + 1}`, category: 'Only', price: 100 }))))
  if (users.length > 0) for (const event of events) await letIn(event.id, users.map((user) => user.id))
  return events.map((event) => seats.filter((seat) => seat.eventId.equals(event._id)).map((seat) => seat.id))
}

// The id of the event that a seat belongs to.
export const eventOf = async (seatId) => String((await Seat.findById(seatId)).eventId)

// Acts out the end of a hold without waiting for it.
export const expireHold = (seatId) => Seat.updateOne({ _id: seatId }, { holdExpiresAt: new Date(Date.now() - 1000) })
