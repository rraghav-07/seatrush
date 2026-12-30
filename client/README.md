# SeatRush client

    npm install
    npm run dev      # http://localhost:5173
    npm run lint
    npm run build

Uses the real server, so start `npm run dev` in `../server` first. To work without a
server, set `USE_MOCK = true` in `src/api.js`: a mock server then runs inside the browser.

- **Demo logins:** `customer1`, `customer2`, `organiser1`, `organiser2` and `admin1`, all `@example.com`, password `demo1234`. On the real server, `npm run seed` in `../server` adds them.
- **Two users at once:** open a second window with Ctrl+N and log in as someone else. Don't duplicate the tab, because a duplicate copies the login.
- **Test expiry quickly:** see `../docs/checklist.md`. Only with the mock: run `localStorage.setItem('seatrush-hold-seconds', 20)` in the browser console. Undo it with `localStorage.removeItem('seatrush-hold-seconds')`.
- **Reset the mock's data:** close other SeatRush tabs, then delete `seatrush-mock` in DevTools > Application > IndexedDB and refresh.

Every file is explained in `../docs/frontend-files.md`.
