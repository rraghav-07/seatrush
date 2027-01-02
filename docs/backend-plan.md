# Backend plan

The backend is built in four groups, with approval before each one. It follows the project brief and `api-changes.md`, and keeps the frontend contract in `client/src/api.js`. Section numbers refer to the brief, a PDF that is not in this repository.

| Group | Milestones | Status |
|---|---|---|
| A | M0 to M2: setup, accounts, events and seats, seed script | Done: all 25 tests and the manual checks passed |
| B | M3 to M6: naive baseline, atomic hold, expiry, booking | Done: all 52 tests passed (25 from group A, 27 new). Comparison in `results/compare-holds.md` |
| C | M7 and M8: live updates, waiting room, queue demo | Done: all 101 tests, lint, the build and the manual checks passed (52 tests from before, 49 new). Live update times in `results/live-updates.md` |
| D | M10: analytics, audit log, users. Then switch off the mock | Done: all 110 tests (101 from before, 9 new), lint, the build and every step of `checklist.md` passed |

Not in these groups: load tests (M11, done, see below) and the main `README.md` (M13, done). Bot detection (M12) is not built.

## Working rules

- `server/.env` is private. Only `config.js` loads it, and no value is ever printed. A load test never loads it.
- The student runs `npm start`, `npm run dev`, `npm run seed` and `npm test`. Work counts as "not tested yet" until that output exists.
- Report only measured results.

## Files

| Folder in `server/` | Group A | Later |
|---|---|---|
| `src/` | `index`, `app`, `config`, `db`, `redis`, `errors` | B: `repeat`. C: `server` |
| `src/middleware/` | `auth` | C: `admitted` |
| `src/models/` | `User`, `Event`, `Seat` | B: `Booking`, `Payment`, `AuditLog` |
| `src/routes/` | `auth`, `events` | B: `seats`, `bookings`, `naive`. C: `queue`. D: `organiser`, `admin` |
| `src/services/` | `eventService` | B: `naiveHold`, `holdService`, `bookingService`, `sweeper`. C: `waitingRoom` |
| `src/realtime/` | | C: `socket`, `changeStream` |
| `scripts/` | `seed` | B: `compareHolds`. C: `demo`, `simulatedUsers` |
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
2. Connect to Redis. Give up after 10 seconds. Then check with 20 read-only scripts that keys with the same hash tag can be used together. If not, stop with a clear error.
3. Open the change stream.
4. Only then accept requests and socket connections.

`GET /health` pings both databases at the same time, waits at most 2 seconds, and always returns 200 with `up` or `down` for each. Losing a database later does not stop the server, and both clients reconnect by themselves.

## Endpoints

Errors are always `{ error: { code, message } }`. Every route with a role can also return `UNAUTHENTICATED` and `FORBIDDEN`.

| Endpoint | Role | Success | Other errors | Group |
|---|---|---|---|---|
| `GET /health` | none | 200 `{mongo, redis}`, and `demo: true` only during `npm run demo`, and `loadTest: true` only on the load test server | | A, demo in C |
| `POST /auth/register` | none | 201 `{user, token}` | `VALIDATION`, `TOO_MANY_REQUESTS`, `UNAVAILABLE` | A, limits later |
| `POST /auth/login` | none | 200 `{token, user}` | `UNAUTHENTICATED`, `TOO_MANY_REQUESTS`, `UNAVAILABLE` | A, limits later |
| `GET /events`, `GET /events/:id` | none | 200 | `NOT_FOUND` | A |
| `POST /events` | organiser, admin | 201 event | `VALIDATION` | A |
| `GET /events/:id/seats` | customer, admitted | 200 seats | `NOT_FOUND`, `NOT_ADMITTED` | A, admission in C |
| `POST /naive/seats/:id/hold` | customer, admitted | 200, only if `NAIVE_ROUTES=true` | `NOT_FOUND`, `NOT_ADMITTED`, `SEAT_UNAVAILABLE`, `HOLD_LIMIT` | B, admission in C |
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
| 429 | `TOO_MANY_REQUESTS` |
| 500 | `SERVER_ERROR`, for anything unexpected. The brief has no code for this |
| 503 | `UNAVAILABLE`, only for login and sign-up without Redis |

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
| `audit_logs` | `{at: -1, _id: -1}`. An older `{at: -1}` may still exist, because the server never drops an index. It does no harm |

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
| `queue:{eventId}` | sorted set, score is the join number | The waiting line |
| `joins:{eventId}` | counter | The last join number given out |
| `admitted:{eventId}:userId` | string with expiry | Proof of admission |
| `queues` | set of event ids | Tells the worker which queues to check |

The braces around the event id are part of the key. They are a Redis hash tag: all keys of one event live in the same slot, so a script or `MULTI` may use them together, also on a sharded database. `queues` is in another slot, so it is always used on its own.

