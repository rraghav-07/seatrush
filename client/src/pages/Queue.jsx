// The waiting room. Joins the queue, shows the live position, and opens the
// seat map by itself when the server admits this user.
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import { useLoad } from '../hooks.js'

export default function Queue() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: event } = useLoad(api.getEvent, id) // only for its title, type and photo
  const { data: health } = useLoad(api.getHealth) // only for the demo note, so an error is ignored
  const [position, setPosition] = useState(null)
  const [start, setStart] = useState(1) // the first position we saw, for the progress bar
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const socket = api.connectSocket()
    const openSeatMap = () => navigate(`/events/${id}/seats`, { replace: true })
    const move = (next) => { setPosition(next); setStart((first) => Math.max(first, next)) }

    // Joining again keeps your place, so this is safe after a refresh or reconnect.
    async function join() {
      try {
        await api.joinQueue(id)
        const queue = await api.getQueue(id)
        setError(null)
        if (queue.admitted) openSeatMap()
        else move(queue.position)
      } catch (err) {
        setError(err)
      }
    }

    socket.on('connect', join) // the first connection and every reconnection
    socket.on('disconnect', () => setError({ message: 'Connection lost. You keep your place, and we are reconnecting.' }))
    socket.on('connect_error', () => setError({ message: 'Cannot reach the queue. Trying again.' }))
    socket.on('queue:position', (msg) => msg.eventId === id && move(msg.position))
    socket.on('queue:admitted', (msg) => msg.eventId === id && openSeatMap())
    return () => socket.disconnect()
  }, [id, navigate, attempt])

  return (
    <Page small event={event} title="You're in the queue" intro="Keep this page open. The seat map opens by itself when it is your turn.">
      {error && <ErrorBox error={error} onRetry={() => { setError(null); setAttempt((n) => n + 1) }} />}
      {!position && !error && <Loading label="Joining the queue" />}
      {position && (
        <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
          <div className="card p-6 text-center sm:p-10">
            <p role="status">
              <span className="block text-lg">Your position{event && ` for ${event.title}`}</span>
              {/* A new key makes React replace the number, which restarts its animation */}
              <span key={position} data-position className="animate-step block font-display text-9xl leading-tight font-bold md:text-[14rem]">{position}</span>
              <span className="block text-muted">{position === 1 ? 'You are next.' : `${position - 1} ahead of you.`}</span>
            </p>
            <div role="progressbar" aria-label="Progress through the queue" aria-valuemin={0} aria-valuemax={start} aria-valuenow={start - position}
              className="mt-6 h-3 overflow-hidden rounded-full bg-line">
              <div className="h-full origin-left rounded-full bg-ink transition-transform duration-250"
                style={{ transform: `scaleX(${(start - position + 1) / (start + 1)})` }} />
            </div>
          </div>
          <section className="card p-6 sm:p-10">
            <h2 className="text-3xl">When it is your turn</h2>
            <ul className="mt-4 grid gap-4 text-lg text-muted">
              <li>Pick one seat and hold it. Nobody else can take it.</li>
              <li>You then have five minutes to pay.</li>
              <li>If you refresh this page, you keep your place.</li>
            </ul>
          </section>
        </div>
      )}
      {(api.USE_MOCK || health?.demo) && <p className="mt-4 text-sm text-muted">Demo: the people ahead of you are simulated.</p>}
    </Page>
  )
}
