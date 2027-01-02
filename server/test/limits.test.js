// The limits for login and sign-up: 5 wrong passwords per email and address, 100 per address,
// and 100 sign-ups per address. The server here acts as if it runs on Render, so each test can
// have visitors of its own. 203.0.113.x and 2001:db8:: are addresses reserved for examples.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import bcrypt from 'bcrypt'
import { getAddress, listen, startTests, stopTests } from './helpers.js'
import { toCounted } from '../src/middleware/visitorAddress.js'
import { User } from '../src/models/User.js'
import { keyOf, redis } from '../src/redis.js'
import { giveBack, loginCounters, signupCounters, takePlace } from '../src/services/rateLimit.js'

before(async () => {
  await startTests()
  await listen({ behindRender: true })
})
after(stopTests)

const PASSWORD = 'correct horse'
let count = 0
const newAddress = () => `203.0.113.${++count}`
async function newUser() {
  const email = `limit${++count}@test.example`
  await User.create({ name: 'Asha', email, passwordHash: await bcrypt.hash(PASSWORD, 4) }) // 4: fast, only for tests
  return email
}

// Like a visitor at this address. Returns { status, data, retryAfter }.
async function post(path, body, address, headers = {}) {
  const res = await fetch(getAddress() + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(address && { 'CF-Connecting-IP': address }), ...headers },
    body: body && JSON.stringify(body),
  })
  return { status: res.status, data: await res.json(), retryAfter: res.headers.get('retry-after') }
}
const login = (email, password, address, headers) => post('/auth/login', { email, password }, address, headers)
async function wrongLogins(times, email, address) {
  for (let i = 0; i < times; i++) assert.equal((await login(email, 'wrong', address)).status, 401)
}
// The values of these counters in Redis. null = no such key
const values = ({ keys }) => Promise.all(keys.map((key) => redis.get(key)))

test('the 6th wrong login is refused, and then the correct password too', async () => {
  const email = await newUser()
  const address = newAddress()
  await wrongLogins(5, email, address)
  for (const password of ['wrong', PASSWORD]) {
    const { status, data, retryAfter } = await login(email, password, address)
    assert.equal(status, 429)
    assert.deepEqual(Object.keys(data), ['error'])
    assert.equal(data.error.code, 'TOO_MANY_REQUESTS')
    assert.match(data.error.message, /^Too many wrong passwords\. Try again in 1[45] minutes\.$/)
    assert.ok(Number(retryAfter) > 0 && Number(retryAfter) <= 900)
  }
  assert.deepEqual(await values(loginCounters(address, email)), ['5', '5']) // refused tries add nothing
})

test('50 parallel wrong logins: exactly 5 reach the password check', async () => {
  const email = await newUser()
  const address = newAddress()
  const replies = await Promise.all(Array.from({ length: 50 }, () => login(email, 'wrong', address)))
  const withStatus = (status) => replies.filter((reply) => reply.status === status).length
  assert.deepEqual([withStatus(401), withStatus(429)], [5, 45])
})

test('correct logins and server errors are not counted', async (t) => {
  const email = await newUser()
  const address = newAddress()
  for (let i = 0; i < 7; i++) assert.equal((await login(email, PASSWORD, address)).status, 200)
  t.mock.method(console, 'error', () => {}) // the failure below is on purpose
  const broken = t.mock.method(User, 'findOne', async () => { throw new Error('made to fail by the test') })
  assert.equal((await login(email, PASSWORD, address)).status, 500)
  broken.mock.restore()
  assert.deepEqual(await values(loginCounters(address, email)), ['0', '0'])
  await wrongLogins(5, email, address) // still all 5
})

test('a counter ends by itself, and giving back after that makes no new key', async () => {
  const counters = { seconds: 2, keys: [keyOf('limit-test:end')], limits: [1] }
  assert.equal(await takePlace(counters), 0)
  assert.ok(await takePlace(counters) > 0)
  await wait(2500)
  await giveBack(counters)
  assert.deepEqual(await values(counters), [null])
  assert.equal(await takePlace(counters), 0) // free again
})

test('giving back keeps the expiry and never goes below 0', async () => {
  const counters = { seconds: 60, keys: [keyOf('limit-test:zero')], limits: [5] }
  await takePlace(counters)
  await giveBack(counters)
  await giveBack(counters)
  assert.deepEqual(await values(counters), ['0'])
  assert.ok(await redis.ttl(counters.keys[0]) > 0)
})

test('a counter without an expiry gets one, whether it is full or not', async () => {
  for (const value of ['1', '5']) {
    const counters = { seconds: 60, keys: [keyOf(`limit-test:no-expiry-${value}`)], limits: [5] }
    await redis.set(counters.keys[0], value)
    assert.equal(await takePlace(counters) > 0, value === '5')
    const ttl = await redis.ttl(counters.keys[0])
    assert.ok(ttl > 0 && ttl <= 60)
  }
})

test('two users at one address: one is blocked, the other logs in', async () => {
  const [asha, ravi] = [await newUser(), await newUser()]
  const college = newAddress()
  await wrongLogins(5, asha, college)
  assert.equal((await login(asha.toUpperCase(), PASSWORD, college)).status, 429) // other letters, same counter
  assert.equal((await login(ravi, PASSWORD, college)).status, 200)
  assert.equal((await login(asha, PASSWORD, newAddress())).status, 200) // not locked out anywhere else
})

// Acts out 99 earlier tries
const fillTo99 = ({ keys: [perAddress] }) => redis.set(perAddress, '99', { expiration: { type: 'EX', value: 600 } })

