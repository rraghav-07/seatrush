// One event and its layout. Its seats are separate documents (Seat.js).
import mongoose from 'mongoose'

const { ObjectId } = mongoose.Schema.Types

const categorySchema = new mongoose.Schema({
  name: { type: String, required: true },
  price: { type: Number, required: true },
  rows: [String], // e.g. ['A', 'B']
}, { _id: false })

const eventSchema = new mongoose.Schema({
  title: { type: String, required: true },
  type: { type: String, required: true, maxlength: 30 }, // any words, e.g. "Movie"
  photo: { type: String, default: null }, // null, /posters/<name>.webp or a JPEG data URL
  venue: { type: String, required: true },
  startsAt: { type: Date, required: true },
  organiserId: { type: ObjectId, ref: 'User', required: true },
  layout: { rows: Number, seatsPerRow: Number, categories: [categorySchema] },
}, {
  versionKey: false,
  // In replies: "id" instead of "_id", as the frontend expects
  toJSON: { virtuals: true, transform: (doc, json) => { delete json._id } },
})

eventSchema.index({ startsAt: 1 }) // the event list, by date
eventSchema.index({ organiserId: 1 }) // an organiser's own events

export const Event = mongoose.model('Event', eventSchema)
