// M8 is done when positions go down as others are let in, and nobody gets to the seats
// without being admitted. Most tests use the real Redis, and lose its replies on purpose.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { after, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import mongoose from 'mongoose'
import { eventOf, listen, makeEvents, makeUser, send, startTests, stopTests } from './helpers.js'
import { clearDemoKeys, simulatedUsersAhead } from '../scripts/simulatedUsers.js'
import { config } from '../src/config.js'
import { reason, StartupError } from '../src/errors.js'
import { makeToken } from '../src/middleware/auth.js'
import { checkHashTags, keyOf, redis } from '../src/redis.js'
import { admittedKey, joinsKey, queueKey } from '../src/services/waitingRoom.js'

const FULL_MS = 10_000 // how long an admission lasts in this file
before(async () => {
  await startTests()
  config.admitTtlSeconds = FULL_MS / 1000
  config.admitBatch = 2
})
after(stopTests)

// --- Tools ---

const newId = () => new mongoose.Types.ObjectId().toString()
const upTo = (n) => Array.from({ length: n }, (_, i) => i + 1)
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1000, `${actual} is not near ${expected}`)

// A copy of the waiting room with an empty memory, like a server that has just started
let copies = 0
const newServer = () => import(`../src/services/waitingRoom.js?copy=${++copies}`)

// Loses the replies to the next MULTIs. 'ran': Redis did the work. 'not-run': it never got it.
function loseReplies(t, kinds) {
  const left = [...kinds]
  const realMulti = redis.multi.bind(redis)
  t.mock.method(redis, 'multi', () => {
    const multi = realMulti()
    const kind = left.shift()
    if (!kind) return multi
    const realExec = multi.exec.bind(multi)
    multi.exec = async () => {
      if (kind === 'ran') await realExec()
      return new Promise(() => {})
    }
    return multi
  })
}

// The same for the join script
function loseJoinReplies(t, kinds) {
  const left = [...kinds]
  const realEval = redis.eval.bind(redis)
  t.mock.method(redis, 'eval', async (...args) => {
    const kind = left.shift()
    if (!kind) return realEval(...args)
    if (kind === 'ran') await realEval(...args)
    return new Promise(() => {})
  })
}

// An event with an empty queue, some user ids, and a look at what Redis really holds
async function emptyQueue(count, eventId = newId()) {
  await redis.del(keyOf('queues')) // so the worker sees only this queue
  const server = await newServer()
  const users = Array.from({ length: count }, newId)
  const told = []
  const tell = (userId, event) => { if (event === 'queue:admitted') told.push(userId) }
  async function look() {
    const left = await Promise.all(users.map((userId) => redis.pTTL(admittedKey(eventId, userId))))
    const places = await redis.zRangeWithScores(queueKey(eventId), 0, -1)
    return {
      queue: places.map((place) => place.value),
      numbers: places.map((place) => place.score),
      lastNumber: Number(await redis.get(joinsKey(eventId))),
      admitted: users.filter((_, i) => left[i] > 0),
      msLeft: left[0], // of the first user's admission
      endsAt: Date.now() + left[0],
    }
  }
  return { server, eventId, users, told, tell, look }
}

// The same, with five users who have joined in order
async function newQueue() {
  const queue = await emptyQueue(5)
  for (const userId of queue.users) await queue.server.joinQueue(queue.eventId, userId)
  return queue
}

async function newEventId() {
  const [[seatId]] = await makeEvents(1)
  return eventOf(seatId)
}
const joinByRequest = (eventId, userId) =>
  send('POST', `/events/${eventId}/queue`, { token: makeToken({ id: userId, role: 'customer' }) })

// Collects what would be printed in the terminal
function catchPrinted(t) {
  const { mock } = t.mock.method(console, 'error', () => {})
  return () => mock.calls.map((call) => call.arguments.join(' ')).join('\n')
}

// Runs a new Node process in server/, and gives { stdout, stderr } or rejects
const runNode = (args, env) => promisify(execFile)(process.execPath, args, {
  cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, ...env }, timeout: 30_000,
})
const runCode = (code, env) => runNode(['--input-type=module', '-e', code], env)

// --- Lost replies while letting users in ---

