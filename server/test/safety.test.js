// The tests must never touch the demo data. Nothing here connects to a database.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { test } from 'node:test'
import { promisify } from 'node:util'

// Act as if someone had set the demo values in PowerShell or .env
process.env.TEST_DB_NAME = 'seatrush'
process.env.REDIS_PREFIX = 'demo:'
const { assertTestDatabase, getAddress, isTestKey, listen, send, stopTests } = await import('./helpers.js')
const { checkServer } = await import('../loadtest/checkServer.js')
const { checkLoadSettings, checkSettings, config } = await import('../src/config.js')

const good = {
  MONGODB_URI: 'x', REDIS_HOST: 'x', REDIS_PORT: '1', REDIS_USERNAME: 'x', REDIS_PASSWORD: 'x',
  REDIS_TLS: 'false', JWT_SECRET: 'x', TEST_DB_NAME: 'seatrush_test', REDIS_PREFIX: 'test:',
}
const check = (changes) => () => checkSettings({ ...good, ...changes }, true)

test('the database name and prefix come only from test.env', () => {
  assert.equal(config.dbName, 'seatrush_test')
  assert.equal(config.redisPrefix, 'test:')
})

test('good settings are accepted', () => assert.doesNotThrow(check({})))

test('a missing or empty setting stops the tests', () => {
  for (const name of Object.keys(good)) {
    assert.throws(check({ [name]: undefined }), new RegExp(name))
    assert.throws(check({ [name]: '' }), new RegExp(name))
  }
})

test('any other database or prefix stops the tests', () => {
  for (const name of ['seatrush', 'SEATRUSH_TEST', 'seatrush_test2']) assert.throws(check({ TEST_DB_NAME: name }), /TEST_DB_NAME/)
  for (const prefix of ['demo:', 'test', 'test:x']) assert.throws(check({ REDIS_PREFIX: prefix }), /REDIS_PREFIX/)
})

test('REDIS_TLS must be true or false', () => assert.throws(check({ REDIS_TLS: 'yes' }), /REDIS_TLS/))

test('cleanup refuses the demo database and other keys', () => {
  assert.throws(() => assertTestDatabase('seatrush'))
  assert.throws(() => assertTestDatabase(undefined))
  assert.equal(isTestKey('test:queue:1'), true)
  assert.equal(isTestKey('queue:1'), false)
})

// --- Load test ---

const local = {
  MONGODB_URI: 'mongodb://127.0.0.1:27018/?replicaSet=rs-load',
  REDIS_HOST: '127.0.0.1', REDIS_PORT: '6380', REDIS_TLS: 'false', PORT: '4100',
}

// Loads config.js in load mode, in a new process with almost no settings of its own.
// It prints only true or false about addresses, never the addresses.
const CODE = `const { config } = await import('./src/config.js')
  console.log(JSON.stringify({
    db: config.dbName, prefix: config.redisPrefix,
    isLocal: config.mongoUri.startsWith('mongodb://127.0.0.1:27018/') && config.redis.host === '127.0.0.1',
    envFileWasRead: 'JWT_SECRET' in process.env,
  }))`
const loadMode = (env, code = CODE) => promisify(execFile)(process.execPath, ['--input-type=module', '-e', code],
  { env: { SystemRoot: process.env.SystemRoot, LOAD_TEST: 'true', ...env } })

test('a load test accepts only the local databases', () => {
  assert.doesNotThrow(() => checkLoadSettings(local))
  const wrong = {
    MONGODB_URI: ['mongodb+srv://cloud.example', 'mongodb://127.0.0.1:27018,cloud.example/?replicaSet=rs-load', undefined],
    REDIS_HOST: ['cloud.example', undefined], REDIS_PORT: ['6379'], REDIS_TLS: ['true'], PORT: ['4000'],
  }
  for (const [name, values] of Object.entries(wrong)) {
    for (const value of values) assert.throws(() => checkLoadSettings({ ...local, [name]: value }), new RegExp(name))
  }
})

test('a load test ignores server/.env and the terminal', async () => {
  const { stdout } = await loadMode({ MONGODB_URI: 'mongodb+srv://cloud.example', REDIS_HOST: 'cloud.example' })
  assert.deepEqual(JSON.parse(stdout), { db: 'seatrush_load', prefix: 'load:', isLocal: true, envFileWasRead: false })
})

test('a load test never runs in production, or as part of the tests or the demo', async () => {
  assert.throws(() => checkLoadSettings(local, 'production'), /never runs in production/)
  await assert.rejects(loadMode({ NODE_ENV: 'production' }), /never runs in production/)
  await assert.rejects(loadMode({ NODE_ENV: 'test' }), /cannot be combined/)
  await assert.rejects(loadMode({ DEMO_QUEUE: 'true' }), /cannot be combined/)
})

test('npm run test:race uses only the local test database, and ignores server/.env and the terminal', async () => {
  const localTest = (env) => loadMode({ LOAD_TEST: '', LOCAL_TEST: 'true', ...env })
  const { stdout } = await localTest({ NODE_ENV: 'test', MONGODB_URI: 'mongodb+srv://cloud.example', REDIS_HOST: 'cloud.example', TEST_DB_NAME: 'seatrush' })
  assert.deepEqual(JSON.parse(stdout), { db: 'seatrush_test', prefix: 'test:', isLocal: true, envFileWasRead: false })
  for (const NODE_ENV of ['', 'production']) await assert.rejects(localTest({ NODE_ENV }), /only for the tests/)
  await assert.rejects(localTest({ NODE_ENV: 'test', DEMO_QUEUE: 'true' }), /only for the tests/)
})

test('a load mode server says loadTest: true', async () => {
  const { stdout } = await loadMode({}, `
    const { createApp } = await import('./src/app.js')
    const up = async () => {}
    const server = createApp({ mongoPing: up, redisPing: up }).listen(0, async () => {
      const res = await fetch('http://localhost:' + server.address().port + '/health')
      console.log(await res.text())
      server.close()
      server.closeAllConnections()
    })`)
  assert.deepEqual(JSON.parse(stdout), { mongo: 'up', redis: 'up', loadTest: true })
})

test('the load test refuses a healthy normal server, a lost database and no answer', async (t) => {
  t.after(stopTests) // closes the server; no database was connected
  const up = async () => {} // a made-up database check that always works
  await listen({ mongoPing: up, redisPing: up })
  const { data } = await send('GET', '/health')
  assert.deepEqual(data, { mongo: 'up', redis: 'up' }) // healthy, and no loadTest field
  await assert.rejects(checkServer(getAddress()), /not the load test server/)

  // The same check with made-up answers: one mock, and only its answer changes
  const good = { mongo: 'up', redis: 'up', loadTest: true }
  let answer
  t.mock.method(globalThis, 'fetch', async () => answer())

  answer = () => Response.json({ ...good, loadTest: 'true' }) // the text "true" is not enough
  await assert.rejects(checkServer('http://x'), /not the load test server/)
  answer = () => Response.json(good, { status: 500 }) // a failed reply is never accepted
  await assert.rejects(checkServer('http://x'), /not the load test server/)
  answer = () => { throw new Error('no answer') }
  await assert.rejects(checkServer('http://x'), /not the load test server/)
  answer = () => Response.json({ ...good, redis: 'down' })
  await assert.rejects(checkServer('http://x'), /database is down/)
  answer = () => Response.json(good)
  await assert.doesNotReject(checkServer('http://x'))
})
