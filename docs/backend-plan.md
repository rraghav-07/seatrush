# Backend plan

The backend is built in four groups, with approval before each one. It follows `seatrush.pdf` and `api-changes.md`, and keeps the frontend contract in `client/src/api.js`. Section numbers refer to the PDF.

| Group | Milestones | Status |
|---|---|---|
| A | M0 to M2: setup, accounts, events and seats, seed script | Done: all 25 tests and the manual checks passed |
| B | M3 to M6: naive baseline, atomic hold, expiry, booking | Done: all 52 tests passed (25 from group A, 27 new). Comparison in `results/compare-holds.md` |
| C | M7 and M8: live updates, waiting room, queue demo | Not started |
| D | M10: analytics, audit log, users. Then switch off the mock | Not started |

Not in these groups: load tests (M11), bot detection (M12) and the README (M13).

## Working rules

- `server/.env` is private. Only `config.js` loads it, and no value is ever printed.
- The student runs `npm start`, `npm run dev`, `npm run seed` and `npm test`. Work counts as "not tested yet" until that output exists.
- Report only measured results.

## Files

| Folder in `server/` | Group A | Later |
|---|---|---|
| `src/` | `index`, `app`, `config`, `db`, `redis`, `errors` | B: `repeat` |
| `src/middleware/` | `auth` | C: `admitted` |
| `src/models/` | `User`, `Event`, `Seat` | B: `Booking`, `Payment`, `AuditLog` |
| `src/routes/` | `auth`, `events` | B: `seats`, `bookings`, `naive`. C: `queue`. D: `organiser`, `admin` |
| `src/services/` | `eventService` | B: `naiveHold`, `holdService`, `bookingService`, `sweeper`. C: `waitingRoom` |
| `src/realtime/` | | C: `socket`, `changeStream` |
| `scripts/` | `seed` | B: `compareHolds`. C: `demo` |
| `test/` | `test.env`, `helpers`, `safety`, `m0`, `m1`, `m2` | One file per milestone |

## Settings

