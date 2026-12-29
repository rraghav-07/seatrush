// The three scenes below the auditorium. Each one plays when it scrolls into view,
// pauses when it leaves, and shows its last frame at once with reduced motion.
import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon.jsx'

// Counts from 0 to "last", one step every "ms", while the element is on screen.
function useSteps(last, ms) {
  const ref = useRef(null)
  const [step, setStep] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? last : 0))
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.5 })
    watcher.observe(ref.current)
    return () => watcher.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || step >= last) return
    const timer = setTimeout(() => setStep(step + 1), ms)
    return () => clearTimeout(timer)
  }, [visible, step, last, ms])

  return [ref, step]
}

function Scene({ title, text, children }) {
  return (
    <li className="mx-auto max-w-3xl px-4 py-16 text-center md:py-24">
      <h2 className="text-4xl sm:text-5xl">{title}</h2>
      <p className="mx-auto mt-3 max-w-lg text-lg text-muted">{text}</p>
      <div className="mt-10">{children}</div>
    </li>
  )
}

// The line steps forward until you, the ringed dot, are next.
function QueueScene() {
  const people = 8
  const [ref, step] = useSteps(people - 1, 500)
  return (
    <Scene title="The queue moves" text="Everyone who joins gets a place in line. Yours counts down while you watch.">
      <div ref={ref} aria-hidden="true" className="overflow-hidden">
        <p key={step} className="animate-step font-display text-9xl font-bold">{people - step}</p>
        {/* The front of the line is in the middle. Each step moves everyone one place (--place) left. */}
        <div className="mt-6 flex py-2 pl-[calc(50%-0.75rem)] [--place:1.5rem] sm:[--place:3rem]">
          {Array.from({ length: people }, (_, i) => (
            <span key={i} className="grid w-(--place) shrink-0 place-items-center transition duration-250 sm:first:ml-[-0.75rem]"
              style={{ opacity: i < step ? 0 : 1, transform: `translateX(calc(var(--place) * ${-step}))` }}>
              <span className={`size-4 rounded-full sm:size-7 ${i === people - 1 ? 'bg-ink outline-2 outline-offset-2 outline-ink' : 'bg-control'}`} />
            </span>
          ))}
        </div>
      </div>
    </Scene>
  )
}

// The seat you picked turns amber, then five minutes start to run.
function HoldScene({ seat }) {
  const [ref, step] = useSteps(9, 700)
  const held = step > 0
  const left = 300 - Math.max(0, step - 1)
  return (
    <Scene title="Your seat is held" text="Pick a seat and it is locked to you for five minutes. Nobody else can take it while you pay.">
      <div ref={ref} aria-hidden="true" className="flex items-center justify-center gap-6 sm:gap-10">
        <div>
          <span className={`grid size-28 place-items-center rounded-lg font-display text-5xl font-bold transition-colors duration-250 ${held ? 'bg-held text-ink outline-4 outline-offset-4 outline-ink' : 'bg-available text-card'}`}>{seat}</span>
          <span className="mt-4 flex items-center justify-center gap-1 font-semibold">{held && <Icon name="tick" />}{held ? 'Yours' : 'Available'}</span>
        </div>
        <div className="relative grid size-36 place-items-center rounded-full bg-stage text-paper">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" fill="none">
            <circle cx="50" cy="50" r="42" pathLength="300" stroke="var(--color-held)" strokeWidth="5" strokeDasharray="300"
              strokeDashoffset={held ? 300 - left : 300} style={{ transition: 'stroke-dashoffset 700ms linear' }} />
          </svg>
          <span className="font-display text-4xl font-bold tabular-nums">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
        </div>
      </div>
    </Scene>
  )
}

function TicketScene({ seat }) {
  const [ref, step] = useSteps(1, 200)
  return (
    <Scene title="The ticket appears" text="Pay before the timer ends and the seat is booked. Your ticket is ready straight away.">
      <div ref={ref} aria-hidden="true" className="min-h-64">
        {step > 0 && (
          <div className="card stub animate-reveal mx-auto max-w-sm text-left">
            <div className="p-6">
              <p className="font-display text-3xl font-bold">Your event</p>
              <p className="mt-1 text-muted">Sample ticket</p>
            </div>
            <div className="tear" />
            <div className="flex items-end justify-between p-6">
              <p><span className="block text-muted">Seat</span><strong className="font-display text-7xl leading-none">{seat}</strong></p>
              <p className="flex items-center gap-1 rounded bg-booked px-3 py-1 font-semibold text-card"><Icon name="cross" className="size-4" />Booked</p>
            </div>
          </div>
        )}
      </div>
    </Scene>
  )
}

export default function Story({ seat }) {
  return (
    <ol>
      <QueueScene />
      <HoldScene seat={seat} />
      <TicketScene seat={seat} />
    </ol>
  )
}
