// The dark auditorium on the landing page, drawn on a canvas and seen from the stage.
// - The pointer is a spotlight. On touch, drag sideways (up and down still scrolls).
// - Click a seat, or use the arrow keys, to choose the target of the rush.
// - When "race" goes up by one, a crowd of dots runs to that seat and one wins.
import { useEffect, useRef, useState } from 'react'

const ROWS = 10
const FRONT_SEATS = 20 // farther rows show more seats, because they look smaller
const CROWD = 70
const RUN_MS = 1500 // until the winner sits down
const BOUNCE_MS = 1000 // the others fall back
const LIGHT_RADIUS = 150

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const mix = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - (1 - t) ** 3
const colour = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`)

// Works out where every seat is. Row A is nearest. Farther rows are smaller and
// higher, and each row curves, with its ends closer to the stage.
function placeSeats(width, height) {
  const seats = []
  const spacing = Math.max(width / FRONT_SEATS, 36)
  const farScale = 1 / (1 + 0.14 * (ROWS - 1))
  for (let row = ROWS - 1; row >= 0; row--) { // back to front, so near seats cover far ones
    const scale = 1 / (1 + 0.14 * row)
    const count = 2 * Math.ceil(FRONT_SEATS / scale / 2)
    const rowY = mix(height * 0.12, height - spacing * 1.7, (scale - farScale) / (1 - farScale))
    for (let n = 1; n <= count; n++) {
      const x = width / 2 + (n - (count + 1) / 2) * spacing * scale
      if (x < 8 || x > width - 8) continue // off the screen
      const bend = ((x - width / 2) / (width / 2)) ** 2 * spacing * 0.7 * scale
      seats.push({ name: `${String.fromCharCode(65 + row)}${n}`, row, x, y: rowY + bend, size: spacing * scale * 0.74 })
    }
  }
  return seats
}

// The seat nearest to a point
const nearest = (seats, x, y) => seats.reduce((best, s) => (Math.hypot(s.x - x, s.y - y) < Math.hypot(best.x - x, best.y - y) ? s : best))

// A backrest and a cushion, centred on the seat's position
function seatShape(ctx, { x, y, size }) {
  ctx.beginPath()
  ctx.roundRect(x - size * 0.4, y - size * 0.55, size * 0.8, size * 0.68, size * 0.16)
  ctx.roundRect(x - size * 0.5, y + size * 0.2, size, size * 0.3, size * 0.12)
}

const makeCrowd = (width, height) => {
  const winner = Math.floor(Math.random() * CROWD)
  return Array.from({ length: CROWD }, (_, i) => ({
    winner: i === winner,
    x: mix(-0.1, 1.1, Math.random()) * width, // starts along the edge of the stage
    y: height + 10 + Math.random() * 40,
    reach: i === winner ? 1 : mix(0.5, 0.94, Math.random()), // how close it gets
    sway: mix(-40, 40, Math.random()),
  }))
}

// Where a dot is, and how visible, "time" ms after the start
function dotAt(dot, target, time) {
  const run = easeOut(clamp(time / RUN_MS, 0, 1)) * dot.reach
  const x = mix(dot.x, target.x, run) + Math.sin(run * Math.PI) * dot.sway
  const y = mix(dot.y, target.y, run)
  if (dot.winner || time < RUN_MS) return { x, y, alpha: dot.winner && time > RUN_MS ? 0 : 1 }
  const back = easeOut(clamp((time - RUN_MS) / BOUNCE_MS, 0, 1))
  return { x: mix(x, dot.x, back * 0.7), y: mix(y, dot.y, back * 0.7), alpha: 1 - back }
}

export default function Auditorium({ seat, booked, race, onSeat, onStart, onBooked }) {
  const canvas = useRef(null)
  const scene = useRef(null) // everything the drawing needs, kept outside React for speed
  const [tag, setTag] = useState(null) // where the label beside the target seat goes

  // Set up the canvas once: size, frame loop, and stopping when off screen.
  useEffect(() => {
    const el = canvas.current
    const ctx = el.getContext('2d')
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const colours = Object.fromEntries(['paper', 'line', 'available', 'booked'].map((c) => [c, colour(c)]))
    const s = { calm, seats: [], light: null, goal: null, crowd: [], time: 0, visible: true, frame: 0, last: 0 }
    scene.current = s

    function draw() {
      ctx.clearRect(0, 0, s.width, s.height)
      if (!calm) {
        const glow = ctx.createRadialGradient(s.light.x, s.light.y, 0, s.light.x, s.light.y, LIGHT_RADIUS)
        glow.addColorStop(0, colours.line)
        glow.addColorStop(1, 'transparent')
        ctx.globalAlpha = 0.16
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, s.width, s.height)
      }
      for (const item of s.seats) {
        // How strongly the spotlight hits this seat, from 0 to 1
        const lit = calm ? 0.35 : clamp(1 - Math.hypot(item.x - s.light.x, item.y - s.light.y) / LIGHT_RADIUS, 0, 1)
        const isTarget = item === s.target
        ctx.globalAlpha = isTarget ? 1 : mix(0.2 - item.row * 0.012, 0.95, lit)
        ctx.fillStyle = isTarget ? (s.booked ? colours.booked : colours.available) : colours.line
        seatShape(ctx, item)
        ctx.fill()
        if (isTarget) {
          ctx.strokeStyle = colours.paper
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.globalAlpha = 0.25 // a soft ring, so the target is easy to find
          ctx.lineWidth = 8
          ctx.stroke()
        }
      }
      ctx.fillStyle = colours.paper
      ctx.font = '600 14px "Hanken Grotesk", sans-serif'
      ctx.textAlign = 'center'
      s.crowd.forEach((dot, i) => {
        const { x, y, alpha } = dotAt(dot, s.target, s.time)
        ctx.globalAlpha = alpha
        ctx.beginPath()
        ctx.arc(x, y, dot.winner ? 6 : 4, 0, 7)
        ctx.fill()
        // A few of the losers say why they turn back
        if (!dot.winner && i % 14 === 0 && s.time > RUN_MS) ctx.fillText('Seat taken', clamp(x, 40, s.width - 40), y - 10)
      })
      ctx.globalAlpha = 1
    }

    function step(now) {
      const passed = Math.min(now - s.last, 50) // after a pause, carry on instead of jumping
      s.last = now
      s.light.x = mix(s.light.x, s.goal.x, 0.18)
      s.light.y = mix(s.light.y, s.goal.y, 0.18)
      if (s.crowd.length) {
        const before = s.time
        s.time += passed
        if (before < RUN_MS && s.time >= RUN_MS) s.onBooked()
        if (s.time > RUN_MS + BOUNCE_MS) s.crowd = []
      }
      draw()
      const moving = s.crowd.length || Math.hypot(s.goal.x - s.light.x, s.goal.y - s.light.y) > 0.5
      s.frame = moving && s.visible ? requestAnimationFrame(step) : 0
    }

    // Starts the loop if it is asleep. It stops by itself when nothing moves.
    s.wake = () => {
      if (s.frame || !s.visible || !s.target) return
      if (calm) return draw()
      s.last = performance.now()
      s.frame = requestAnimationFrame(step)
    }

    // Finds the target again after a resize, because seats move and some may be hidden
    s.aim = () => {
      s.target = s.seats.find((item) => item.name === s.name) ?? nearest(s.seats, s.width / 2, s.height)
      setTag({ x: clamp(s.target.x, 60, s.width - 60), y: s.target.y - s.target.size * 0.55 })
      if (s.target.name !== s.name) s.onSeat(s.target.name)
    }

    const resize = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect()
      const seats = placeSeats(width, height)
      if (!seats.length) return // no room for a seat, for example while the page is closing
      const sharp = Math.min(devicePixelRatio, 2)
      el.width = width * sharp
      el.height = height * sharp
      ctx.scale(sharp, sharp)
      Object.assign(s, { width, height, seats })
      s.aim()
      s.light ??= { x: s.target.x, y: s.target.y }
      s.goal = { x: s.target.x, y: s.target.y }
      draw()
      s.wake()
    })
    const watcher = new IntersectionObserver(([entry]) => { s.visible = entry.isIntersecting; s.wake() })
    resize.observe(el)
    watcher.observe(el)
    return () => { resize.disconnect(); watcher.disconnect(); cancelAnimationFrame(s.frame) }
  }, [])

  // Hand the latest props to the drawing. Runs before the canvas is first measured.
  useEffect(() => {
    const s = scene.current
    Object.assign(s, { name: seat, booked, onSeat, onBooked })
    if (!s.seats.length) return
    if (s.target.name !== seat) {
      s.aim()
      s.goal = { x: s.target.x, y: s.target.y }
    }
    s.wake()
  }, [seat, booked, onSeat, onBooked])

  // A new race. With reduced motion, go straight to the result.
  useEffect(() => {
    const s = scene.current
    if (!race) return
    if (s.calm) return s.onBooked()
    s.crowd = makeCrowd(s.width, s.height)
    s.time = 0
    s.goal = { x: s.target.x, y: s.target.y }
    s.wake()
  }, [race])

  const pointFrom = (e) => {
    const box = canvas.current.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  function moveLight(e) {
    scene.current.goal = pointFrom(e)
    scene.current.wake()
  }

  function pick(e) {
    const { x, y } = pointFrom(e)
    onSeat(nearest(scene.current.seats, x, y).name)
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      return onStart()
    }
    const { target, seats } = scene.current
    const inRow = (row) => seats.filter((s) => s.row === row)
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    const jump = { ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (!step && !jump) return
    e.preventDefault() // don't scroll the page
    const row = inRow(target.row + (jump ?? 0))
    const next = jump ? row.length && nearest(row, target.x, target.y) : row[row.indexOf(target) + step]
    if (next) onSeat(next.name)
  }

  return (
    <div role="application" tabIndex={0} aria-label="Auditorium. Arrow keys choose a seat, Enter starts the rush."
      className="relative min-h-60 flex-1 cursor-crosshair touch-pan-y overflow-hidden -outline-offset-4!"
      onPointerMove={moveLight} onPointerDown={moveLight} onClick={pick} onKeyDown={onKeyDown}>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden="true" />
      {tag && (
        <p className={`pointer-events-none absolute -mt-2 -translate-x-1/2 -translate-y-full rounded border border-paper px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-card ${booked ? 'bg-booked' : 'bg-available'}`}
          style={{ left: tag.x, top: tag.y }}>
          {seat} {booked ? 'Booked' : 'Available'}
        </p>
      )}
    </div>
  )
}
