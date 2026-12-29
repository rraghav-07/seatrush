// A fake server that runs in the browser, used until the real backend exists.
// localStorage plays the database and BroadcastChannel plays Socket.IO.
// Only api.js imports this file.

const DB_KEY = 'seatrush-mock-db' // delete this key in DevTools to reset the demo data
const CHANNEL = 'seatrush-mock-socket'
const DELAY_MS = 200 // pretend network delay, so loading states are visible

// --- Demo data (all made up) ---

// One seat per row and number, like the real "one document per seat per event".
function makeSeats(event) {
  const seats = []
  for (const category of event.layout.categories) {
    for (const row of category.rows) {
      for (let n = 1; n <= event.layout.seatsPerRow; n++) {
        const seatNo = `${row}${n}`
        seats.push({
          id: `${event.id}-${seatNo}`, eventId: event.id, seatNo,
          category: category.name, price: category.price,
          status: 'available', holdBy: null, holdExpiresAt: null, bookingId: null,
        })
      }
    }
  }
  return seats
}

function seed() {
  const daysAhead = (days) => new Date(Date.now() + days * 86400000).toISOString()
  const createdAt = new Date().toISOString()
  // The mock keeps plain passwords. The real server must store bcrypt hashes.
  const user = (id, name, role) =>
    ({ id, name, role, email: `${id}@example.com`, password: 'demo1234', createdAt })
  const events = [
    {
      id: 'e1', title: 'Demo Rock Night', venue: 'Demo Arena', startsAt: daysAhead(14),
      organiserId: 'organiser1',
      layout: { rows: 6, seatsPerRow: 10, categories: [
        { name: 'Gold', price: 1500, rows: ['A', 'B'] },
        { name: 'Silver', price: 800, rows: ['C', 'D', 'E', 'F'] },
      ] },
    },
    {
      id: 'e2', title: 'Demo Comedy Evening', venue: 'Demo Theatre', startsAt: daysAhead(21),
      organiserId: 'organiser1',
      layout: { rows: 4, seatsPerRow: 8, categories: [
        { name: 'Standard', price: 500, rows: ['A', 'B', 'C', 'D'] },
      ] },
    },
    {
      id: 'e3', title: 'Demo Tech Talk', venue: 'Demo Hall', startsAt: daysAhead(30),
      organiserId: 'organiser2',
      layout: { rows: 5, seatsPerRow: 6, categories: [
        { name: 'Front', price: 400, rows: ['A'] },
        { name: 'General', price: 200, rows: ['B', 'C', 'D', 'E'] },
      ] },
    },
  ]
  return {
    users: [
      user('customer1', 'Demo Customer 1', 'customer'),
      user('customer2', 'Demo Customer 2', 'customer'),
      user('organiser1', 'Demo Organiser 1', 'organiser'),
      user('organiser2', 'Demo Organiser 2', 'organiser'),
      user('admin1', 'Demo Admin', 'admin'),
    ],
    events,
    seats: events.flatMap(makeSeats),
    bookings: [], payments: [], audit: [],
  }
}

// --- Database access ---

// Runs work(db) while holding one lock shared by all windows, then saves.
// Holds, the expiry sweeper and queue admission will all use this, so no two of
// them can read the same old data. It does the job of MongoDB's atomic update.
// If work() throws, nothing is saved, like an aborted transaction.
function withDb(work) {
  return navigator.locks.request(DB_KEY, () => {
    const db = JSON.parse(localStorage.getItem(DB_KEY)) ?? seed()
    const result = work(db)
    localStorage.setItem(DB_KEY, JSON.stringify(db))
    return result
  })
}

// --- Routes ---

// Throw this inside a route to send an error reply.
class MockError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

// 'METHOD /path' -> function that returns { status, data }. Later steps add more.
const routes = {
  'GET /health': () => ({ status: 200, data: { mongo: 'mock', redis: 'mock' } }),
}

// Finds the route for a path and reads its :id, e.g. /events/e1 fits /events/:id.
function findRoute(method, path) {
  for (const [key, handler] of Object.entries(routes)) {
    const [routeMethod, pattern] = key.split(' ')
    const match = path.match(new RegExp(`^${pattern.replace(':id', '([^/]+)')}$`))
    if (routeMethod === method && match) return { handler, id: match[1] }
  }
  throw new MockError(404, 'NOT_FOUND', `The mock has no ${method} ${path} yet.`)
}

// Mock tokens look like "mock.customer1". They are not real JWTs.
const userIdFrom = (token) => token?.split('.')[1]

// Same inputs and output as realSend in api.js.
export async function mockSend(method, path, body, token) {
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
  if (!navigator.onLine) throw new Error('offline')
  try {
    const { handler, id } = findRoute(method, path)
    return await withDb((db) => handler({ db, id, body, userId: userIdFrom(token) }))
  } catch (err) {
    if (!(err instanceof MockError)) {
      console.error(err) // a bug in the mock, not an API error
      throw err
    }
    return { status: err.status, data: { error: { code: err.code, message: err.message } } }
  }
}

// --- Fake Socket.IO ---

const sender = new BroadcastChannel(CHANNEL)

// Server side: send an event to every window. Pass toUserId for a private message.
export function broadcast(event, payload, toUserId) {
  sender.postMessage({ event, payload, toUserId })
}

// Client side: behaves like the object that io() returns.
export function mockSocket(token) {
  const userId = userIdFrom(token)
  const channel = new BroadcastChannel(CHANNEL)
  const joined = new Set() // event rooms this socket is in
  const handlers = {} // event name -> list of functions
  const fire = (event, payload) => handlers[event]?.forEach((fn) => fn(payload))

  channel.onmessage = ({ data }) => {
    if (!navigator.onLine) return // messages sent while offline are lost
    const forMe = data.toUserId ? data.toUserId === userId : joined.has(data.payload.eventId)
    if (forMe) fire(data.event, data.payload)
  }

  // Like a real server, forget the rooms on disconnect. The page must rejoin.
  const goOffline = () => { joined.clear(); fire('disconnect') }
  const goOnline = () => fire('connect')
  window.addEventListener('offline', goOffline)
  window.addEventListener('online', goOnline)
  const firstConnect = setTimeout(goOnline, 0) // after the page has added its handlers

  return {
    on(event, fn) { (handlers[event] ??= []).push(fn) },
    emit(event, payload) { if (event === 'event:join') joined.add(payload.eventId) },
    disconnect() {
      clearTimeout(firstConnect)
      channel.close()
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    },
  }
}
