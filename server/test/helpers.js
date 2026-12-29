// Shared by the tests: starts a test server, sends requests, and cleans up safely.
process.env.NODE_ENV = 'test' // must come before config.js loads, so the imports below are dynamic
const { createServer } = await import('node:http')
const { default: mongoose } = await import('mongoose')
const { createApp } = await import('../src/app.js')
const { connectMongo, createIndexes } = await import('../src/db.js')
const { connectRedis, redis } = await import('../src/redis.js')
const { makeToken } = await import('../src/middleware/auth.js')
const { User } = await import('../src/models/User.js')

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
let address

// Port 0 = any free port, so tests also work while the real server is running
export async function listen(pings) {
  server?.close()
  server = createServer(createApp(pings))
  await new Promise((resolve) => server.listen(0, resolve))
  address = `http://localhost:${server.address().port}`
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
