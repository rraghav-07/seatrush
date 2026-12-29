// Demo data for the mock server. All events, people and prices are made up.
// Only mock.js imports this file.

// One seat per row and number, like the real "one document per seat per event".
export function makeSeats(event) {
  const seats = []
  for (const category of event.layout.categories) {
    for (const row of category.rows) {
      for (let n = 1; n <= event.layout.seatsPerRow; n++) {
        const seatNo = `${row}${n}`
        seats.push({
          id: `${event.id}-${seatNo}`, eventId: event.id, seatNo,
          category: category.name, price: category.price,
          status: 'available', holdBy: null, holdExpiresAt: null, bookingId: null,
        })
      }
    }
  }
  return seats
}

export const DEMO_TYPES = { e1: 'Concert', e2: 'Stand-up', e3: 'Tech talk' }

export function seed() {
  const daysAhead = (days) => new Date(Date.now() + days * 86400000).toISOString()
  const createdAt = new Date().toISOString()
  // The mock keeps plain passwords. The real server must store bcrypt hashes.
  const user = (id, name, role) =>
    ({ id, name, role, email: `${id}@example.com`, password: 'demo1234', createdAt })
  const events = [
    {
      id: 'e1', type: DEMO_TYPES.e1, photo: null, title: 'Demo Rock Night', venue: 'Demo Arena', startsAt: daysAhead(14),
      organiserId: 'organiser1',
      layout: { rows: 6, seatsPerRow: 10, categories: [
        { name: 'Gold', price: 1500, rows: ['A', 'B'] },
        { name: 'Silver', price: 800, rows: ['C', 'D', 'E', 'F'] },
      ] },
    },
    {
      id: 'e2', type: DEMO_TYPES.e2, photo: null, title: 'Demo Comedy Evening', venue: 'Demo Theatre', startsAt: daysAhead(21),
      organiserId: 'organiser1',
      layout: { rows: 4, seatsPerRow: 8, categories: [
        { name: 'Standard', price: 500, rows: ['A', 'B', 'C', 'D'] },
      ] },
    },
    {
      id: 'e3', type: DEMO_TYPES.e3, photo: null, title: 'Demo Tech Talk', venue: 'Demo Hall', startsAt: daysAhead(30),
      organiserId: 'organiser2',
      layout: { rows: 5, seatsPerRow: 6, categories: [
        { name: 'Front', price: 400, rows: ['A'] },
        { name: 'General', price: 200, rows: ['B', 'C', 'D', 'E'] },
      ] },
    },
  ]
  return {
    users: [
      user('customer1', 'Demo Customer 1', 'customer'),
      user('customer2', 'Demo Customer 2', 'customer'),
      user('organiser1', 'Demo Organiser 1', 'organiser'),
      user('organiser2', 'Demo Organiser 2', 'organiser'),
      user('admin1', 'Demo Admin', 'admin'),
    ],
    events,
    seats: events.flatMap(makeSeats),
    bookings: [], payments: [], audit: [],
    queues: {}, // event id -> list of { userId, simulated }, like Redis queue:{eventId}
    admitted: {}, // 'eventId:userId' -> expiry time, like Redis admitted:{eventId}:{userId}
    lastAdmission: 0,
  }
}
