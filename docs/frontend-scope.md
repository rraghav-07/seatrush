Here are the frontend features by area, based on the API and socket contract in the doc.

**Everyone (Guest)**
- Event list and event detail page
- Register and login forms with validation
- Role-based navigation (guest, customer, organiser, admin)

**Customer: the core flow**
- "Join queue" button on the event page
- Waiting room screen: live position, status, auto-entry to the seat map when admitted
- Live seat map: available, held and booked states, with category and price legend
- Seat selection that triggers a hold, with a 409 "seat taken" message and a map refresh
- Hold countdown (5 min) with a release button
- Mock payment screen with pay-success and pay-fail buttons
- On timer expiry, the seat is released and the user is sent back to the map
- Ticket page after booking
- "My bookings" list

**Organiser**
- Create event form with seat layout (rows, seats per row, categories, prices)
- My events list
- Analytics per event: available, held and booked counts and total booked value

**Admin**
- Audit log table
- Users list (manage users)

**Cross-cutting**
- Auth state with JWT, route guards, logout on 401
- Socket.IO client: join the event room, apply `seat:update`, auto-reconnect and refetch the full seat list
- Loading, empty and error states on every screen
- A new idempotency key per payment attempt
- Responsive layout

Since the backend isn't built yet, I'd put all API calls behind one small `api.js` and run a mock version of it first. It would use the same endpoints and a fake socket emitter, so switching to the real server is a one-file change.

Want me to add this list to the doc as a "Frontend scope" section?