// The figure on the home, login and sign-up pages: a block of seats facing a stage, drawn as SVG.
// Tap a seat and it goes available -> held -> booked, as on the real seat map.
// Drawing rules follow the Hairline style: solid shapes, one outline, one inner line.
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'

const ROWS = 4
const COLS = 6
const STEP_MS = 1500 // time between two statuses in the demo
const START = { '0-1': 'booked', '0-4': 'booked', '1-3': 'held', '2-0': 'booked', '3-5': 'booked' }

const FILL = { available: 'var(--color-available)', held: 'var(--color-held)', booked: 'var(--color-booked)' }
const ICON = { held: 'clock', booked: 'cross' }

// Isometric view: turns a 3D point into a 2D one. x goes right, y towards us, z up.
const spot = (x, y, z) => [230 + (x - y) * 1.6, 96 + (x + y) * 0.8 - z * 1.6]
const point = (x, y, z) => spot(x, y, z).join()

// A box from its two opposite corners: [outline, inner line along the top's front edges].
function box(x0, y0, z0, x1, y1, z1) {
  return [
    [point(x0, y0, z1), point(x1, y0, z1), point(x1, y0, z0), point(x1, y1, z0), point(x0, y1, z0), point(x0, y1, z1)].join(' '),
    [point(x0, y1, z1), point(x1, y1, z1), point(x1, y0, z1)].join(' '),
  ]
}

function Box({ corners, fill }) {
  const [outline, inner] = box(...corners)
  return (
    <g strokeLinejoin="round" stroke="var(--color-paper)">
      <polygon points={outline} fill={fill} strokeWidth="1.5" style={{ transition: 'fill 250ms' }} />
      <polyline points={inner} fill="none" strokeWidth="1" opacity="0.45" />
    </g>
  )
}

// The clock or cross on a seat's back, so colour is not the only sign of its status.
function StatusMark({ status, at: [x, y] }) {
  if (!ICON[status]) return null
  return <Icon name={ICON[status]} className="" x={x - 6} y={y - 6} width="12" height="12"
    style={{ color: status === 'held' ? 'var(--color-ink)' : 'var(--color-card)' }} />
}

// Back row first, so nearer seats cover farther ones.
const SEATS = Array.from({ length: ROWS * COLS }, (_, i) => {
  const row = Math.floor(i / COLS)
  const col = i % COLS
  const x = col * 21
  const y = row * 26
  const floor = (ROWS - 1 - row) * 9 // rows rise as they get farther from the stage
  return { id: `${row}-${col}`, name: `${'DCBA'[row]}${col + 1}`, x, y, floor }
})

export default function VenueFigure() {
  const [status, setStatus] = useState(START)
  const [active, setActive] = useState(null) // the seat under the pointer
  const [shown, setShown] = useState('2-3') // the seat the text below describes
  const figure = useRef(null)
  const timers = useRef([])

  const statusOf = (id) => status[id] ?? 'available'

  // Plays the three statuses on one seat.
  function play(id) {
    timers.current.forEach(clearTimeout)
    // A demo that was cut short jumps to its end
    setStatus((all) => ({ ...all, ...(all[shown] === 'held' && { [shown]: 'booked' }), [id]: 'available' }))
    setShown(id)
    timers.current = ['held', 'booked'].map((next, i) =>
      setTimeout(() => setStatus((all) => ({ ...all, [id]: next })), STEP_MS * i + 400))
  }

  // For the button: the next free seat. When all are sold, start again.
  function playNext() {
    const free = SEATS.find((seat) => seat.id !== shown && statusOf(seat.id) === 'available')
    if (free) return play(free.id)
    setStatus(START)
    play('2-3')
  }

  // Play once when the figure first scrolls into view.
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const watcher = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || calm) return
      watcher.disconnect()
      play('2-3')
    })
    watcher.observe(figure.current)
    return () => { watcher.disconnect(); timers.current.forEach(clearTimeout) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- play once, not after every change
  }, [])

  const seat = SEATS.find((s) => s.id === (active ?? shown))
  const now = statusOf(seat.id)

  return (
    <div ref={figure}>
      <svg viewBox="-16 8 462 322" className="w-full" aria-hidden="true" onPointerLeave={() => setActive(null)}>
        {/* the raised floor under each row, then its seats */}
        {SEATS.map(({ id, x, y, floor }) => (
          <g key={id}>
            {id.endsWith('-0') && <Box corners={[-6, y - 4, 0, COLS * 21, y + 22, floor + 1]} fill="var(--color-stage)" />}
            <g style={{ transition: 'transform 250ms', transform: active === id ? 'translateY(-7px)' : 'none' }}>
              <Box corners={[x, y, floor + 1, x + 15, y + 4, floor + 19]} fill={FILL[statusOf(id)]} />
              <Box corners={[x, y + 4, floor + 1, x + 15, y + 16, floor + 7]} fill={FILL[statusOf(id)]} />
              <StatusMark status={statusOf(id)} at={spot(x + 7.5, y + 4, floor + 13)} />
            </g>
          </g>
        ))}
        <Box corners={[8, 122, 0, 112, 158, 8]} fill="var(--color-stage)" />
        {/* a microphone stand on the stage */}
        <g stroke="var(--color-paper)" strokeWidth="2.5" strokeLinecap="round" fill="none">
          <polyline points={`${point(60, 140, 8)} ${point(60, 140, 30)}`} />
          <polyline points={`${point(56, 140, 8)} ${point(64, 140, 8)}`} />
          <polyline points={`${point(60, 140, 30)} ${point(60, 134, 33)}`} strokeWidth="6" />
        </g>
        {/* Invisible hit areas. They never move, so a lifting seat can't slip from under the pointer. */}
        {SEATS.map(({ id, x, y, floor }) => (
          <polygon key={id} points={box(x - 2, y - 2, floor, x + 18, y + 20, floor + 15)[0]} fill="transparent"
            className="cursor-pointer" data-seat={id} onPointerEnter={() => setActive(id)} onClick={() => play(id)} />
        ))}
      </svg>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
        <p aria-live="polite" className="flex min-w-44 items-center gap-2 text-lg" data-readout>
          <span className="grid size-7 place-items-center rounded border border-paper" style={{ background: FILL[now], color: now === 'held' ? 'var(--color-ink)' : 'var(--color-card)' }}>
            <Icon name={ICON[now] ?? 'tick'} className="size-4" />
          </span>
          Seat {seat.name}: {now}
        </p>
        <button type="button" className="btn btn-plain" onClick={playNext}>Book another seat</button>
      </div>
    </div>
  )
}