Required: `MONGODB_URI`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`, `REDIS_TLS` (the text `true` or `false`), `JWT_SECRET`.

| Optional | Default | Used from |
|---|---|---|
| `PORT` | 4000 | A |
| `JWT_EXPIRES_IN` | 1h | A |
| `CLIENT_ORIGIN` | http://localhost:5173 | A |
| `HOLD_SECONDS` | 300 | B |
| `SWEEP_INTERVAL_MS` | 1000 | B |
| `NAIVE_ROUTES` | false | B |
| `ADMIT_INTERVAL_MS` | 1000 | C |
| `ADMIT_BATCH` | 20 | C |
| `ADMIT_TTL_SECONDS` | 600 | C |

The database name `seatrush` is set in code and wins over any name inside `MONGODB_URI`.

## Startup and health

1. Connect to MongoDB, then create missing indexes with `createIndexes()`. It never drops one. If one fails, stop with a clear error.
2. Connect to Redis. Give up after 10 seconds.
3. Only then accept requests.

`GET /health` pings both databases at the same time, waits at most 2 seconds, and always returns 200 with `up` or `down` for each. Losing a database later does not stop the server, and both clients reconnect by themselves.

## Endpoints

Errors are always `{ error: { code, message } }`. Every route with a role can also return `UNAUTHENTICATED` and `FORBIDDEN`.

| Endpoint | Role | Success | Other errors | Group |
|---|---|---|---|---|
| `GET /health` | none | 200 `{mongo, redis}` | | A |
| `POST /auth/register` | none | 201 `{user, token}` | `VALIDATION` | A |
| `POST /auth/login` | none | 200 `{token, user}` | `UNAUTHENTICATED` | A |
| `GET /events`, `GET /events/:id` | none | 200 | `NOT_FOUND` | A |
| `POST /events` | organiser, admin | 201 event | `VALIDATION` | A |
| `GET /events/:id/seats` | customer, admitted | 200 seats | `NOT_FOUND`, `NOT_ADMITTED` | A, admission in C |
| `POST /naive/seats/:id/hold` | customer | 200, only if `NAIVE_ROUTES=true` | `NOT_FOUND`, `SEAT_UNAVAILABLE`, `HOLD_LIMIT` | B |
| `POST /seats/:id/hold` | customer, admitted | 200 `{seatNo, holdExpiresAt}` | `NOT_FOUND`, `NOT_ADMITTED`, `SEAT_UNAVAILABLE`, `HOLD_LIMIT` | B, admission in C |
| `POST /seats/:id/release` | customer | 200 `{released: true}` | `NOT_FOUND`, `NOT_HOLDER` | B |
| `POST /bookings` | customer | 201 new, 200 repeated key, 200 `{released: true}` if the payment failed | `VALIDATION`, `NOT_FOUND`, `HOLD_EXPIRED`, `NOT_HOLDER` | B |
| `GET /bookings/me` | customer | 200, newest first | | B |
| `POST /events/:id/queue` | customer | 200 `{position}` | `NOT_FOUND` | C |
| `GET /events/:id/queue` | customer | 200 `{position, admitted}` | `NOT_FOUND` | C |
| `GET /organiser/events` | organiser, admin | 200, own or all | | D |
| `GET /organiser/events/:id/analytics` | its organiser, admin | 200 counts and `bookedValue` | `NOT_FOUND` | D |
| `GET /admin/audit` | admin | 200, newest 500 | | D |
| `GET /admin/users` | admin | 200, never `passwordHash` | | D |

| HTTP | Codes |
|---|---|
| 400 | `VALIDATION`, also for a body that is too large or not JSON |
| 401 | `UNAUTHENTICATED` |
| 403 | `FORBIDDEN`, `NOT_ADMITTED` |
| 404 | `NOT_FOUND` |
| 409 | `SEAT_UNAVAILABLE`, `HOLD_LIMIT`, `HOLD_EXPIRED`, `NOT_HOLDER` |
| 500 | `SERVER_ERROR`, for anything unexpected. The PDF has no code for this |

Order of checks: CORS, JSON body (1 MB for `/events`, 100 KB elsewhere), token, role, id, admission, body fields, then the route. The error handler is last.

## Photos

- `photo` in `POST /events` is `null`, one of the frontend's own photos (`/posters/<name>.webp`), or `data:image/jpeg;base64,...` of at most 1,000,000 characters.
- The server checks the format, the length and the first bytes of the JPEG. This does not prove that the whole picture is undamaged.
- It is stored in the event document and returned unchanged in the same field.

## MongoDB

| Collection | Indexes |
|---|---|
| `users` | `{email}` unique |
| `events` | `{startsAt}`, `{organiserId}` |
| `seats` | `{eventId, seatNo}` unique; `{status, holdExpiresAt}`; `{eventId, holdBy}` unique, only for held seats |
| `bookings` | `{userId, idempotencyKey}` unique; `{userId, createdAt: -1}` |
| `payments` | |
| `audit_logs` | `{at: -1}` |

There is never a TTL index on `seats`: it would delete the seats.

## Group B: holds and bookings

- **Naive baseline:** reads the seat, then writes it. Two parallel requests can both succeed. This is a **double hold**, not a double booking. No delay is added to force it, and the test reports how often it happened. A user who already holds another seat of the event gets `HOLD_LIMIT` here too.
- **Hold:** free this user's own expired hold, then run the one conditional update of section 8.
  - Two racing requests of one user can hit the unique `{eventId, holdBy}` index (error 11000). That returns `HOLD_LIMIT`, not a 500.
  - If nothing matched, a second read only chooses between `HOLD_LIMIT` and `SEAT_UNAVAILABLE`.
  - Taking over another user's expired hold also writes an `EXPIRED` audit entry for the old holder.
- **Sweeper:** frees each expired hold with its own conditional update, so each gets an `EXPIRED` audit entry. The `updateMany` in section 8 does not say which seats it freed.
  - A new run never starts while the last one is still going.
  - A failed run is logged and does not stop the server.
- **Booking:** seat, booking, payment and audit entry in one transaction, which checks the holder and the expiry again. A failed payment also uses one transaction.
  - Bookings are looked up by `userId` and `idempotencyKey`.
  - If the same key arrives twice at once, the second request may find the seat already booked. It looks up the key again before returning an error, so both get the same booking.
  - A user who pays again for a seat they already booked gets that booking back, even with a new key (see `api-changes.md`).
- **Audit log:** a booking and its log entry are saved together or not at all. For a hold, release or expiry, a failed log entry is printed in the terminal and the seat change stays, because a transaction on every hold would slow down the busiest route.
- **Tests:** M4 runs 100 parallel rounds. M5 uses `HOLD_SECONDS=10`. M6 makes the audit write fail and checks that nothing else was saved.
- **`npm run compare`:** sends parallel holds to the naive and atomic routes and prints the measured results side by side. It uses only `seatrush_test`, and a new event for each route in every round. `HOLD_LIMIT` has its own row and must be 0; if not, it warns that the run is not valid. It is not the k6 load test (M11).

## Group C: live updates and waiting room

| Redis key | Type | Use |
|---|---|---|
| `queue:{eventId}` | sorted set, score is join time | The waiting line |
| `admitted:{eventId}:{userId}` | string with expiry | Proof of admission |
| `queues` | set of event ids | Tells the worker which queues to check |

- **Joining:** a user who is already admitted is not queued. Otherwise the user (`ZADD NX`) and the event id are added in one `MULTI`. Ids are never removed from `queues` when a queue looks empty, because someone could be joining at that moment.
- **Admission worker:** read the first users, then set their `admitted` keys and remove them from the queue in one `MULTI`. With `ZPOPMIN` first, as in section 16, a crash in between would lose them. Like the sweeper, it never overlaps itself and survives a failed run.

| Socket.IO event | Payload | Goes to |
|---|---|---|
| `event:join` (from client) | `{eventId}` | joins room `event:{eventId}` |
| `seat:update` | `{eventId, seatNo, status}` | `event:{eventId}` |
| `queue:position` | `{eventId, position}` | `user:{userId}` |
| `queue:admitted` | `{eventId}` | `user:{userId}` |

- **Change stream:** the only source of `seat:update`. After an error it continues from the last resume token. If that is no longer valid, it starts fresh and makes the clients reload their seats, by dropping their connections at network level. Socket.IO clients reconnect after that, but not after a normal server disconnect.
- **Expired login:** the socket is accepted but gets no rooms or messages. The page's next request gets a 401 and logs out. If the socket were refused, the page would wait forever.
- **Queue demo:** `npm run demo` starts the server with 12 simulated users, labelled as simulated, and 1 admission every 2 seconds. It refuses to start if `NODE_ENV` is `production`. The normal queue code has no fake users.
- **Possible frontend change, to be approved first:** the queue page shows its "simulated" note only in mock mode. Showing it during `npm run demo` needs a small change in `Queue.jsx`.
- One server process is assumed.

## Group D: analytics, admin, and the real site

- Analytics, audit log, organiser's events and users list. An organiser sees only their own events' numbers.
- Set `USE_MOCK = false` in `client/src/api.js`. The demo login buttons, the "Mock mode" footer and "Simulate losing the race" then disappear, as designed.
- The student tests the whole site by hand with a click-through checklist.

## Tests

- `npm test` uses Node's test runner, one file at a time.
- Connection details come from `server/.env`. The database name and Redis prefix come only from `test/test.env`.
- Before connecting, tests stop if a connection setting is missing, the database is not exactly `seatrush_test`, or the prefix is not exactly `test:`.
- Cleanup checks the connected database again, and deletes only Redis keys that start with `test:`.

## Seed

`npm run seed` adds the five demo accounts and three demo events of the mock if they are missing. It deletes nothing. Only the three events it made, recognised by their fixed ids, get their dates moved forward. It refuses to run in production, because the demo password is public.
