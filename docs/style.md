# SeatRush visual style: "Doors open"

The look of a printed gig ticket: big condensed type for the few things that matter in a hurry, quiet surfaces for everything else. Every page follows this file. The values live in `client/src/index.css` and nowhere else.

## Colours

| Token | Value | Use | Contrast |
|---|---|---|---|
| `paper` | `#faf6ee` | Page background | |
| `card` | `#ffffff` | Cards; text on dark colours | |
| `ink` | `#1a1614` | Text | 16.7 on paper |
| `muted` | `#625a53` | Secondary text | 6.3 on paper |
| `line` | `#e4dccf` | Card borders and dividers (decoration only) | |
| `control` | `#8a8178` | Borders of inputs and secondary buttons | 3.5 on paper |
| `accent` | `#c9006b` | Main buttons, links, focus rings. Nothing else | 5.3 on paper, 5.7 with white text |
| `accent-dark` | `#a30057` | Main button on hover | 7.8 with white text |
| `accent-light` | `#ff5cad` | Links and focus rings on the dark hero | 6.5 on stage |
| `available` | `#15803d` | Seat available: white text, seat number | 5.0 |
| `held` | `#f59e0b` | Seat held: dark text, clock icon | 8.4 |
| `booked` | `#1e3a5f` | Seat booked: white text, cross icon | 11.5 |
| `error` | `#b3261e` | Errors, always with an icon and text | 6.1 on paper |
| `stage` | `#17121a` | Dark areas: home page hero, landing page auditorium, slim top bar, figure side of the login pages, and the countdown disc | 17.1 with paper text |
| `screen` | `#c4b5fd` | The panel of the seat map's screen. Nothing else | Decoration, no text on it |
| `screen-edge` | `#a78bfa` | The front edge of that screen. Nothing else | Decoration |

- Green, amber and navy mean seat status only. Each always comes with a text label or icon.
- Your own held seat stays amber, with a thick dark outline, a tick and the label "Yours".

## Type

- **Antonio** (condensed): headings, queue position, countdown, seat numbers.
- **Hanken Grotesk**: everything else, 16 px or more for body text, 14 px for small labels.
- Both are self-hosted in `client/public/fonts` under the SIL Open Font License.
- Sentence case everywhere. No all-caps labels, no italics.

## Shapes

- **Ticket stub** (notched edge, dashed tear line): event cards, an organiser's events, the hold panel, payment, bookings and the ticket. Nothing else.
- **Ticket picture** (`Poster`): where a ticket shows an event, a photo is on top with the date and title on it, and the time, venue and price are below the tear line. The event's type is a small label on it. The photo is the organiser's upload or one of our CC0 photos, listed in `image-credits.md`.
- **Panel photo**: on event details, queue, seat map, payment and sales, the heading panel shows the event's photo, cropped, darkened softly around the text (`.on-photo`).
- Everything else is a plain white card: thin border, 32 px corners. No cards inside cards.
- Every page has the same soft style: pill-shaped buttons and inputs, 32 px card corners, and one dark panel with large round corners (`StagePanel`) that holds the heading.
- All pages and the top bar fill the screen up to 2000 px (`.wrap`). Card lists use `.tiles`: as many columns as fit, stretched to fill the row.
- No gradients, glows or drop shadows, except the dark fade behind text on an event's photo, a small shadow when an event card lifts and the soft black shadow between the seat map's screen and its "Screen this way" text. The dark panels have one soft light from above. The landing page may also use a spotlight glow, a ring around the target seat and one fade from dark to light.

## Behaviour

- One magenta button per screen, with a plain verb: "Pay ₹1,500", not "Continue". The landing page repeats "Sign up" in its top bar and at the end.
- Errors say what happened and what to do next.
- The countdown stays in view while a seat is held. In the last 60 seconds the ring thickens, the digits grow and the text says "Less than a minute left".
- Motion is 150 to 250 ms and only when something changes. The home figure, countdown, ticket reveal and the landing page's rush and scenes may be longer.
- With reduced motion, changes are instant.
- Everything works by mouse, touch and keyboard.
