# Frontend files explained

All paths are inside `client/`. The visual rules are in `style.md` and the API additions in `api-changes.md`.

## How a request travels

1. A page calls a function from `src/api.js`, such as `holdSeat(id)`.
2. `api.js` adds the login token and sends it to the real server or, if `USE_MOCK` is `true`, to the mock (`mock.js`).
3. The reply comes back as data, or as an `ApiError` with a `code` such as `SEAT_UNAVAILABLE`.
4. Live changes come the other way, through the object `connectSocket()` returns.

## Core (`src/`)

| File | What it does | Worth knowing |
|---|---|---|
| `main.jsx` | Starts React, the router and the login state | |
| `App.jsx` | Nav, footer, and the table of URLs and pages | Also scrolls to the top and moves keyboard focus when the page changes |
| `api.js` | One function per endpoint, the token, errors, and the `USE_MOCK` switch | `USE_MOCK` is `false`: the site uses the real server. `request` counts slow requests (over 3 seconds) and gives up after 90 seconds, but never repeats one |
| `mock.js` | A fake server in the browser: routes, the expiry sweeper, queue admission and fake Socket.IO | `withDb` runs all work inside one lock, which does the job of MongoDB's atomic update |
| `mockData.js` | Demo users, events and seats | `makeSeats` creates one seat record per seat, like the real design |
| `auth.jsx` | `AuthProvider` keeps the logged-in user; `RequireRole` guards pages | Guards are for clear screens. The server must check roles too |
| `hooks.js` | `useAuth`, `useLoad` (load data for a page), `startPage` (where to go after login) | `useLoad` ignores replies that arrive after the page changed |
| `format.js` | Formats rupees and dates | |
| `seatLook.js` | Colour, icon and label of each seat status | Used by the seat map, legend and analytics |
| `index.css` | Fonts, every colour, and shared styles (buttons, cards, ticket stub, table) | Colours are defined only here |
| `photos.js` | Picks an event's photo, and makes an uploaded one small enough to save | An upload is saved as text inside the event |

## Components (`src/components/`)

| File | What it does |
|---|---|
| `Nav.jsx` | Top bar. Links depend on the role |
| `SlimBar.jsx` | The slim dark bar on the landing page, instead of `Nav` |
| `AuthLayout.jsx` | The page around login and sign-up: the switch and form on one side, SeatRush and `VenueFigure` in a rounded panel on the other. It stays in place when you switch, so only the form changes |
| `WakingNotice.jsx` | "The free server may be waking up", on every page while a request is slow. It takes no space, so the page does not move, and sits below the top bar, away from the Hold and Pay buttons |
| `StagePanel.jsx` | The dark, rounded, softly lit panel on login, home and at the top of every page |
| `DateTile.jsx` | An event's day and month in a soft square |
| `Page.jsx` | Heading, intro, width and browser tab title of a page. `small` gives a lower heading panel; `action` puts a button in it |
| `Status.jsx` | `Loading`, `Empty` and `ErrorBox` |
| `Icon.jsx` | The line icons: clock, cross, tick, down arrow, alert |
| `Field.jsx` | A labelled input with a hint and an error |
| `Table.jsx` | A table whose rows become blocks on a phone |
| `Poster.jsx` | The photo on top of a ticket, with date, type and title |
| `EventType.jsx` | The kind of event, such as "Movie", as a small label |
| `EventCard.jsx` | An event as a ticket: picture on top, details on the stub |
| `VenueFigure.jsx` | The interactive drawing on the home, login and sign-up pages. `spot` turns 3D points into 2D ones, and `box` draws one solid from its corners |
| `SeatMap.jsx` | The seat grid and legend. `memo` means a live update redraws only the seat that changed. `blockSizes` decides where the walking aisles go; they are display only |
| `Screen.jsx` | The curved screen below the last row, drawn as SVG, with "Screen this way" |
| `Countdown.jsx` | The hold timer ring. It calculates from the clock, so a sleeping tab catches up |

## Pages (`src/pages/`)

| File | URL | What it does |
|---|---|---|
| `Home.jsx` | `/home` | For logged-in users. What SeatRush does, upcoming events, questions |
| `Events.jsx` | `/events` | Event list |
| `EventDetail.jsx` | `/events/:id` | Date, venue, prices, "Join the queue" |
| `Login.jsx`, `Register.jsx` | `/login`, `/register` | Accounts. After login you return to the page you wanted, or go to `/home` |
| `Queue.jsx` | `/events/:id/queue` | Joins the queue, shows the live position, opens the seat map when admitted |
| `Seats.jsx` | `/events/:id/seats` | Loads seats, applies `seat:update`, holds and releases |
| `Pay.jsx` | `/events/:id/pay` | Mock payment, with the idempotency key |
| `Ticket.jsx` | `/bookings/:id` | One booking as a ticket |
| `MyBookings.jsx` | `/bookings` | The customer's bookings |
| `MyEvents.jsx` | `/organiser` | An organiser's own events, or all for an admin |
| `CreateEvent.jsx` | `/organiser/new` | New event with seat categories |
| `Analytics.jsx` | `/organiser/events/:id` | Real counts and the value of booked seats |
| `Audit.jsx`, `Users.jsx` | `/admin/audit`, `/admin/users` | Admin lists |
| `NotFound.jsx` | anything else | Unknown address |

## Other files

| File | What it does |
|---|---|
| `index.html` | The one HTML page React fills in |
| `vite.config.js` | Turns on React and Tailwind, and fixes the port at 5173 |
| `.oxlintrc.json` | Lint rules |
| `package.json`, `package-lock.json` | Packages and their exact versions |
| `public/favicon.svg` | Tab icon |
| `public/fonts/` | Antonio and Hanken Grotesk, with their licences. The `-ext` files hold extra characters such as ₹ |

## Questions a reviewer may ask

**How do you stop double booking?** The real server uses one conditional `findOneAndUpdate`, which MongoDB applies atomically (`holdSeat` in `server/src/services/holdService.js`). In the mock, `withDb` in `mock.js` holds one browser lock while it reads, checks and writes. The mock proves the screens work, not the database design.

**Why not `localStorage` for the mock data?** The first version used it. In a test where two windows tried to hold the same seat at once, both won 2 of 8 times, because another window can briefly see old `localStorage` data even inside the lock. IndexedDB does not have that problem.

**How does the page know a seat is mine?** `seat:update` never says who holds a seat. `Seats.jsx` sets `mine` from the hold response, and clears it when the seat is no longer held or when the user's own countdown ends.

**What if an update arrives while the seat list is loading?** `Seats.jsx` keeps those updates in `missed` and applies them on top of the list.

**What if the connection drops during payment?** The page keeps the same idempotency key for the retry, so the server returns the first booking instead of making a second.

## `src/landing/`: the landing page at `/`

Everything the landing page needs is in this folder, so it can be replaced without touching other pages. Logged-in users are sent to `/home` instead.

| File | What it does | Worth knowing |
|---|---|---|
| `Landing.jsx` | The page: hero text, buttons, contact details (placeholders) | Holds the chosen seat and the phase: ready, running, booked |
| `Auditorium.jsx` | The canvas: seats, spotlight and the rush | `placeSeats` works out the rows, `dotAt` moves one dot. The frame loop sleeps when nothing moves or it is off screen |
| `Story.jsx` | The three scenes: queue, hold, ticket | `useSteps` counts up only while a scene is on screen |
