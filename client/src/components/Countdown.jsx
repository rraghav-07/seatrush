// The hold timer: a ring that empties, and becomes urgent in the last 60 seconds.
// It is only a display. The server decides when a hold has really ended.
import { useEffect, useEffectEvent, useState } from 'react'

const FULL_RING = 300 // seconds: a normal hold
const LENGTH = 2 * Math.PI * 42 // length of the ring's line, for a radius of 42

const secondsLeft = (isoDate) => Math.max(0, Math.ceil((Date.parse(isoDate) - Date.now()) / 1000))

// children: a line shown above the text, such as the seat number.
export default function Countdown({ expiresAt, onExpire, children }) {
  const [left, setLeft] = useState(() => secondsLeft(expiresAt))
  const expire = useEffectEvent(onExpire)

  useEffect(() => {
    // Works from the clock instead of counting ticks, so a sleeping tab catches up
    const timer = setInterval(() => {
      const next = secondsLeft(expiresAt)
      setLeft(next)
      if (next === 0) {
        clearInterval(timer)
        expire()
      }
    }, 250)
    return () => clearInterval(timer)
  }, [expiresAt])

  const urgent = left <= 60
  const digits = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <div className="flex items-center gap-4" data-urgent={urgent}>
      <div className="relative grid size-24 shrink-0 place-items-center rounded-full bg-stage text-paper">
        <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" fill="none" aria-hidden="true">
          <circle cx="50" cy="50" r="42" stroke="var(--color-paper)" strokeWidth="1" opacity="0.4" />
          <circle cx="50" cy="50" r="42" stroke="var(--color-held)" strokeWidth={urgent ? 10 : 4} strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - Math.min(1, left / FULL_RING))} style={{ transition: 'stroke-dashoffset 1s linear, stroke-width 250ms' }} />
        </svg>
        <span role="timer" className={`font-display font-bold tabular-nums transition-transform duration-250 ${urgent ? 'scale-125' : ''} text-2xl`}>{digits}</span>
      </div>
      <div>
        {children}
        {/* role="status" makes screen readers say the change once, not every second */}
        <p role="status" className={urgent ? 'text-lg font-bold' : ''}>{urgent ? 'Less than a minute left' : 'Time left to pay'}</p>
      </div>
    </div>
  )
}