for (const kinds of [['ran'], ['not-run'], ['not-run', 'ran', 'ran']]) {
  test(`admission with lost replies (${kinds.join(', ')}): the same users are tried again`, async (t) => {
    const { server, users, told, tell, look } = await newQueue()
    const [a, b, c, d, e] = users
    loseReplies(t, kinds)
    let endsAt = null // known once the admission really ran
    for (const kind of kinds) {
      await assert.rejects(server.admit(tell), /TIMEOUT/)
      const now = await look()
      if (kind === 'ran') endsAt ??= now.endsAt
      assert.deepEqual(now.admitted, endsAt ? [a, b] : [])
      assert.deepEqual(now.queue, endsAt ? [c, d, e] : [a, b, c, d, e])
      assert.deepEqual(told, []) // nobody is told before Redis has answered
    }

    await server.admit(tell)
    const later = await look()
    assert.deepEqual(later.admitted, [a, b])
    assert.deepEqual(later.queue, [c, d, e])
    assert.deepEqual(told, [a, b])
    if (endsAt) near(later.endsAt, endsAt) // a retry does not make it longer
    else near(later.msLeft, FULL_MS)

    await server.admit(tell)
    assert.deepEqual(told, [a, b, c, d])
    assert.deepEqual((await look()).queue, [e])
  })
}

test('after a long outage the same users still come first, with a full admission', async (t) => {
  const { server, eventId, users, told, tell, look } = await newQueue()
  const [a, b, c, d, e] = users
  loseReplies(t, ['ran'])
  await assert.rejects(server.admit(tell), /TIMEOUT/)
  await wait(FULL_MS)
  assert.deepEqual((await look()).admitted, []) // it has expired, and they never knew
  await server.joinQueue(eventId, b)
  await server.joinQueue(eventId, a)
  assert.deepEqual((await look()).queue, [c, d, e, b, a])

  await server.admit(tell)
  const later = await look()
  assert.deepEqual(later.admitted, [a, b])
  assert.deepEqual(later.queue, [c, d, e]) // their second places are gone
  assert.deepEqual(told, [a, b])
  near(later.msLeft, FULL_MS)
  await server.admit(tell)
  assert.deepEqual(told, [a, b, c, d])
})

for (const kind of ['ran', 'not-run']) {
  test(`a server restart before the retry (${kind}) loses nobody`, async (t) => {
    const { server, eventId, users, told, tell, look } = await newQueue()
    const [a, b, c, d, e] = users
    loseReplies(t, [kind])
    await assert.rejects(server.admit(tell), /TIMEOUT/)
    const restarted = await newServer()
    const now = await look()
    if (kind === 'ran') {
      assert.deepEqual(now.admitted, [a, b])
      assert.deepEqual(now.queue, [c, d, e])
      assert.equal(await restarted.joinQueue(eventId, a), 0) // their pages find out by joining again
      assert.equal(await restarted.joinQueue(eventId, b), 0)
    } else {
      assert.deepEqual(now.queue, [a, b, c, d, e])
    }
    await restarted.admit(tell)
    assert.deepEqual(told, kind === 'ran' ? [c, d] : [a, b])
  })
}

test('if the admission expired during a restart, users can join again at the end', async (t) => {
  const { server, eventId, users, told, tell, look } = await newQueue()
  const [a, b, c, d, e] = users
  loseReplies(t, ['ran'])
  await assert.rejects(server.admit(tell), /TIMEOUT/)
  assert.deepEqual(told, [])
  await wait(FULL_MS)
  const restarted = await newServer()
  const now = await look()
  assert.deepEqual(now.admitted, [])
  assert.deepEqual(now.queue, [c, d, e])

  assert.equal(await restarted.joinQueue(eventId, a), 4)
  assert.equal(await restarted.joinQueue(eventId, b), 5)
  assert.equal(await restarted.joinQueue(eventId, a), 4)
  assert.deepEqual((await look()).queue, [c, d, e, a, b])
  for (const expected of [[c, d], [c, d, e, a], [c, d, e, a, b]]) {
    await restarted.admit(tell)
    assert.deepEqual(told, expected)
  }
  const end = await look()
  assert.deepEqual(end.queue, [])
  assert.deepEqual(end.admitted, users)
  await restarted.admit(tell)
  assert.equal(told.length, 5)
})

// --- Joining ---

