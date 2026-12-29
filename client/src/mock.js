// A fake server that runs in the browser, used until the real backend exists.
// IndexedDB plays the database and BroadcastChannel plays Socket.IO.
// Only api.js imports this file.
import { DEMO_TYPES, makeSeats, seed } from './mockData.js'

const DB_NAME = 'seatrush-mock' // to reset the demo data, delete this in DevTools > Application > IndexedDB
const CHANNEL = 'seatrush-mock-socket'
const DELAY_MS = 200 // pretend network delay, so loading states are visible

// Settings, named like the real server's environment variables.
// To test expiry quickly, change 300 to 20, or run this in the browser console:
// localStorage.setItem('seatrush-hold-seconds', 20)
const holdSeconds = () => Number(localStorage.getItem('seatrush-hold-seconds')) || 300
const ADMIT_INTERVAL_MS = 1000
const ADMIT_BATCH = 2 // users admitted each time
const ADMIT_TTL_SECONDS = 600 // how long an admission lasts
const SIMULATED_USERS = 12 // put ahead of the first person in an empty queue

// --- Socket messages from the "server" ---

const sender = new BroadcastChannel(CHANNEL)
let outbox = [] // messages waiting for the current database work to be saved

// Send an event to a room, or to one user if toUserId is given.
const emit = (event, payload, toUserId) => outbox.push({ event, payload, toUserId })

// --- Database access ---

// IndexedDB request -> promise
const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

// Opens the browser database once. It has one table, holding one entry: all the data as JSON.
let opening
function openDb() {
  if (!opening) {
    const request = indexedDB.open(DB_NAME)
    request.onupgradeneeded = () => request.result.createObjectStore('mock')
    opening = done(request)
  }
  return opening
}

// Runs work(db) while holding one lock shared by all windows, then saves.
// Holds, the expiry sweeper and queue admission all use this, so no two of
// them can read the same old data. It does the job of MongoDB's atomic update.
// If work() throws, nothing is saved or sent, like an aborted transaction.
// (localStorage would not be safe here: another window can briefly see old data.)
function withDb(work) {
  return navigator.locks.request(DB_NAME, async () => {
    const store = (await openDb()).transaction('mock', 'readwrite').objectStore('mock')
    const before = await done(store.get('db'))
    const db = before ? JSON.parse(before) : seed()
    // Demo events saved by an older version have no type yet
    db.events.forEach((event) => { event.type ??= DEMO_TYPES[event.id] })
    outbox = []
    const result = work(db)
    const after = JSON.stringify(db)
    if (after !== before) await done(store.put(after, 'db'))
    outbox.forEach((message) => sender.postMessage(message)) // tell the windows only after saving
    return result
  })
}

// --- Background work ---

// Admission: lets the next users of every queue in, and tells the others their position.
function admit(db) {
  const now = Date.now()
  // Every open window runs this, so check that nobody else has just done it
  if (now - db.lastAdmission < ADMIT_INTERVAL_MS - 100) return
  for (const [eventId, queue] of Object.entries(db.queues)) {
    if (queue.length === 0) continue
    db.lastAdmission = now
    for (const { userId, simulated } of queue.splice(0, ADMIT_BATCH)) {
      if (simulated) continue
      db.admitted[`${eventId}:${userId}`] = now + ADMIT_TTL_SECONDS * 1000
      emit('queue:admitted', { eventId }, userId)
    }
    queue.forEach(({ userId, simulated }, i) => {
      if (!simulated) emit('queue:position', { eventId, position: i + 1 }, userId)
    })
  }
}

// Sweeper: puts expired holds back on sale and tells everyone.
function sweep(db) {
  for (const seat of db.seats) {
    if (seat.status === 'held' && isExpired(seat)) {
      log(db, 'EXPIRED', seat.holdBy, seat)
      freeSeat(seat)
    }
  }
}

