# API changes to section 16

These fill gaps in the contract in `seatrush.pdf`. The frontend mock follows them, and the backend must too. Anything not listed here stays as section 16 says.

## New endpoints

| Method and path | Role | Success | Main errors |
|---|---|---|---|
| `GET /organiser/events` | organiser, admin | Own events for an organiser, all events for an admin | `UNAUTHENTICATED`, `FORBIDDEN` |
| `GET /admin/users` | admin | `[{id, name, email, role, createdAt}]`, never `passwordHash` | `UNAUTHENTICATED`, `FORBIDDEN` |

## Changed responses

**`GET /events/:id/seats`** returns:

```
[{ id, seatNo, category, price, status, mine, holdExpiresAt? }]
```

- `id` is needed by `POST /seats/:id/hold`, `POST /seats/:id/release` and `POST /bookings`.
- `mine` is true only for a seat the caller is holding. It lets the page recover after a refresh.
- `holdExpiresAt` is sent only on the caller's own held seat.
- `holdBy` is never sent.

**`POST /bookings`** and **`GET /bookings/me`** use this booking shape:

```
{ id, status, createdAt,
  event: { id, title, venue, startsAt },
  seat:  { seatNo, category, price } }
```

**Queue position** starts at 1, so 1 means next (`ZRANK + 1`). It is 0 for someone who is not waiting: either already admitted (`admitted: true`) or never joined.

**`GET /admin/audit`** entries also carry `seatNo`, `eventTitle` and `userName`, so the page can show names instead of ids:

```
{ id, action, at, userId, userName, seatId, seatNo, eventTitle, bookingId }
```

`action` is one of `HELD`, `RELEASED`, `EXPIRED`, `PAYMENT_FAILED`, `BOOKED`.

A booking's `status` is `confirmed`. `POST /seats/:id/release` returns `{ released: true }`.

## New rule: one held seat per event

A customer can hold only one seat per event at a time. If they already have an unexpired hold in that event, `POST /seats/:id/hold` returns a new error code:

| Code | HTTP | Meaning |
|---|---|---|
| `HOLD_LIMIT` | 409 | You already hold a seat for this event |

It is separate from `SEAT_UNAVAILABLE` because the user needs a different message: the seat is not taken, they must release or pay for their other one first.

**Backend note.** Checking first and then holding would be the same read-then-write bug the project exists to prevent: two parallel requests from one user could both pass the check. A partial unique index makes the database enforce it:

```js
// Only held seats are in this index, so booked seats don't count
seatSchema.index({ eventId: 1, holdBy: 1 },
  { unique: true, partialFilterExpression: { status: 'held' } });
```

A second hold then fails with duplicate key error 11000, which the API turns into `HOLD_LIMIT`. Release the user's own expired hold before the hold query, so one the sweeper hasn't reached yet doesn't block them.

## Clarifications

- **`seat:update`** keeps its section 16 payload, `{eventId, seatNo, status}`. It never says who holds the seat. The client works out `mine` from the hold response.
- **Duplicate email** on register returns 400 `VALIDATION`.
- **Error format** is always `{ error: { code, message } }` (section 16), not the shorter form in the section 8 sample.
- **Register** always creates a customer. Organiser and admin accounts come from the seed script.