test('50 users who join at once get 50 different places, and are let in in that order', async () => {
  const { server, eventId, users, told, tell, look } = await emptyQueue(50, await newEventId())
  const replies = await Promise.all(users.map((userId) => joinByRequest(eventId, userId)))
  assert.ok(replies.every((reply) => reply.status === 200))
  const { queue, numbers } = await look()
  assert.deepEqual(numbers, upTo(50))
  const positions = replies.map((reply) => reply.data.position)
  assert.deepEqual(positions.toSorted((x, y) => x - y), upTo(50))
  users.forEach((userId, i) => assert.equal(queue[positions[i] - 1], userId))

  for (let i = 0; i < 25; i++) await server.admit(tell)
  assert.deepEqual(told, queue)
  assert.deepEqual((await look()).queue, [])
})

test('one user who joins 10 times at once gets one place', async () => {
  const { server, eventId, users: [a, b], look } = await emptyQueue(2, await newEventId())
  await server.joinQueue(eventId, a)
  const replies = await Promise.all(upTo(10).map(() => joinByRequest(eventId, b)))
  for (const reply of replies) assert.deepEqual(reply.data, { position: 2 })
  const { queue, numbers, lastNumber } = await look()
  assert.deepEqual(queue, [a, b])
  assert.deepEqual(numbers, [1, 2])
  assert.equal(lastNumber, 2)
})

for (const kind of ['ran', 'not-run']) {
  test(`a join with a lost reply (${kind}) can be repeated safely`, async (t) => {
    const { server, eventId, users: [a, b, c], look } = await emptyQueue(3)
    const ran = kind === 'ran'
    await server.joinQueue(eventId, a)
    loseJoinReplies(t, [kind])
    await assert.rejects(server.joinQueue(eventId, b), /TIMEOUT/)
    assert.deepEqual((await look()).queue, ran ? [a, b] : [a])
    await server.joinQueue(eventId, c)
    assert.equal(await server.joinQueue(eventId, b), ran ? 2 : 3)
    assert.equal(await server.joinQueue(eventId, b), ran ? 2 : 3)
    const { queue, numbers } = await look()
    assert.deepEqual(queue, ran ? [a, b, c] : [a, c, b])
    assert.deepEqual(numbers, [1, 2, 3])
  })
}

test('someone already admitted gets 0, and an old place is removed', async () => {
  const { server, eventId, users: [a], look } = await emptyQueue(1)
  await server.joinQueue(eventId, a)
  await redis.set(admittedKey(eventId, a), '1', { expiration: { type: 'EX', value: 10 } })
  assert.equal(await server.joinQueue(eventId, a), 0)
  assert.deepEqual((await look()).queue, [])
})

test('a queue is registered before anyone joins it, so the worker always knows it', async (t) => {
  const { server, eventId, users: [a], told, tell, look } = await emptyQueue(1)
  const { mock } = t.mock.method(redis, 'sAdd', async () => { throw new Error('made to fail by the test') })
  await assert.rejects(server.joinQueue(eventId, a), /made to fail/)
  assert.deepEqual((await look()).queue, [])
  mock.restore()

  loseJoinReplies(t, ['not-run'])
  await assert.rejects(server.joinQueue(eventId, a), /TIMEOUT/)
  assert.ok(await redis.sIsMember(keyOf('queues'), eventId))
  await server.admit(tell) // an empty queue does no harm
  assert.deepEqual(told, [])
  assert.equal(await server.joinQueue(eventId, a), 1)
})

// --- Simulated users of npm run demo ---

test('five people who open a new demo at once all come after the same 12 simulated users', async () => {
  const { server, eventId, users, look } = await emptyQueue(5)
  server.setUsersAhead(simulatedUsersAhead)
  const positions = await Promise.all(users.map((userId) => server.joinQueue(eventId, userId)))
  assert.deepEqual(positions.toSorted((x, y) => x - y), [13, 14, 15, 16, 17])
  const { queue, numbers } = await look()
  assert.deepEqual(numbers, upTo(17))
  assert.equal(queue[0], 'simulated-user-01')
  assert.equal(queue[11], 'simulated-user-12')
  users.forEach((userId, i) => assert.equal(queue[positions[i] - 1], userId))
})