// Starts with the first request, so nothing runs when api.js uses the real server.
let worker
function startWorker() {
  worker ??= setInterval(() => withDb((db) => {
    sweep(db)
    admit(db)
  }), 1000)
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

const ok = (data, status = 200) => ({ status, data })
const notFound = (what) => new MockError(404, 'NOT_FOUND', `${what} not found.`)
const invalid = (message) => new MockError(400, 'VALIDATION', message)

// The mock token is "mock.<user id>.<expiry time>". It is not a real, signed JWT.
const TOKEN_MS = 60 * 60 * 1000 // 1 hour, like JWT_EXPIRES_IN
const makeToken = (user) => `mock.${user.id}.${Date.now() + TOKEN_MS}`
const userIdFrom = (token) => token?.split('.')[1]
const publicUser = ({ id, name, email, role, createdAt }) => ({ id, name, email, role, createdAt })

// Like requireAuth + requireRole on the real server: 401 or 403, or returns the user.
function requireRole({ db, token }, ...roles) {
  const user = db.users.find((u) => u.id === userIdFrom(token))
  const expired = Number(token?.split('.')[2]) < Date.now()
  if (!user || expired) throw new MockError(401, 'UNAUTHENTICATED', 'Please log in again.')
  if (!roles.includes(user.role)) throw new MockError(403, 'FORBIDDEN', 'Your account cannot do this.')
  return user
}

const findEvent = (db, id) => {
  const event = db.events.find((e) => e.id === id)
  if (!event) throw notFound('Event')
  return event
}

const isExpired = (seat) => Date.parse(seat.holdExpiresAt) <= Date.now()

// Changes a seat's status and queues the live message about it.
function setSeat(seat, changes) {
  Object.assign(seat, changes)
  emit('seat:update', { eventId: seat.eventId, seatNo: seat.seatNo, status: seat.status })
}
const freeSeat = (seat) => setSeat(seat, { status: 'available', holdBy: null, holdExpiresAt: null })

const holdFor = (seat, userId) => setSeat(seat, {
  status: 'held', holdBy: userId, holdExpiresAt: new Date(Date.now() + holdSeconds() * 1000).toISOString(),
})

function log(db, action, userId, seat, bookingId = null) {
  db.audit.push({ id: crypto.randomUUID(), action, userId, seatId: seat.id, bookingId, at: new Date().toISOString() })
}

const findSeat = (db, id) => {
  const seat = db.seats.find((s) => s.id === id)
  if (!seat) throw notFound('Seat')
  return seat
}

// A booking with its event and seat filled in (docs/api-changes.md)
function bookingView(db, { id, status, createdAt, eventId, seatId }) {
  const event = findEvent(db, eventId)
  const seat = findSeat(db, seatId)
  return {
    id, status, createdAt,
    event: { id: event.id, title: event.title, type: event.type, photo: event.photo, venue: event.venue, startsAt: event.startsAt },
    seat: { seatNo: seat.seatNo, category: seat.category, price: seat.price },
  }
}

function requireAdmitted(db, eventId, user) {
  if (!isAdmitted(db, eventId, user.id)) throw new MockError(403, 'NOT_ADMITTED', 'Join the queue first.')
}

// 1 means next. 0 means not in the queue.
const positionOf = (queue, userId) => queue.findIndex((entry) => entry.userId === userId) + 1
const isAdmitted = (db, eventId, userId) => db.admitted[`${eventId}:${userId}`] > Date.now()

// 'METHOD /path' -> function that returns { status, data }.
const routes = {
  'GET /health': () => ok({ mongo: 'mock', redis: 'mock' }),

  // --- Accounts ---
  'POST /auth/register': ({ db, body }) => {
    const { name, email, password } = body
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) throw invalid('Check your name, email and password.')
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw invalid('An account with this email already exists.')
    const user = { id: crypto.randomUUID(), name, email, password, role: 'customer', createdAt: new Date().toISOString() }
    db.users.push(user)
    return ok({ user: publicUser(user), token: makeToken(user) }, 201)
  },
  'POST /auth/login': ({ db, body }) => {
    const user = db.users.find((u) => u.email.toLowerCase() === body.email.toLowerCase() && u.password === body.password)
    if (!user) throw new MockError(401, 'UNAUTHENTICATED', 'Wrong email or password.')
    return ok({ token: makeToken(user), user: publicUser(user) })
  },

  // --- Events ---
  'GET /events': ({ db }) => ok(db.events.toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))),
  'GET /events/:id': ({ db, id }) => ok(findEvent(db, id)),
  'POST /events': (ctx) => {
    const user = requireRole(ctx, 'organiser', 'admin')
    const { title, type, venue, startsAt, layout, photo = null } = ctx.body
    if (!title || !venue || !(Date.parse(startsAt) > Date.now())) throw invalid('Give a title, a venue and a future date.')
    if (!type || type.length > 30) throw invalid('Give a type of up to 30 characters.')
    // An upload (a small JPEG as text) or one of our own photos, never any other address
    const photoOk = photo === null || (photo.length <= 1_000_000 && /^(data:image\/jpeg;base64,[A-Za-z0-9+/=]+|\/posters\/[a-z]+\.webp)$/.test(photo))
    if (!photoOk) throw invalid('This photo cannot be used. Try another one.')
    const rows = layout.categories.flatMap((c) => c.rows)
    const good = rows.length === layout.rows && new Set(rows).size === rows.length && layout.rows >= 1 && layout.rows <= 26 &&
      layout.seatsPerRow >= 1 && layout.seatsPerRow <= 30 && layout.categories.every((c) => c.name && c.price > 0)
    if (!good) throw invalid('Check the rows, seats and prices.')
    const event = { id: crypto.randomUUID(), title, type, venue, startsAt, photo, organiserId: user.id, layout }
    ctx.db.events.push(event)
    ctx.db.seats.push(...makeSeats(event))
    return ok(event, 201)
  },

  // --- Waiting room ---
  'POST /events/:id/queue': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const event = findEvent(ctx.db, ctx.id)
    if (isAdmitted(ctx.db, event.id, user.id)) return ok({ position: 0 })
    const queue = (ctx.db.queues[event.id] ??= [])
    if (queue.length === 0) {
      for (let i = 1; i <= SIMULATED_USERS; i++) queue.push({ userId: `simulated${i}`, simulated: true })
    }
    // Joining twice keeps the first place, like Redis ZADD NX
    if (!positionOf(queue, user.id)) queue.push({ userId: user.id })
    return ok({ position: positionOf(queue, user.id) })
  },
  'GET /events/:id/queue': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const event = findEvent(ctx.db, ctx.id)
    return ok({ position: positionOf(ctx.db.queues[event.id] ?? [], user.id), admitted: isAdmitted(ctx.db, event.id, user.id) })
  },

  // --- Seats ---
  'GET /events/:id/seats': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const event = findEvent(ctx.db, ctx.id)
    requireAdmitted(ctx.db, event.id, user)
    return ok(ctx.db.seats.filter((s) => s.eventId === event.id).map((s) => {
      const mine = s.status === 'held' && s.holdBy === user.id && !isExpired(s)
      // holdBy is never sent
      return { id: s.id, seatNo: s.seatNo, category: s.category, price: s.price, status: s.status, mine, ...(mine && { holdExpiresAt: s.holdExpiresAt }) }
    }))
  },
  'POST /seats/:id/hold': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const seat = findSeat(ctx.db, ctx.id)
    requireAdmitted(ctx.db, seat.eventId, user)
    // One held seat per event
    const other = ctx.db.seats.find((s) => s.eventId === seat.eventId && s.status === 'held' && s.holdBy === user.id)
    if (other && !isExpired(other)) throw new MockError(409, 'HOLD_LIMIT', `You already hold seat ${other.seatNo}. Pay for it or release it first.`)
    if (other) freeSeat(other)
    // The same condition as the hold query in section 8. The lock in withDb makes it atomic.
    const free = seat.status === 'available' || (seat.status === 'held' && isExpired(seat))
    if (!free) throw new MockError(409, 'SEAT_UNAVAILABLE', 'This seat was just taken.')
    holdFor(seat, user.id)
    log(ctx.db, 'HELD', user.id, seat)
    return ok({ seatNo: seat.seatNo, holdExpiresAt: seat.holdExpiresAt })
  },
  'POST /seats/:id/release': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const seat = findSeat(ctx.db, ctx.id)
    if (seat.status !== 'held' || seat.holdBy !== user.id) throw new MockError(409, 'NOT_HOLDER', 'You are not holding this seat.')
    log(ctx.db, 'RELEASED', user.id, seat)
    freeSeat(seat)
    return ok({ released: true })
  },

  // --- Bookings ---
  'POST /bookings': (ctx) => {
    const { db, body: { seatId, idempotencyKey, payOk } } = ctx
    const user = requireRole(ctx, 'customer')
    if (!idempotencyKey || typeof payOk !== 'boolean') throw invalid('idempotencyKey and payOk are required.')
    // A repeated key returns the first booking instead of making a second
    const same = db.bookings.find((b) => b.idempotencyKey === idempotencyKey && b.userId === user.id)
    if (same) return ok(bookingView(db, same))

    // Recheck the holder and the expiry, as in the section 8 transaction
    const seat = findSeat(db, seatId)
    const mine = seat.holdBy === user.id
    if (seat.status === 'available' || (mine && seat.status === 'held' && isExpired(seat))) throw new MockError(409, 'HOLD_EXPIRED', 'Your hold has ended.')
    if (seat.status !== 'held' || !mine) throw new MockError(409, 'NOT_HOLDER', 'This seat is held by someone else.')

    const now = new Date().toISOString()
    if (!payOk) {
      db.payments.push({ bookingId: null, amount: seat.price, status: 'mock-failed', createdAt: now })
      log(db, 'PAYMENT_FAILED', user.id, seat)
      freeSeat(seat)
      return ok({ released: true })
    }
    const booking = { id: crypto.randomUUID(), userId: user.id, eventId: seat.eventId, seatId, idempotencyKey, status: 'confirmed', createdAt: now }
    db.bookings.push(booking)
    db.payments.push({ bookingId: booking.id, amount: seat.price, status: 'mock-paid', createdAt: now })
    log(db, 'BOOKED', user.id, seat, booking.id)
    setSeat(seat, { status: 'booked', bookingId: booking.id, holdBy: null, holdExpiresAt: null })
    return ok(bookingView(db, booking), 201)
  },
  'GET /bookings/me': (ctx) => {
    const user = requireRole(ctx, 'customer')
    const own = ctx.db.bookings.filter((b) => b.userId === user.id).toReversed() // newest first
    return ok(own.map((b) => bookingView(ctx.db, b)))
  },

  // --- Organiser ---
  'GET /organiser/events': (ctx) => {
    const user = requireRole(ctx, 'organiser', 'admin')
    return ok(ctx.db.events.filter((e) => user.role === 'admin' || e.organiserId === user.id))
  },
  'GET /organiser/events/:id/analytics': (ctx) => {
    const user = requireRole(ctx, 'organiser', 'admin')
    const event = findEvent(ctx.db, ctx.id)
    if (user.role !== 'admin' && event.organiserId !== user.id) throw new MockError(403, 'FORBIDDEN', 'This event belongs to another organiser.')
    const counts = { available: 0, held: 0, booked: 0, bookedValue: 0 }
    for (const seat of ctx.db.seats.filter((s) => s.eventId === event.id)) {
      counts[seat.status]++
      if (seat.status === 'booked') counts.bookedValue += seat.price
    }
    return ok(counts)
  },

  // --- Admin ---
  'GET /admin/audit': (ctx) => {
    requireRole(ctx, 'admin')
    const { db } = ctx
    return ok(db.audit.toReversed().map((entry) => { // newest first
      const seat = findSeat(db, entry.seatId)
      return {
        ...entry, seatNo: seat.seatNo, eventTitle: findEvent(db, seat.eventId).title,
        userName: db.users.find((u) => u.id === entry.userId)?.name ?? 'Simulated user',
      }
    }))
  },
  'GET /admin/users': (ctx) => {
    requireRole(ctx, 'admin')
    return ok(ctx.db.users.map(publicUser))
  },
}