- **Joining:** first the event id is added to `queues`, so no queue is ever unknown to the worker. Then one Lua script does the rest in a single step. A user who is already admitted is not queued. A new user gets the next join number, and someone who is already waiting keeps their place. Ids are never removed from `queues` when a queue looks empty, because someone could be joining at that moment.
- **Admission worker:** read the first users, then set their `admitted` keys and remove them from the queue in one `MULTI`. With `ZPOPMIN` first, as in section 16, a crash in between would lose them. Like the sweeper, it never overlaps itself and survives a failed run.
- **Unanswered admissions:** if Redis does not answer, the worker keeps trying to let in the same users before anyone else in that queue. It remembers them only in memory, so a server restart ends the retries. What happens then depends on whether `letIn()` ran in Redis:
  - **It never ran:** the original users are still at the front of the queue.
  - **It ran, and the admission is still valid:** they are in, and find out when their page reconnects.
  - **It ran, but the admission expired while the server was down:** they must join the queue again and may get a later place. Nobody is locked out. We accept the last case and add no storage for it.
- **`MOVED` and `CROSSSLOT`:** these errors of a sharded Redis database stop the server at startup. If one appears later, the request returns `SERVER_ERROR`, the terminal explains the problem, and no place or admission is reported as successful. The original text is never printed, because it can contain a server address. safeError() handles both cases: the error itself, and errors listed in replies by a failed MULTI. This was not tested on a sharded database.
- **Slow Redis:** every waiting room command waits at most 2 seconds. After an outage of Redis, all socket connections are dropped, so the pages join again and reload.

| Socket.IO event | Payload | Goes to |
|---|---|---|
| `event:join` (from client) | `{eventId}` | joins room `event:{eventId}` if admitted, and answers `{ok: true}` or `{ok: false, code}` |
| `seat:update` | `{eventId, seatNo, status}` | `event:{eventId}` |
| `queue:position` | `{eventId, position}` | `user:{userId}` |
| `queue:admitted` | `{eventId}` | `user:{userId}` |

- **Change stream:** the only source of `seat:update`. After an error it continues from the last resume token. If that is no longer valid, it starts fresh and makes the clients reload their seats, by dropping their connections at network level. Socket.IO clients reconnect after that, but not after a normal server disconnect.
- **Server restart:** the resume token is kept only in memory, so it does not survive a restart. It isn't needed: a restart ends every socket, so browsers reconnect, join again and reload all seats. The server opens the change stream before it accepts connections, so no change is missed after the reload.
- **Expired login:** a socket without a valid token is refused with `UNAUTHENTICATED`, and the page logs out. When a token expires during a connection, the server cuts the connection, and the next try is refused.
- **Queue demo:** `npm run demo` starts the server with 12 simulated users ahead of the first person in each event's queue, and 1 admission every 2 seconds. They exist only in Redis and cannot log in, hold or book. The queue page labels them as simulated, because `/health` returns `demo: true`. The demo uses only Redis keys that start with `demo:`, and clears those at each start. It refuses to start if `NODE_ENV` is `production`. The normal queue code has no fake users.
- One server process is assumed.

## Group D: analytics, admin, and the real site

- Analytics, audit log, organiser's events and users list. An organiser sees only their own events' numbers.
- **Sales:** one MongoDB aggregation over the event's seats. `$match` keeps this event's seats, `$group` counts each status and adds up the prices of booked seats, and `$project` removes the empty `_id`.
- **Audit log:** the newest 500 entries. If two have the same time, the one with the higher id comes first.
- **Accounts:** organiser and admin accounts are created only by `npm run seed`, on purpose. Sign-up always makes a customer, and no page or route can change a role. Otherwise any visitor could make themselves an admin.
- `USE_MOCK` is `false` in `client/src/api.js`. The demo login buttons, the "Mock mode" footer and "Simulate losing the race" disappear, as designed.
- The student tests the whole site by hand with `checklist.md`.

## Load tests (M11)

Status: done. All 115 tests (110 from before, 5 new) passed, and all 14 load test runs were valid. Results in `results/load-2026-12-30-174838.md`.

- **Correct:** the atomic route had 0 double-held seats in every run. The naive route had 475 to 500 of 500 in the measured runs.
- **The price:** the atomic route handled fewer requests per second than the naive one in all 6 measured pairs of runs. The middle values of the 3 runs were 201 against 224 with 50 users, and 178 against 229 with 200 users.

- **Local only:** `npm run load:db` starts MongoDB 8.0 and Redis in Docker, reachable only from this laptop. MongoDB is a replica set with one member, because we use transactions and change streams.
- **Never the cloud:** in load mode `config.js` reads `loadtest/load.env` instead of `server/.env`, and stops unless both addresses are exactly the local ones. It also refuses to run in production.
- **`npm run load`:** 2 warm-ups, then 12 measured runs of k6: 3 per route with 50 and 200 users. Test users get their tokens and admissions directly, so only holds are measured.
- **Double holds** are counted in the database, from the audit log.
- **Results:** a new file in `results/` for each time, with all runs, the laptop and the limits.

