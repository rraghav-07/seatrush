# SeatRush client

    npm install
    npm run dev      # http://localhost:5173
    npm run lint
    npm run build

Runs on a mock server inside the browser by default. To use the real backend,
set `USE_MOCK = false` in `src/api.js`.

- **Demo logins:** `customer1`, `customer2`, `organiser1`, `organiser2` and `admin1`, all `@example.com`, password `demo1234`.
- **Two users at once:** open a second window with Ctrl+N and log in as someone else. Don't duplicate the tab, because a duplicate copies the login.
- **Test expiry quickly:** run `localStorage.setItem('seatrush-hold-seconds', 20)` in the browser console. Undo it with `localStorage.removeItem('seatrush-hold-seconds')`.
- **Reset the demo data:** close other SeatRush tabs, then delete `seatrush-mock` in DevTools > Application > IndexedDB and refresh.

Every file is explained in `../docs/frontend-files.md`.