// Finds the route for a path and reads its :id, e.g. /events/e1 fits /events/:id.
function findRoute(method, path) {
  for (const [key, handler] of Object.entries(routes)) {
    const [routeMethod, pattern] = key.split(' ')
    const match = path.match(new RegExp(`^${pattern.replace(':id', '([^/]+)')}$`))
    if (routeMethod === method && match) return { handler, id: match[1] }
  }
  throw new MockError(404, 'NOT_FOUND', `The mock has no ${method} ${path}.`)
}

// Same inputs and output as realSend in api.js.
export async function mockSend(method, path, body, token) {
  startWorker()
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS))
  if (!navigator.onLine) throw new Error('offline')
  try {
    const { handler, id } = findRoute(method, path)
    return await withDb((db) => handler({ db, id, body, token }))
  } catch (err) {
    if (!(err instanceof MockError)) {
      console.error(err) // a bug in the mock, not an API error
      throw err
    }
    return { status: err.status, data: { error: { code: err.code, message: err.message } } }
  }
}

// Demo only: a simulated user takes a seat, but no live message is sent, so this
// window still shows it as free and its own hold request loses.
export const mockRival = (seatId) => withDb((db) => {
  const seat = findSeat(db, seatId)
  if (seat.status === 'available') holdFor(seat, 'simulated-rival')
  outbox = []
})

// --- Fake Socket.IO ---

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
    // Like the real server: only admitted users get into the room, and the answer says so
    async emit(event, { eventId }, answer) {
      if (event !== 'event:join') return
      let result
      try {
        result = await withDb((db) => {
          if (!db.events.some((e) => e.id === eventId)) return { ok: false, code: 'NOT_FOUND' }
          return isAdmitted(db, eventId, userId) ? { ok: true } : { ok: false, code: 'NOT_ADMITTED' }
        })
      } catch {
        result = { ok: false, code: 'SERVER_ERROR' }
      }
      if (!navigator.onLine) return // the answer is lost
      if (result.ok) joined.add(eventId)
      answer?.(result)
    },
    disconnect() {
      clearTimeout(firstConnect)
      channel.close()
      window.removeEventListener('offline', goOffline)
      window.removeEventListener('online', goOnline)
    },
  }
}
