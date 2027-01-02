# Click-through checklist

For the whole site on the real server.

**Setup:** run `npm run seed` and `npm run dev` in `server/`, then `npm run dev` in `client/`. Close old SeatRush tabs and open `http://localhost:5173`. The footer should show `mongo up, redis up`. The demo accounts are `customer1`, `customer2`, `organiser1`, `organiser2` and `admin1`, all `@example.com`, password `demo1234`. For two users at once, open a second window with Ctrl+N.

## Customer

- [ ] Register a new account, log out, and log in again.
- [ ] **Login limit:** log in as `customer2` with a wrong password 5 times. The 6th time it says "Too many wrong passwords. Try again in 15 minutes." The correct password is now refused too, but `customer1` can still log in. Do this last, or wait 15 minutes before you use `customer2` again.
- [ ] Open an event and join the queue. The seat map opens by itself.
- [ ] Hold a seat and refresh. The seat is still yours.
- [ ] Pay. You see a ticket, and it is in My bookings.

## Two windows

Log in as `customer1` and `customer2`, and open the same event.

- [ ] **Live change:** hold a seat in one. It turns amber in the other within about a second. Release it, and it turns green.
- [ ] **Race:** select the same seat in both, then press Hold in both as fast as you can. Only one gets it. The other sees "just taken", or the button disappears because the live update came first.
- [ ] **Failed payment:** press "Make the payment fail". You return to the map with a message, and the seat is green in both.
- [ ] **Hold expiry:** stop the server and start it in PowerShell with `$env:HOLD_SECONDS=20; npm run dev`. Hold a seat and wait. You see "Your time ran out", and the seat is green in both. Afterwards run `Remove-Item Env:HOLD_SECONDS` and restart the server.

## Seat page

- [ ] Open `/events/<id>/seats` as a user who has not queued. You go to the queue.
- [ ] Open `/events/wrong-id/seats`. It says "Event not found."
- [ ] **Server restart:** with the map open, stop the server. It says "Connection lost". Start the server again. The map recovers by itself, and holds and bookings are still there.

## Slow server

- [ ] **Notice:** in F12 > Network, choose a custom profile with 5,000 ms latency and reload. After about 3 seconds you see "The free server may be waking up", and the page does not move. It disappears when the last answer is there. Switch the profile off again.
- [ ] **Phone:** in F12, set the screen to 360 x 640 and repeat this on the seat map and the payment page. The notice never covers Hold or Pay, also when you scroll.
- [ ] **No answer:** stop the server and run `node -e "require('net').createServer(() => {}).listen(4000)"`. Reload the events page. After 90 seconds the notice disappears and a red box says "The server did not answer. Please try again." Press Ctrl+C and start the server again.

## Queue demo

- [ ] Stop the server and run `npm run demo`. You start at 13, go down by one every 2 seconds, and see the "simulated" note.

Stop the demo and start `npm run dev` again.

## Organiser (`organiser1`)

- [ ] My events shows Demo Rock Night and Demo Comedy Evening, plus any you created, but not Demo Tech Talk.
- [ ] Create an event. It appears in the list with all seats available.
- [ ] Book a seat of one of these events as a customer, then press "Refresh the counts". Booked goes up by 1, and the value by that seat's price.
- [ ] Open `/organiser/events/d00000000000000000000003`. It says "This event belongs to another organiser."

## Admin (`admin1`)

- [ ] All events are listed, and the link above now works.
- [ ] The audit log shows your holds, releases, expiry, failed payment and bookings, newest first.
- [ ] Users lists every account, with no password data.
