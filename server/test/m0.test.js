// M0 is done when GET /health returns { mongo: 'up', redis: 'up' }.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { cleanUp, listen, send, startTests, stopTests } from './helpers.js'
import { createIndexes } from '../src/db.js'
import { Event } from '../src/models/Event.js'
import { keyOf, redis } from '../src/redis.js'

before(startTests)
after(stopTests)

test('health says both databases are up', async () => {
  assert.deepEqual(await send('GET', '/health'), { status: 200, data: { mongo: 'up', redis: 'up' } })
})

test('health says down if a ping fails or never answers, and the server keeps running', async () => {
  await listen({ mongoPing: async () => { throw new Error('lost') }, redisPing: () => new Promise(() => {}) })
  assert.deepEqual(await send('GET', '/health'), { status: 200, data: { mongo: 'down', redis: 'down' } })
  await listen() // the real pings again
  assert.deepEqual((await send('GET', '/health')).data, { mongo: 'up', redis: 'up' })
})

test('an unknown address gives NOT_FOUND', async () => {
  const { status, data } = await send('GET', '/nothing-here')
  assert.equal(status, 404)
  assert.equal(data.error.code, 'NOT_FOUND')
})

test('createIndexes keeps an index that is not in our code', async () => {
  await Event.collection.createIndex({ venue: 1 }, { name: 'made_by_hand' })
  try {
    await createIndexes()
    const names = (await Event.collection.indexes()).map((index) => index.name)
    assert.ok(names.includes('made_by_hand'))
    assert.ok(names.includes('startsAt_1'))
  } finally {
    await Event.collection.dropIndex('made_by_hand')
  }
})

test('cleanup removes the test keys in Redis', async () => {
  await redis.set(keyOf('hello'), 'x', { EX: 60 })
  assert.equal(await redis.get('test:hello'), 'x')
  await cleanUp()
  assert.equal(await redis.get('test:hello'), null)
})