test('adding the simulated users again changes nothing', async () => {
  const { server, eventId, users: [a, b, c], told, tell, look } = await emptyQueue(3)
  server.setUsersAhead(simulatedUsersAhead)
  assert.equal(await server.joinQueue(eventId, a), 13)
  const simulated = (await look()).queue.slice(0, 12)
  await server.admit(tell)
  const { queue: waiting } = await look()
  const firstKey = admittedKey(eventId, simulated[0])
  const msBefore = await redis.pTTL(firstKey)

  server.setUsersAhead(async () => simulated) // as if b's check was made before a joined
  assert.equal(await server.joinQueue(eventId, b), 12)
  const now = await look()
  assert.deepEqual(now.queue, [...waiting, b])
  assert.equal(now.lastNumber, 14)
  const msAfter = await redis.pTTL(firstKey)
  assert.ok(msAfter > 0 && msAfter <= msBefore, 'the admission was deleted or renewed')

  server.setUsersAhead(simulatedUsersAhead)
  for (let i = 0; i < 6; i++) await server.admit(tell)
  assert.deepEqual(told, [...simulated, a, b])
  assert.equal(await server.joinQueue(eventId, c), 1) // simulated users come only once per event
})

for (const kind of ['ran', 'not-run']) {
  test(`the first demo join with a lost reply (${kind}) can be repeated safely`, async (t) => {
    const { server, eventId, users: [a], look } = await emptyQueue(1)
    server.setUsersAhead(simulatedUsersAhead)
    loseJoinReplies(t, [kind])
    await assert.rejects(server.joinQueue(eventId, a), /TIMEOUT/)
    assert.equal((await look()).queue.length, kind === 'ran' ? 13 : 0)
    assert.equal(await server.joinQueue(eventId, a), 13)
    assert.deepEqual((await look()).numbers, upTo(13))
  })
}

test('simulated users cannot log in, and never reach MongoDB', async () => {
  const eventId = await newEventId()
  const { server, users: [a] } = await emptyQueue(1, eventId)
  server.setUsersAhead(simulatedUsersAhead)
  await server.joinQueue(eventId, a)
  for (let i = 0; i < 7; i++) await server.admit(() => {})

  const body = { email: 'simulated-user-01', password: 'password' }
  assert.notEqual((await send('POST', '/auth/login', { body })).status, 200)
  assert.equal((await joinByRequest(eventId, 'simulated-user-01')).status, 401) // even with a signed token
  const { db } = mongoose.connection
  for (const { name } of await db.listCollections().toArray()) {
    const everything = JSON.stringify(await db.collection(name).find().toArray())
    assert.ok(!everything.includes('simulated-user'), `found in ${name}`)
  }
})

test('the demo clears only keys that start with "demo:"', async () => {
  // A stand-in for Redis, so the real demo keys are never touched
  const keys = ['demo:queue:1', 'queue:1', 'test:x', 'demonstration']
  const deleted = []
  const client = { async* scanIterator() { yield keys }, del: async (key) => { deleted.push(key) } }
  for (const prefix of ['', 'test:', 'demo', 'demo:x']) {
    await assert.rejects(clearDemoKeys(client, prefix), /Refusing to delete/)
  }
  assert.deepEqual(deleted, [])
  await clearDemoKeys(client, 'demo:')
  assert.deepEqual(deleted, ['demo:queue:1'])

  const broken = { async* scanIterator() { yield []; throw new Error('lost connection to 10.1.2.3:6379') } }
  await assert.rejects(clearDemoKeys(broken, 'demo:'), (err) =>
    err instanceof StartupError && err.message === 'The old demo keys could not be cleared (Error).')
})

test('the demo never runs in production, and only the demo gets the prefix "demo:"', async () => {
  await assert.rejects(runNode(['scripts/demo.js'], { NODE_ENV: 'production' }), /never runs in production/)

  const code = "const { config } = await import('./src/config.js'); console.log(JSON.stringify(config.redisPrefix))"
  const prefixWith = async (env) => JSON.parse((await runCode(code, { NODE_ENV: '', DEMO_QUEUE: '', ...env })).stdout)
  assert.equal(await prefixWith({}), '')
  assert.equal(await prefixWith({ DEMO_QUEUE: 'true' }), 'demo:')
  assert.equal(await prefixWith({ DEMO_QUEUE: 'true', REDIS_PREFIX: 'other:' }), 'demo:')
  await assert.rejects(prefixWith({ DEMO_QUEUE: 'true', NODE_ENV: 'production' }), /never runs in production/)
})

// --- The whole waiting room, through the API ---

