# API changes to section 16

These fill gaps in the contract in the project brief, a PDF that is not in this repository. Section numbers refer to it. The frontend mock follows them, and the backend must too. Anything not listed here stays as section 16 says.

## New endpoints

| Method and path | Role | Success | Main errors |
|---|---|---|---|
| `GET /organiser/events` | organiser, admin | Own events for an organiser, all events for an admin | `UNAUTHENTICATED`, `FORBIDDEN` |
| `GET /admin/users` | admin | `[{id, name, email, role, createdAt}]`, never `passwordHash` | `UNAUTHENTICATED`, `FORBIDDEN` |

## New event fields: `type` and `photo`

`POST /events` takes two more fields. Every reply with an event returns them too: `GET /events`, `GET /events/:id`, `GET /organiser/events`, and the `event` inside a booking.

| Field | Rule |
|---|---|
| `type` | Required, 1 to 30 characters, any words: "Movie", "Stand-up" |
| `photo` | `null`, one of the app's own photos (`/posters/<name>.webp`), or an uploaded photo as `data:image/jpeg;base64,...` of at most 1,000,000 characters |

- The browser makes an upload smaller (1200 px on its longest side) before sending it. If the organiser uploads nothing, the browser picks a fitting photo at random and sends its path, so the choice is saved.
- The server must check both fields again and refuse anything else with `VALIDATION`, above all other web addresses.
- **Backend note.** Express refuses JSON bodies over 100 KB by default, so this route needs `express.json({ limit: '1mb' })`. A photo of this size fits in the event document (the MongoDB limit is 16 MB).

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
  event: { id, title, type, photo, venue, startsAt },
  seat:  { seatNo, category, price } }
```

**Queue position** starts at 1, so 1 means next (`ZRANK + 1`). It is 0 for someone who is not waiting: either already admitted (`admitted: true`) or never joined.

**`GET /admin/audit`** entries also carry `seatNo`, `eventTitle` and `userName`, so the page can show names instead of ids:

```
{ id, action, at, userId, userName, seatId, seatNo, eventTitle, bookingId }
```

`action` is one of `HELD`, `RELEASED`, `EXPIRED`, `PAYMENT_FAILED`, `BOOKED`. The reply has the newest 500 entries. `bookingId` is `null` except for `BOOKED`. If a user, seat or event no longer exists, its name is a text such as "Unknown user", never `null`.

**`GET /organiser/events/:id/analytics`** returns `{ available, held, booked, bookedValue }`. All four numbers come only from the event's seats. `bookedValue` is the sum of the prices of seats with status `booked`, in whole rupees. It is not calculated from payments. A test checks that the event's `mock-paid` payments add up to the same total. An organiser who opens another organiser's event gets 403 `FORBIDDEN`.

A booking's `status` is `confirmed`. `POST /seats/:id/release` returns `{ released: true }`.

**`GET /health`** also returns `demo: true`, but only while `npm run demo` is running. The queue page then says that the people ahead are simulated.

## Socket.IO

- **Login.** The client sends its token as `auth: { token }`. If it is missing, invalid or expired, the connection is refused, and the client gets `connect_error` with `err.data.code` set to `UNAUTHENTICATED`. The page then logs out, as after any 401. When a token expires during a connection, the server cuts the connection. The client reconnects and is refused in the same way.
- **`event:join`** now has an answer. The client may load the seats only after `{ ok: true }`.

| Answer | Meaning |
|---|---|
| `{ ok: true }` | In the room. Updates arrive from now on |
| `{ ok: false, code: 'NOT_ADMITTED' }` | Join the queue first |
| `{ ok: false, code: 'NOT_FOUND' }` | No such event |
| `{ ok: false, code: 'SERVER_ERROR' }` | Something failed on the server. Try again |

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

## New rule: paying again for a seat you already booked

If `payOk` is true and the same user has already booked this seat, `POST /bookings` returns that booking with 200, even if the `idempotencyKey` is new. It never makes a second booking or payment. Other users still get `NOT_HOLDER`.

**Reason.** If the reply to a successful payment is lost and the user refreshes the payment page, the page makes a new key. Without this rule the server would answer `NOT_HOLDER`, and the page would say "You were not charged" although the seat is booked.

## New rule: limits for login and sign-up

`POST /auth/login` and `POST /auth/register` can return two new error codes:

| Code | HTTP | Meaning |
|---|---|---|
| `TOO_MANY_REQUESTS` | 429 | Over a limit. The message says in how many minutes to try again, and the `Retry-After` header gives the seconds |
| `UNAVAILABLE` | 503 | Redis does not answer, so the limits cannot be counted |

| Limit | Number |
|---|---|
| Wrong passwords for one email from one address | 5 in 15 minutes |
| Wrong passwords from one address | 100 in 15 minutes |
| Sign-ups from one address | 100 in 1 hour, counting every correctly filled form |

- The time starts with the first counted try. A refused try does not make it longer.
- While a login is blocked, the correct password is refused too. An unknown email counts like a wrong password, so the limit does not show which emails exist.
- The pages show the message as it is, so the client did not change.

## Differences from the brief's database design

| Brief | SeatRush | Reason |
|---|---|---|
| Section 16: call `Model.syncIndexes()` at startup | Call `createIndexes()` for each model and wait for it before accepting requests | `syncIndexes()` also deletes every index that is not in the code, such as one added by hand. `createIndexes()` never deletes. If an index cannot be created, the server stops with an error |
| Section 9: unique index `{idempotencyKey: 1}` on `bookings` | Unique index `{userId: 1, idempotencyKey: 1}`, and bookings are looked up by both | The key belongs to one user's payment. Two users who happen to send the same key must not affect each other or see each other's booking |

**Queue order:** the brief uses the join time as the score in `queue:{eventId}`. We use a join number from a Redis counter, `joins:{eventId}`. Two users can join in the same millisecond, and Redis then sorts them by user id, not by who came first. A clock can also be set back. With a counter, every join gets its own number, in the order in which Redis receives them. The API does not change.

## Clarifications

- **`seat:update`** keeps its section 16 payload, `{eventId, seatNo, status}`. It never says who holds the seat. The client works out `mine` from the hold response.
- **Duplicate email** on register returns 400 `VALIDATION`.
- **Error format** is always `{ error: { code, message } }` (section 16), not the shorter form in the section 8 sample.
- **Register** always creates a customer. Organiser and admin accounts come from the seed script.
