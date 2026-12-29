// How each status looks and reads. "yours" is a held seat with mine: true.
export const LOOK = {
  available: { label: 'Available', colours: 'bg-available text-card' },
  held: { label: 'Held', colours: 'bg-held text-ink', icon: 'clock' },
  yours: { label: 'Yours', colours: 'bg-held text-ink outline-3 outline-offset-2 outline-ink', icon: 'tick' },
  booked: { label: 'Booked', colours: 'bg-booked text-card', icon: 'cross' },
}
export const lookOf = (seat) => LOOK[seat.mine ? 'yours' : seat.status]