## A payment just as the hold ends

Status: done on my laptop. `npm run test:race` passed (10 of 10 tests, with 48 close rounds of 240), and all 8 runs of `npm run load:race` were valid. Results in `results/race-2027-01-02-134604.md`. The first run on GitHub is not checked yet.

- **Safe version:** 3,120 measured rounds, 841 of them close. No seat sold twice, no seat taken from another user and no wrong refusal.
- **Broken version:** 3,120 measured rounds, 1,077 of them close. 44 seats sold twice (5 to two different people, 39 to one person who clicked twice), 3 seats taken from another user and 108 wrong refusals.
- **Bug found and fixed in `bookingService.js`:** a second click just after the end was refused while the first click was still being saved. Now `freeExpired` runs before the refusal and waits for the first click, so the second click gets the same booking.

- **The question:** what happens if a payment, the end of its hold, the sweeper and another user meet at the same moment?
- **The rule:** the server decides when it checks the hold. A payment that passes the check in time gets the seat, even if it is saved a moment after the end.
- **`npm run test:race`:** exact tests that pause a payment, then 240 rounds around the end of a hold. It uses the Docker databases of `npm run load:db`, the database `seatrush_test`, and never `server/.env`. `npm test` skips these tests unless both databases are on the same computer, as on GitHub.
- **After every round** the seat, bookings, payments, audit log and answers must agree.
- **Close rounds:** the server checked the seat at most 10 ms from the end of the hold, and the sweeper or Ravi tried to take it at most 20 ms from that check. The test fails unless at least 30 of 240 rounds are close, and the payment and the end of the hold each win at least 5 of them.
- **The broken version** (`loadtest/brokenBooking.js`) checks first and books in a second step. It proves that the checks find the bug. The real server has no route to it.
- **`npm run load:race`:** 1 warm-up and 3 measured runs for each version, with 1,040 rounds each, on the local load test databases. It saves a new `race-` file in `results/`.

## Limits for login and sign-up

Status: all 136 tests passed on my laptop (117 from before, 19 new). All three checks on the live site passed: 5 wrong logins with false `X-Forwarded-For` headers gave 401 and the 6th gave 429, a false `CF-Connecting-IP` was refused with 403, and a phone on mobile data was counted separately. The numbers and error codes are in `api-changes.md`.

| Redis key | Type | Use |
|---|---|---|
| `login:{address}` | counter with expiry | Wrong passwords from one address |
| `login:{address}:email` | counter with expiry | Wrong passwords for one email from one address |
| `signup:{address}` | counter with expiry | Sign-ups from one address |

- **Files:** `src/services/rateLimit.js` counts, `src/middleware/visitorAddress.js` finds the address, and `test/limits.test.js` tests both.
- **Private:** address and email are in the keys only as an HMAC, a hash made with `JWT_SECRET`.
- **Counting:** one Lua script checks the limits, adds 1 and sets the expiry. Another gives a place back. It never makes a new key.
- **Parallel tries:** a login takes its place before the password is checked. A correct password or a server error gives it back. So more than 5 correct logins for one account at the same moment can also get a 429.
- **Redis down:** no answer within 2 seconds gives 503. If only giving back fails, the login still works, and the place stays taken until the counter expires.
- **The visitor's address:** on Render (`RENDER=true`, set by Render) it is `CF-Connecting-IP`, which Cloudflare writes. Anywhere else it is the address of the connection. `X-Forwarded-For` is never used, because a visitor can send a false one, and `trust proxy` stays off. Of an IPv6 address only the first half counts.
- **If that header is missing on Render,** all visitors share one counter, and the log gets one warning without an address.

## "The server is waking up" message

Status: lint and the build passed on my laptop, not tested by hand yet. The steps are in `checklist.md`, under "Slow server". The files are explained in `frontend-files.md`.

## Tests

- `npm test` uses Node's test runner, one file at a time.
- **On GitHub** (`.github/workflows/tests.yml`): the server tests, lint and the build run on every push and pull request, with their own MongoDB and Redis in Docker. Status: set up, first run not checked yet.
- Connection details come from `server/.env`, except in `npm run test:race`. The database name and Redis prefix come only from `test/test.env`.
- Before connecting, tests stop if a connection setting is missing, the database is not exactly `seatrush_test`, or the prefix is not exactly `test:`.
- Cleanup checks the connected database again, and deletes only Redis keys that start with `test:`.

## Seed

`npm run seed` adds the five demo accounts and three demo events of the mock if they are missing. It deletes nothing. Only the three events it made, recognised by their fixed ids, get their dates moved forward. It refuses to run in production, because the demo password is public.