test('100 wrong passwords block an address, for every email', async () => {
  const email = await newUser()
  const address = newAddress()
  await fillTo99(loginCounters(address, null))
  await wrongLogins(1, 'nobody@test.example', address)
  assert.equal((await login(email, PASSWORD, address)).status, 429)
  assert.equal((await login(email, PASSWORD, newAddress())).status, 200)
})

test('a login without a text email counts only for the address', async () => {
  const address = newAddress()
  for (const body of [undefined, { password: PASSWORD }, { email: { $gt: '' }, password: PASSWORD }]) {
    assert.equal((await post('/auth/login', body, address)).status, 401)
  }
  const { keys: [perAddress] } = loginCounters(address, null)
  assert.equal(await redis.get(perAddress), '3')
  const all = []
  for await (const found of redis.scanIterator({ MATCH: 'test:login:*' })) all.push(...[found].flat())
  assert.deepEqual(all.filter((key) => key.startsWith(perAddress)), [perAddress])
})

test('100 sign-ups per address, and a badly filled form does not count', async () => {
  const address = newAddress()
  const form = () => ({ name: 'New', email: `new${++count}@test.example`, password: PASSWORD })
  await fillTo99(signupCounters(address))
  assert.equal((await post('/auth/register', { ...form(), password: 'short' }, address)).status, 400)
  assert.equal((await post('/auth/register', form(), address)).status, 201)
  const late = form()
  const { status, data } = await post('/auth/register', late, address)
  assert.equal(status, 429)
  assert.equal(data.error.code, 'TOO_MANY_REQUESTS')
  assert.equal(data.error.message, 'Too many new accounts from your network. Try again in 10 minutes.')
  assert.equal(await User.countDocuments({ email: late.email }), 0)
})

test('a false X-Forwarded-For does not help', async () => {
  const email = await newUser()
  const address = newAddress()
  const statuses = []
  for (let i = 0; i < 6; i++) statuses.push((await login(email, 'wrong', address, { 'X-Forwarded-For': newAddress() })).status)
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429])
})

test('outside Render a false CF-Connecting-IP does not help either', async () => {
  const email = await newUser()
  await listen({ behindRender: false })
  try {
    const statuses = []
    for (let i = 0; i < 6; i++) statuses.push((await login(email, 'wrong', newAddress(), { 'X-Forwarded-For': newAddress() })).status)
    assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429])
  } finally {
    await listen({ behindRender: true })
  }
})

test('on Render without CF-Connecting-IP the limit still holds, with one warning and no address in it', async (t) => {
  const { mock } = t.mock.method(console, 'warn', () => {})
  const email = await newUser()
  await wrongLogins(5, email, null)
  assert.equal((await login(email, 'wrong', null)).status, 429)
  assert.equal(mock.callCount(), 1)
  assert.match(mock.calls[0].arguments.join(' '), /^Warning: CF-Connecting-IP is missing, so all visitors share the login limits$/)
})

test('an IPv6 home counts as one address, and IPv4 stays whole', () => {
  assert.equal(toCounted('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2')
  assert.equal(toCounted('2001:0DB8:0001:2::9'), '2001:db8:1:2')
  assert.equal(toCounted('2001:db8::1'), '2001:db8:0:0')
  assert.notEqual(toCounted('2001:db8:1:3::1'), toCounted('2001:db8:1:2::1'))
  assert.equal(toCounted('::1'), '0:0:0:0')
  assert.equal(toCounted('203.0.113.7'), '203.0.113.7')
  assert.equal(toCounted('::ffff:203.0.113.7'), '203.0.113.7')
})

test('no key contains an email or an address', async () => {
  await wrongLogins(1, 'private@test.example', '203.0.113.250')
  const keys = []
  for await (const found of redis.scanIterator({ MATCH: 'test:*' })) keys.push(...[found].flat())
  const counters = keys.filter((key) => /^test:(login|signup):/.test(key))
  assert.ok(counters.length > 0)
  for (const key of counters) assert.match(key, /^test:(login|signup):\{[0-9a-f]{64}\}(:[0-9a-f]{64})?$/)
})

for (const [kind, answer] of [
  ['refuses', async () => { throw new Error('made to fail by the test') }],
  ['never answers', () => new Promise(() => {})],
]) {
  test(`if Redis ${kind}, login and sign-up give 503 within about 2 seconds`, async (t) => {
    const email = await newUser()
    t.mock.method(console, 'error', () => {})
    t.mock.method(redis, 'eval', answer)
    const started = Date.now()
    const replies = await Promise.all([
      login(email, PASSWORD, newAddress()),
      post('/auth/register', { name: 'New', email: `new${++count}@test.example`, password: PASSWORD }, newAddress()),
    ])
    for (const { status, data } of replies) {
      assert.equal(status, 503)
      assert.equal(data.error.code, 'UNAVAILABLE')
    }
    assert.ok(Date.now() - started < 4000)
  })

  test(`if Redis ${kind} when a place is given back, a correct login still works`, async (t) => {
    const email = await newUser()
    t.mock.method(console, 'error', () => {})
    const realEval = redis.eval.bind(redis)
    let calls = 0
    t.mock.method(redis, 'eval', (...args) => (++calls === 1 ? realEval(...args) : answer())) // the 2nd call gives back
    const { status, data } = await login(email, PASSWORD, newAddress())
    assert.equal(status, 200)
    assert.ok(data.token)
    assert.equal(calls, 2)
  })
}