test('positions go down, and only admitted users reach the seats', async (t) => {
  const [[seat1, seat2]] = await makeEvents(1, 2)
  const eventId = await eventOf(seat1)
  const { server } = await emptyQueue(0, eventId)
  await listen({ naive: true })
  const people = []
  for (let i = 0; i < 5; i++) people.push(await makeUser('customer'))
  const [a, b] = people

  const place = async ({ token }) => (await send('GET', `/events/${eventId}/queue`, { token })).data
  const list = ({ token }) => send('GET', `/events/${eventId}/seats`, { token })
  const hold = ({ token }) => send('POST', `/seats/${seat1}/hold`, { token })
  const naiveHold = ({ token }) => send('POST', `/naive/seats/${seat2}/hold`, { token })
  async function assertRefused(user) {
    for (const request of [list, hold, naiveHold]) {
      const { status, data } = await request(user)
      assert.equal(status, 403)
      assert.equal(data.error.code, 'NOT_ADMITTED')
    }
  }

  assert.deepEqual(await place(a), { position: 0, admitted: false }) // never joined
  for (const [i, { token }] of people.entries()) {
    assert.deepEqual((await send('POST', `/events/${eventId}/queue`, { token })).data, { position: i + 1 })
  }
  await assertRefused(a)

  const positions = new Map()
  await server.admit((userId, event, payload) => { if (event === 'queue:position') positions.set(userId, payload) })
  // a was away and got no message, but sees it when asking
  assert.deepEqual(await place(a), { position: 0, admitted: true })
  for (const [i, user] of people.slice(2).entries()) {
    assert.deepEqual(positions.get(user.id), { eventId, position: i + 1 })
    assert.deepEqual(await place(user), { position: i + 1, admitted: false })
  }
  assert.equal((await list(a)).status, 200)
  assert.equal((await hold(a)).status, 200)
  assert.equal((await naiveHold(b)).status, 200)
  await assertRefused(people[2])

  // The admissions end. Nothing new is allowed, but what they hold is still theirs.
  for (const user of [a, b]) await redis.expire(admittedKey(eventId, user.id), 1)
  await wait(1500)
  await assertRefused(a)
  const body = { seatId: seat1, idempotencyKey: 'after the end', payOk: true }
  assert.equal((await send('POST', '/bookings', { token: a.token, body })).status, 201)
  assert.equal((await send('POST', `/seats/${seat2}/release`, { token: b.token })).status, 200)

  // Redis does not answer: an error within about 2 seconds, never a way in
  t.mock.method(console, 'error', () => {})
  t.mock.method(redis, 'exists', () => new Promise(() => {}))
  t.mock.method(redis, 'sAdd', () => new Promise(() => {}))
  for (const request of [list, ({ id }) => joinByRequest(eventId, id)]) {
    const start = performance.now()
    const { status, data } = await request(people[2])
    assert.equal(status, 500)
    assert.equal(data.error.code, 'SERVER_ERROR')
    assert.ok(performance.now() - start < 3500)
  }
})

// --- A sharded database. These errors are imitated, not from a real sharded Redis. ---

const SHARD_ERRORS = {
  MOVED: 'MOVED 1234 10.1.2.3:6379',
  CROSSSLOT: "CROSSSLOT Keys in request don't hash to the same slot",
}
const tagOf = (key) => key.match(/\{(.*?)\}/)[1]

test('one script or MULTI uses only keys with the same hash tag', async (t) => {
  const { server, eventId, users: [a, b] } = await emptyQueue(2)
  server.setUsersAhead(simulatedUsersAhead)
  const evals = t.mock.method(redis, 'eval')
  await server.joinQueue(eventId, a)
  const { keys } = evals.mock.calls[0].arguments[1]
  assert.equal(keys.length, 15) // queue, counter, 12 simulated users and a
  for (const key of keys) assert.equal(tagOf(key), eventId)

  const used = []
  const realMulti = redis.multi.bind(redis)
  t.mock.method(redis, 'multi', () => {
    const multi = realMulti()
    for (const name of ['set', 'zRem']) {
      const real = multi[name].bind(multi)
      multi[name] = (key, ...rest) => { used.push(key); return real(key, ...rest) }
    }
    return multi
  })
  await server.letIn(eventId, [a, b])
  assert.equal(used.length, 3)
  for (const key of used) assert.equal(tagOf(key), eventId)
})

