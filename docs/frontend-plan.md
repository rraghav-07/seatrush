# SeatRush frontend plan

Status: approved. Scope: `client/` only.
The frontend is deliberately built before the backend. This overrides the build order in section 14 of the project brief.

## Stack

React (Vite) + Tailwind CSS (with its official Vite plugin, `@tailwindcss/vite`), `react-router-dom` and `socket.io-client`. Nothing else beyond the standard Vite React template.

## How the mock works

- **`src/api.js`** is the only file pages import for data. It has one function per endpoint, plus `connectSocket()`. `USE_MOCK = true` at the top chooses between the mock and the real server (`fetch` and socket.io-client). Switching to the real server changes only this file.
- **`src/mock.js`** is a fake server with the same paths, response shapes and error codes as section 16. Its data lives in IndexedDB, so it survives a refresh. (The first version used `localStorage`. A test with two windows showed that a window can briefly read old data from it, even inside the lock, and both users won the same seat.)
- **Two windows act like two users.** `BroadcastChannel` carries the fake socket events between them. The login token is in `sessionStorage`, so each window can have its own user.
- **One browser lock** (`navigator.locks`) wraps every read-then-write of the mock data. Holds, the expiry sweeper and queue admission all run inside this same lock, so they can never interleave, even across windows.
- **Simulated queue users** are labelled as simulated in the UI, because the spec says to invent no users.

The real-server code is written in step 1 but stays untested until the backend exists.

## Rules

1. **One seat per booking**, because `POST /bookings` takes a single `seatId`.
2. **One held seat per event.** A customer can hold only one seat per event at a time.
3. **The users list is read-only.** New accounts are always customers. The organiser and admin accounts come from seed data.
4. **Demo events and prices are made up**, in ₹, and labelled as demo data.
5. **`seat:update` says only which seat changed and its new status** (`seatNo`, `status`, plus `eventId` for the room). It never says whose seat it is. The client therefore:
   - sets `mine` from the hold response (and from `GET /events/:id/seats` on a full load);
   - clears `mine` when that seat becomes available;
   - also clears `mine` when its own countdown ends. An expired hold can be taken by someone else before the sweeper runs. The seat then goes from held to held, and no "available" message is sent.
6. **Idempotency key:** each payment attempt gets a new key, but retrying after a network error reuses it.
7. **Failed payment** releases the seat, so the user goes back to the map.
8. **Expiry** is decided by the server. The browser countdown is only a display.
9. **Seat colours** are green (available), amber (held) and navy (booked). Each status also has a text label or icon, so colour is never the only signal.

10. **Visual style** follows `style.md`.

API additions are listed in `api-changes.md`.

## Files in `client/src/`

- **Core:** `main.jsx`, `App.jsx` (routes), `api.js`, `mock.js`, `mockData.js` (demo data), `auth.jsx` (login state and route guard), `hooks.js`, `format.js`, `seatLook.js`, `index.css`
- **`components/`:** `Nav`, `Page`, `Status` (loading, empty and error), `Icon`, `Field`, `EventCard`, `VenueFigure`, `SeatMap`, `Screen`, `Countdown`, `Table`
- **`pages/`:** `Home`, `Events`, `EventDetail`, `Login`, `Register`, `Queue`, `Seats`, `Pay`, `Ticket`, `MyBookings`, `CreateEvent`, `MyEvents`, `Analytics`, `Audit`, `Users`, `NotFound`

Files are added in the step that needs them. Each one is explained in `frontend-files.md`.

## Steps

Steps 2 to 8 are built in one run. Each one ends with lint, a build, its browser checks and a commit.

**Landing page and split login (built after step 8).** `/` is the landing page (`src/landing/`): a dark auditorium with a spotlight, a simulated rush for one seat, three scenes and placeholder contact details. Logged-in users go from `/` to `/home`. `/login` and `/register` share a split layout with no top bar: a rounded form with a sliding switch, and a softly lit panel with the SeatRush name and the seat figure. After login everyone goes to `/home`, or back to the page they wanted; logout goes to `/`. Guests can still browse `/events`. Check: log in as each of the three roles.

**Home page (built before step 2, now at `/home`, login required).** `/home` is a home page and the event list moves to `/events`. It has a dark hero with an interactive isometric seat block (hover or tap a seat, and one goes available, held, then booked), upcoming events, how it works, what the seat colours mean, questions and a final link to the events. It uses no invented statistics, reviews or users. Check: the figure answers a tap and the keyboard, and "See events" opens `/events`.

**After step 8.** Rework anything generic (`unslop`), then audit every page at 375 px and desktop width (`impeccable`), and re-run all checks.

| # | Build | Browser check |
|---|---|---|
| 1 | Vite, Tailwind, routes, nav, `api.js`, mock with seed data, `docs/api-changes.md` | `npm run dev` opens at `localhost:5173`; nav links work; an unknown URL shows Not Found |
| 2 | **First use the `hallmark` skill to set the visual style** (keeping the seat colours and labels in rule 9). Then event list and detail, with loading, empty and error states | Open an event and see its prices; a made-up event id shows "not found" |
| 3 | Register, login, role-based nav, route guards, logout on 401 | Each demo role sees different links; a customer opening `/admin/users` is blocked; deleting the token in DevTools and then loading My Bookings sends you to login |
| 4 | Waiting room, with admission inside the lock | Your position drops, then the seat map opens by itself; opening the seats URL without queueing sends you to the queue |
| 5 | Live seat map and hold, with the sweeper inside the lock | With two users in two windows, a hold turns the seat amber in both; only the holder sees it marked as theirs; holding a second seat is refused; a "Simulate losing the race" dev button shows the 409 message and refreshes the map; going offline and online in DevTools reloads the seats |
| 6 | Countdown, release, mock payment, ticket, My Bookings | Pay success shows a ticket and a navy seat; pay fail and release both turn it green; with `HOLD_SECONDS = 20`, expiry returns you to the map |
| 7 | Organiser: create event, my events, analytics | A 10 x 10 event shows 100 available; booking one seat changes the counts and value; another organiser can't see the event |
| 8 | Admin audit log and users, then a responsive and error-state pass | Your booking appears in the audit log; every page works at 375 px wide |
