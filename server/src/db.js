// The MongoDB connection. After a lost connection the driver reconnects by itself.
import mongoose from 'mongoose'
import { config } from './config.js'
import { reason } from './errors.js'
import { AuditLog } from './models/AuditLog.js'
import { Booking } from './models/Booking.js'
import { Event } from './models/Event.js'
import { Payment } from './models/Payment.js'
import { Seat } from './models/Seat.js'
import { User } from './models/User.js'

const MODELS = [User, Event, Seat, Booking, Payment, AuditLog]

mongoose.connection.on('error', (err) => console.error(`MongoDB error: ${reason(err)}`))
mongoose.connection.on('disconnected', () => console.log('MongoDB disconnected'))

export async function connectMongo() {
  try {
    await mongoose.connect(config.mongoUri, {
      dbName: config.dbName, // wins over any database name inside the URI
      autoIndex: false, // createIndexes below does this, and we wait for it
      autoCreate: false,
      serverSelectionTimeoutMS: 5000,
    })
  } catch (err) {
    throw new Error(`Cannot connect to MongoDB (${reason(err)}). Check MONGODB_URI and the Atlas network access list.`)
  }
}

// Creates missing indexes and never drops one. (syncIndexes would drop any
// index that is not in our code.) If one cannot be created, the server stops.
export async function createIndexes() {
  for (const model of MODELS) {
    try {
      await model.createCollection() // does nothing if it exists; a transaction works best with existing ones
      await model.createIndexes()
    } catch (err) {
      throw new Error(`Cannot create the indexes of ${model.modelName} (${reason(err)}). Compare them with src/models/${model.modelName}.js in Compass.`)
    }
  }
}

export const pingMongo = async () => mongoose.connection.db.admin().ping()