test('the startup check reads 20 pairs of keys with the same tag', async () => {
  const calls = []
  await checkHashTags({ eval: async (script, { keys }) => { calls.push({ script, keys }); return 0 } })
  assert.equal(calls.length, 20)
  assert.equal(new Set(calls.map(({ keys }) => tagOf(keys[0]))).size, 20)
  for (const { script, keys } of calls) {
    assert.equal(keys.length, 2)
    assert.equal(tagOf(keys[0]), tagOf(keys[1]))
    assert.deepEqual(script.match(/redis\.call\('\w+'/g), ["redis.call('EXISTS'"]) // it only reads
  }
})

for (const [code, original] of Object.entries(SHARD_ERRORS)) {
  test(`${code} at startup stops the server with a clear message`, async () => {
    let calls = 0
    const client = { eval: async () => { if (++calls === 7) throw new Error(original); return 0 } } // one of 20 is enough
    await assert.rejects(checkHashTags(client), (err) => {
      assert.ok(err instanceof StartupError)
      assert.match(err.message, new RegExp(`^${code}: .*Redis`))
      assert.ok(!err.message.includes(original))
      return true
    })
  })

  test(`${code} during a join: SERVER_ERROR, and no place`, async (t) => {
    const { eventId, users: [a], look } = await emptyQueue(1, await newEventId())
    const printed = catchPrinted(t)
    const { mock } = t.mock.method(redis, 'eval', async () => { throw new Error(original) })
    const { status, data } = await joinByRequest(eventId, a)
    assert.equal(status, 500)
    assert.equal(data.error.code, 'SERVER_ERROR')
    mock.restore()
    assert.deepEqual((await look()).queue, [])
    assert.match(printed(), new RegExp(`Redis problem: ${code}: `))
    assert.ok(!printed().includes(original))
  })

  for (const way of ['the error itself', 'listed in replies']) {
    test(`${code} during an admission (${way}): nobody is told, and the same users come first`, async (t) => {
      const { server, users, told, tell } = await newQueue()
      const [a, b] = users
      const printed = catchPrinted(t)
      const direct = new Error(original)
      const thrown = way === 'the error itself' ? direct : Object.assign(new Error('2 commands failed'), { replies: [null, direct] })
      const { mock } = t.mock.method(redis, 'multi', () => ({
        set() { return this }, zRem() { return this }, exec: async () => { throw thrown },
      }))
      await assert.rejects(server.admit(tell), { code })
      assert.deepEqual(told, [])
      assert.match(printed(), new RegExp(`Redis problem: ${code}: `))
      assert.ok(!printed().includes(original))
      mock.restore()
      await server.admit(tell)
      assert.deepEqual(told, [a, b])
    })
  }
}

// --- What is printed ---

test('reason() gives a short cause for anything that can be thrown', () => {
  const noMessage = new Error('x')
  noMessage.message = undefined
  const unreadable = new Proxy({}, { get() { throw new Error('cannot be read') } })
  const cases = [
    [null, 'Unknown error'],
    [undefined, 'Unknown error'],
    ['MOVED 1234 10.1.2.3:6379', 'Unknown error'], // a string could be a full message
    [noMessage, 'Error'],
    [Object.assign(new Error('E11000 duplicate key'), { code: 11000 }), 11000], // stays a number
    [unreadable, 'Unknown error'],
    [Object.assign(new Error('connect ECONNREFUSED 10.1.2.3:6379'), { code: 'ECONNREFUSED' }), 'ECONNREFUSED'],
    [new Error('WRONGPASS invalid username'), 'WRONGPASS'],
    [new TypeError('something about 10.1.2.3'), 'TypeError'],
    [Object.assign(new Error('x'), { code: '10.1.2.3:6379' }), 'Error'], // an address is never a cause
  ]
  for (const [thrown, expected] of cases) assert.strictEqual(reason(thrown), expected)
})

test('a Redis connection error never prints the host, username or password', async () => {
  const code = `
    const { connectRedis } = await import('./src/redis.js')
    const text = await connectRedis().then(() => 'connected', (err) => err.message)
    process.stdout.write(text, () => process.exit())
  `
  // These win over the real settings. Names that end in .invalid never exist.
  const { stdout, stderr } = await runCode(code, {
    REDIS_HOST: 'private-host.invalid', REDIS_PORT: '6379', REDIS_USERNAME: 'private-user',
    REDIS_PASSWORD: 'private-password', REDIS_TLS: 'false',
  })
  assert.match(stdout, /^Cannot connect to Redis \([\w/-]+\)\. Check the REDIS_ settings\.$/)
  assert.match(stderr, /Redis error: /)
  assert.ok(!(stdout + stderr).includes('private-'))
})
