// Builds the Express app. index.js starts it, and so do the tests.
import cors from 'cors'
import express from 'express'
import { config } from './config.js'
import { pingMongo } from './db.js'
import { errorHandler, notFound, withTimeout } from './errors.js'
import { pingRedis } from './redis.js'
import { adminRoutes } from './routes/admin.js'
import { authRoutes } from './routes/auth.js'
import { bookingRoutes } from './routes/bookings.js'
import { eventRoutes } from './routes/events.js'
import { naiveRoutes } from './routes/naive.js'
import { organiserRoutes } from './routes/organiser.js'
import { queueRoutes } from './routes/queue.js'
import { seatRoutes } from './routes/seats.js'

// A live check. No answer within 2 seconds counts as down.
const check = (ping) => withTimeout(ping(), 2000).then(() => 'up', () => 'down')

// Tests can pass their own pings, to act out a lost database, turn on the naive routes, and act as if on Render.
export function createApp({ mongoPing = pingMongo, redisPing = pingRedis, naive = config.naiveRoutes, behindRender = config.behindRender } = {}) {
  const app = express()
  app.set('behindRender', behindRender) // for visitorAddress.js
  app.disable('x-powered-by') // no need to tell visitors what we run on
  app.use(cors({ origin: config.clientOrigin }))

  // '1mb' is 1,048,576 bytes: a photo of 1,000,000 characters and the other fields.
  // The second line skips bodies that the first one has already read.
  app.use('/events', express.json({ limit: '1mb' }))
  app.use(express.json()) // 100 KB everywhere else

  app.get('/health', async (req, res) => {
    const [mongo, redis] = await Promise.all([check(mongoPing), check(redisPing)])
    res.json({
      mongo, redis,
      ...(config.demo && { demo: true }), // the queue page then shows its demo note
      ...(config.loadTest && { loadTest: true }), // npm run load refuses any other server
    })
  })
  app.use('/auth', authRoutes)
  app.use('/events', eventRoutes)
  app.use('/events', queueRoutes)
  app.use('/seats', seatRoutes)
  app.use('/bookings', bookingRoutes)
  app.use('/organiser', organiserRoutes)
  app.use('/admin', adminRoutes)
  if (naive) app.use('/naive', naiveRoutes)

  app.use(() => { throw notFound('This address was') })
  app.use(errorHandler)
  return app
}
