// The tests must never touch the demo data. Nothing here connects to a database.
import assert from 'node:assert/strict'
import { test } from 'node:test'

// Act as if someone had set the demo values in PowerShell or .env
process.env.TEST_DB_NAME = 'seatrush'
process.env.REDIS_PREFIX = 'demo:'
const { assertTestDatabase, isTestKey } = await import('./helpers.js')
const { checkSettings, config } = await import('../src/config.js')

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
