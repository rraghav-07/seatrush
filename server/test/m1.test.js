// M1 is done when a protected route gives 401 without a token and 403 for the wrong role.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import jwt from 'jsonwebtoken'
import { makeUser, send, startTests, stopTests } from './helpers.js'
import { config } from '../src/config.js'
import { User } from '../src/models/User.js'

before(startTests)
after(stopTests)

const ASHA = { name: 'Asha', email: 'Asha@test.example', password: 'correct horse' }

// Checks the status and code of an error reply
function assertError({ status, data }, expectedStatus, code) {
  assert.equal(status, expectedStatus)
  assert.equal(data.error.code, code)
  assert.ok(data.error.message)
}

test('register makes a customer and stores only a hash', async () => {
  // Asking for another role must not work
  const { status, data } = await send('POST', '/auth/register', { body: { ...ASHA, role: 'admin' } })
  assert.equal(status, 201)
  assert.deepEqual(Object.keys(data.user).sort(), ['createdAt', 'email', 'id', 'name', 'role'])
  assert.equal(data.user.role, 'customer')
  const saved = await User.findById(data.user.id)
  assert.match(saved.passwordHash, /^\$2b\$10\$/) // a bcrypt hash

  const { sub, role, iat, exp } = jwt.verify(data.token, config.jwtSecret)
  assert.deepEqual({ sub, role, seconds: exp - iat }, { sub: data.user.id, role: 'customer', seconds: 3600 })
})

test('the same email in other letters is refused', async () => {
  assertError(await send('POST', '/auth/register', { body: { ...ASHA, email: 'ASHA@test.example' } }), 400, 'VALIDATION')
})

test('bad register details are refused', async () => {
  const bad = [
    undefined, {}, { ...ASHA, name: ' ' }, { ...ASHA, email: 'no-at-sign' },
    { ...ASHA, email: 'b@test.example', password: '1234567' }, { ...ASHA, email: 'b@test.example', password: 'x'.repeat(73) },
  ]
  for (const body of bad) assertError(await send('POST', '/auth/register', { body }), 400, 'VALIDATION')
  assert.equal(await User.countDocuments(), 1)
})

test('login works, and refuses a wrong password, email or type', async () => {
  const { email, password } = ASHA
  const { status, data } = await send('POST', '/auth/login', { body: { email, password } })
  assert.equal(status, 200)
  assert.ok(data.token)
  assert.equal(data.user.name, 'Asha')
  assert.equal('passwordHash' in data.user, false)

  const bad = [{ email, password: 'wrong' }, { email: 'x@test.example', password }, { email: { $gt: '' }, password }, undefined]
  for (const body of bad) assertError(await send('POST', '/auth/login', { body }), 401, 'UNAUTHENTICATED')
})

test('a protected route gives 401 without a good token', async () => {
  const { id } = await makeUser('organiser')
  const sign = (secret, expiresIn) => jwt.sign({ role: 'organiser' }, secret, { subject: id, expiresIn })
  for (const token of [undefined, 'nonsense', sign('another secret', '1h'), sign(config.jwtSecret, -10)]) {
    assertError(await send('POST', '/events', { body: {}, token }), 401, 'UNAUTHENTICATED')
  }
})

test('a protected route gives 403 for the wrong role', async () => {
  const { token } = await makeUser('customer')
  assertError(await send('POST', '/events', { body: {}, token }), 403, 'FORBIDDEN')
})
