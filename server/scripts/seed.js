// npm run seed: adds the demo accounts and events, the same as in the frontend mock.
// Safe to run again: it adds what is missing, moves the demo dates forward, and
// deletes nothing. All names, events and prices are made up.
import bcrypt from 'bcrypt'
import mongoose from 'mongoose'
import { config } from '../src/config.js'
import { connectMongo, createIndexes } from '../src/db.js'
import { Event } from '../src/models/Event.js'
import { User } from '../src/models/User.js'
import { createEvent } from '../src/services/eventService.js'

const PASSWORD = 'demo1234' // public, so never use these accounts for real

const ACCOUNTS = [
  ['customer1', 'Demo Customer 1', 'customer'],
  ['customer2', 'Demo Customer 2', 'customer'],
  ['organiser1', 'Demo Organiser 1', 'organiser'],
  ['organiser2', 'Demo Organiser 2', 'organiser'],
  ['admin1', 'Demo Admin', 'admin'],
]

// Fixed ids mark the events made here. Only these can have their date changed,
// so an event with the same title made by someone else is safe.
const EVENTS = [
  {
    _id: 'd00000000000000000000001', type: 'Concert', title: 'Demo Rock Night', venue: 'Demo Arena',
    organiser: 'organiser1', daysAhead: 14,
    layout: { rows: 6, seatsPerRow: 10, categories: [
      { name: 'Gold', price: 1500, rows: ['A', 'B'] },
      { name: 'Silver', price: 800, rows: ['C', 'D', 'E', 'F'] },
    ] },
  },
  {
    _id: 'd00000000000000000000002', type: 'Stand-up', title: 'Demo Comedy Evening', venue: 'Demo Theatre',
    organiser: 'organiser1', daysAhead: 21,
    layout: { rows: 4, seatsPerRow: 8, categories: [
      { name: 'Standard', price: 500, rows: ['A', 'B', 'C', 'D'] },
    ] },
  },
  {
    _id: 'd00000000000000000000003', type: 'Tech talk', title: 'Demo Tech Talk', venue: 'Demo Hall',
    organiser: 'organiser2', daysAhead: 30,
    layout: { rows: 5, seatsPerRow: 6, categories: [
      { name: 'Front', price: 400, rows: ['A'] },
      { name: 'General', price: 200, rows: ['B', 'C', 'D', 'E'] },
    ] },
  },
]

// Returns the ids of the accounts: { customer1: ..., organiser1: ... }
async function seedAccounts() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10)
  const ids = {}
  for (const [key, name, role] of ACCOUNTS) {
    const email = `${key}@example.com`
    let user = await User.findOne({ email })
    if (user && user.role !== role) throw new Error(`${email} already exists with the role ${user.role}.`)
    console.log(`${user ? 'Already there' : 'Added'}: ${email} (${role})`)
    user ??= await User.create({ name, email, role, passwordHash })
    ids[key] = user._id
  }
  return ids
}

async function seedEvents(ids) {
  for (const { daysAhead, organiser, ...event } of EVENTS) {
    const startsAt = new Date(Date.now() + daysAhead * 86_400_000)
    const { matchedCount } = await Event.updateOne({ _id: event._id }, { $set: { startsAt } })
    if (matchedCount === 0) await createEvent({ ...event, startsAt, organiserId: ids[organiser] })
    console.log(`${matchedCount ? 'Date moved' : 'Added'}: ${event.title}`)
  }
}

try {
  if (config.isProduction) throw new Error('The demo password is public, so this does not run in production.')
  await connectMongo()
  await createIndexes()
  console.log(`Database: ${config.dbName}`)
  await seedEvents(await seedAccounts())
  console.log(`Done. The password of the demo accounts it added is ${PASSWORD}.`)
} catch (err) {
  console.error(`Seeding stopped. ${err.message}`)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
