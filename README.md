# SeatRush

[![Tests](https://github.com/rraghav-07/seatrush/actions/workflows/tests.yml/badge.svg?branch=master)](https://github.com/rraghav-07/seatrush/actions/workflows/tests.yml)

Live Link: [https://seatrush-1.onrender.com/](https://seatrush-1.onrender.com/)

SeatRush is a ticket-booking site for events where many people want the same seats at the same moment. It makes sure that each seat goes to only one person, and shows every change live.

**Main result:** in 12 measured runs, 6 for each route, the naive route double-held 2,930 of 3,000 seats and the atomic route 0 of 3,000. [See all runs](docs/results/load-2026-12-30-174838.md).

**Paying at the last second:** in 3,120 rounds, 841 of them close to the end of the hold, my code sold no seat twice. A broken version, which exists only for this test, sold 44 seats twice in 3,120 rounds, 1,077 of them close: 5 to two different people, and 39 to one person who clicked twice. Everything ran on one laptop. [See all runs](docs/results/race-2027-01-02-134604.md).

This is a student project for a NoSQL databases course. No real tickets are sold and no money moves.

**Built with:** React, Node.js, Express, MongoDB, Redis and Socket.IO.

## The problem: two people, one seat

- **Naive:** read the seat, see that it is free, then write "held". Two people can both read "free" before either of them writes. Then both are told that the seat is theirs.
- **Atomic:** one MongoDB update that says "hold this seat, but only if it is free". MongoDB checks and changes the seat in one step, so only one person can succeed.

I built both and tested them with [k6](https://k6.io). Many users went for the same seats as fast as they could:

| Users | Route | Double-held seats, of 500 | Requests per second | Median time |
|---|---|---|---|---|
| 50 | naive | 492 to 500 | 224 | 208.4 ms |
| 50 | atomic | **0** | 201 | 231.7 ms |
| 200 | naive | 475 to 485 | 229 | 906.0 ms |
| 200 | atomic | **0** | 178 | 1108.4 ms |

Speeds and times are the middle value of 3 runs. Everything ran on one laptop. A double **hold** is the step before a double booking: two people are told that they have the same seat.

The naive route exists only for this comparison, and is off by default.

## Paying at the last second

A hold lasts 5 minutes. What if the payment arrives just as it ends, while someone else wants the seat?

- **Broken:** check the hold, then book in a second step. The hold can end in between. Someone else takes the seat, and then the first payment books it too. If one person clicks twice, both clicks can pass the check, and the seat gets two bookings.
- **Safe:** check the hold and change the seat in one step. Either the payment is in time and gets the seat, or it is refused and nothing is saved.

I timed payments to reach the server around the end of a hold, while a second user, the job that frees old holds, or both went for the same seat. In a quarter of the rounds the customer clicked twice. These are the 3 measured runs per version:

| Version | Rounds | Close rounds | Seats sold twice | Seats taken from someone who had just been told they had them | Booked, but told "too late" |
|---|---|---|---|---|---|
| safe | 3,120 | 841 | **0** | **0** | **0** |
| broken | 3,120 | 1,077 | 44 | 3 | 108 |

**Close** means that the server checked the hold at most 10 ms from its end, and that someone else tried to take the seat at most 20 ms from that check.

**The test found a bug in my own code.** Before the fix, a customer who clicked twice could be refused although the seat was booked for them. The first click was in time, but not saved yet. The second click came just after the end, saw no booking and was refused. The page would then say "You were not charged".

**The fix.** Before the server refuses a payment, it now tries to free that customer's expired hold. MongoDB makes this wait until the first click is saved. Then the server finds the booking and returns it.

## How it works

```mermaid
flowchart LR
  B[React site] -->|requests| E[Express server]
  E -->|holds, bookings, audit log| M[(MongoDB)]
  E -->|queue, admissions| R[(Redis)]
  M -->|change stream| E
  E -->|live seats and queue position, Socket.IO| B
```

- **MongoDB** decides who has a seat. Each seat is its own document.
- **Redis** keeps the waiting line, and who has been let in.
- **The server** tells browsers about a change only after MongoDB has saved it.

A customer joins the queue, is let in, holds one seat for 5 minutes and pays. If they don't pay in time, the seat becomes free again.

## Design choices

| Choice | Why | The price |
|---|---|---|
| One atomic update for each hold | No double holds | In my test about 10% fewer requests per second with 50 users, and 22% with 200. Probably because it makes extra database calls, but I did not measure the cause |
| One document per seat | Each seat can change on its own | Many documents for each event |
| A transaction for each booking | Seat, booking, payment and log entry are saved together or not at all | More work per booking, and MongoDB must be a replica set |
| A background job ends old holds | MongoDB's own expiry (a TTL index) would delete the whole seat | A seat can stay "held" about a second too long |
| Live updates from a change stream | It sees every seat change, whichever part of the server made it | Median 198 to 220 ms in [three runs](docs/results/live-updates.md) with a cloud database. My target was 200 ms |
| The waiting room in Redis | Fast, and keeps people in order | A second database to run |

## Run it

**You need:** Node.js 22, Redis, and MongoDB as a replica set, such as MongoDB Atlas.

**1. Settings.** Create the file `server/.env` with these names and your own values. Never commit it.

- `MONGODB_URI`
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`
- `REDIS_TLS`: the text `true` or `false`
- `JWT_SECRET`: a long random text that signs the logins

Optional settings are listed in [the backend plan](docs/backend-plan.md#settings).

**2. Server**, in one terminal:

```
cd server
npm install
npm run seed
npm run dev
```

**3. Site**, in a second terminal:

```
cd client
npm install
npm run dev
```

Open http://localhost:5173.

**Demo accounts.** `npm run seed` adds two customers, two organisers and an admin, and prints their password: `customer1`, `customer2`, `organiser1`, `organiser2` and `admin1`, all `@example.com`. **They are for local use only.** The password is public, so a public site must use different accounts and passwords. The seed refuses to run in production.

## Tests

- **Automatic:** `npm test` in `server/` runs 136 tests. They use their own test database. 9 more, for paying at the last second, run only if both databases are on the same computer. `npm run test:race` runs them with the databases in Docker.
- **By hand:** [a click-through checklist](docs/checklist.md) for the whole site.
- **Race and load tests:** need Docker, and use only local databases. Only `npm run load` also needs k6. Run these in `server/`:

```
npm run load:db        # first: starts MongoDB and Redis in Docker

npm run test:race      # paying at the last second: exact tests and 240 rounds
npm run load:race      # the large run, with a report. Stop load:server first

npm run load:server    # for the load test of holds: keep this running
npm run load           # in a second terminal

npm run load:stop      # at the end: deletes the local databases
```

## Limits

- Payment is a mock.
- The design assumes one server.
- I load-tested only holds, and only on one laptop that also ran k6 and both databases. This does not show how a real site would grow.
- There is no bot detection.
- Login allows 5 wrong passwords for one email from one address, and 100 from one address in total, in 15 minutes. Sign-up allows 100 tries an hour from one address. People on the same network, such as a college, often share one address. So someone there can block your login from that network for up to 15 minutes, by typing your email with wrong passwords or by using up the 100. It still works from another network, such as mobile data.
- The live site uses a free server, which sleeps after 15 minutes without visitors. The first visit after that can take about a minute. The page says so after 3 seconds, and gives up after 90.
- If Redis is down, nobody can log in or sign up, because the limits are counted there.
- Sign-up makes only customers. Organiser and admin accounts come from the seed.

## 5-minute demo

**Before you start:**

1. Stop `npm run dev` in `server/`, and start `npm run demo` there instead. Start it fresh each time, because that clears the old queue. Keep the site running.
2. Open three separate windows with Ctrl+N, and log in as `customer1`, `customer2` and `admin1`.
3. Open the same event in both customer windows. In the admin window, open the sales of that event.

| Time | Do | Say |
|---|---|---|
| 0:00 | Press "Join the queue" in both customer windows, one right after the other | The problem: many people, one seat. The 12 people ahead are simulated. The line is kept in Redis, and one person is let in every 2 seconds |
| 0:30 | Both seat maps have opened by themselves | The naive way reads, then writes. Mine does both in one step |
| 1:00 | Select the same green seat in both windows. Press Hold in both, as fast as you can | Only one update can win. The other window says "just taken", or its button disappears because the live update came first |
| 1:45 | Pay in the window that won. The seat turns navy in the other one | Seat, booking, payment and log entry are saved together. A change stream tells the other window |
| 2:30 | Show the results table above | 2,930 double-held seats against 0, and what it costs in speed |
| 3:30 | In the admin window, press "Refresh the counts", then open the audit log | The sale is counted, and every step is recorded |
| 4:20 | Show the limits above | What I did not test, and what comes next |

## More

- [Backend plan](docs/backend-plan.md): settings, endpoints, indexes and Redis keys
- [API changes](docs/api-changes.md): what the server and the site send each other
- [Frontend files](docs/frontend-files.md): every file explained
- [Naive and atomic holds compared](docs/results/compare-holds.md): an earlier, smaller test with a cloud database
