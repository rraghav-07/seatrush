// The live seat map: loads the seats, applies live updates, and holds a seat.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Countdown from '../components/Countdown.jsx'
import Page from '../components/Page.jsx'
import SeatMap, { Legend } from '../components/SeatMap.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import { money, when } from '../format.js'
import { useLoad } from '../hooks.js'
import { lookOf } from '../seatLook.js'

// Applies one seat:update message. The message never says whose seat it is, so
// "mine" stays while the seat is held, and is cleared once it is not. If our time
// is up, the countdown clears it instead, so that its message is always shown.
function applyUpdate(seats, { seatNo, status }) {
  return seats.map((seat) => {
    if (seat.seatNo !== seatNo) return seat
    const timeUp = status === 'available' && Date.parse(seat.holdExpiresAt) <= Date.now()
    return { ...seat, status, mine: seat.mine && (status === 'held' || timeUp) }
  })
}

// Moves keyboard focus once React has drawn the new screen, because the button
// that was pressed is gone. Not if the user has already moved on to something else.
const focusSoon = (selector) => setTimeout(() => {
  if (document.activeElement === document.body) document.querySelector(selector)?.focus({ preventScroll: true })
}, 50)

export default function Seats() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { data: event } = useLoad(api.getEvent, id) // only for the panel
  const [seats, setSeats] = useState(null)
  const [selected, setSelected] = useState(null) // seat numbers
  const [hovered, setHovered] = useState(null)
  const [notice, setNotice] = useState(location.state?.notice) // e.g. sent here by the payment page
  const [online, setOnline] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loseRace, setLoseRace] = useState(false) // demo only
  const missed = useRef([]) // updates that arrive while the list is loading
  const [joinError, setJoinError] = useState(null) // not in the live room
  const socketRef = useRef(null)
  // These count up, so an answer to an older join or load is ignored
  const joins = useRef(0)
  const loads = useRef(0)

  // Shows an error, or goes to the queue if this user has not been let in.
  const showError = useCallback((err) => {
    if (err.code === 'NOT_ADMITTED') navigate(`/events/${id}/queue`, { replace: true })
    else setNotice(err.message)
  }, [id, navigate])

  // Reads the full list. Updates that came in meanwhile are applied again on
  // top, because the list may have been read just before them.
  const load = useCallback(async () => {
    const turn = ++loads.current
    missed.current = []
    try {
      const list = await api.getSeats(id)
      if (turn === loads.current) setSeats(missed.current.reduce(applyUpdate, list))
    } catch (err) {
      if (turn === loads.current) showError(err)
    }
  }, [id, showError])

  // Joins the live room first and loads the seats after that, so no change is missed.
  const join = useCallback(async () => {
    const turn = ++joins.current
    setJoinError(null)
    try {
      await api.joinEvent(socketRef.current, id)
      if (turn === joins.current) load()
    } catch (err) {
      if (turn !== joins.current) return
      if (['NOT_ADMITTED', 'NOT_FOUND'].includes(err.code)) showError(err)
      else setJoinError(err)
    }
  }, [id, load, showError])

  useEffect(() => {
    const socket = api.connectSocket()
    socketRef.current = socket
    // On the first connection and every reconnection: join the room, reload all seats
    socket.on('connect', () => {
      setOnline(true)
      join()
    })
    socket.on('disconnect', () => {
      joins.current += 1 // an answer that is still on its way no longer counts
      setOnline(false)
    })
    socket.on('connect_error', () => setOnline(false))
    socket.on('seat:update', (msg) => {
      if (msg.eventId !== id) return
      missed.current.push(msg)
      setSeats((all) => all && applyUpdate(all, msg))
    })
    return () => {
      joins.current += 1
      loads.current += 1
      socket.disconnect()
    }
  }, [id, join])

  async function hold(seat) {
    setBusy(true)
    setNotice(null)
    try {
      if (loseRace) await api.simulateRival(seat.id)
      const { seatNo, holdExpiresAt } = await api.holdSeat(seat.id)
      // Only this response tells us the seat is ours
      setSeats((all) => all.map((s) => (s.seatNo === seatNo ? { ...s, status: 'held', mine: true, holdExpiresAt } : s)))
      focusSoon('[data-hold] a') // the button that was pressed is gone
    } catch (err) {
      if (err.code === 'SEAT_UNAVAILABLE') setNotice(`Seat ${seat.seatNo} was just taken by someone else. Pick another one.`)
      else showError(err)
      if (err.code !== 'NETWORK') load()
    }
    setLoseRace(false)
    setBusy(false)
  }

  async function release(seat) {
    setBusy(true)
    setNotice(null)
    try {
      await api.releaseSeat(seat.id)
      setSeats((all) => applyUpdate(all, { seatNo: seat.seatNo, status: 'available' }))
      focusSoon(`[data-seat="${seat.seatNo}"]`)
    } catch (err) {
      showError(err)
      if (err.code !== 'NETWORK') load()
    }
    setBusy(false)
  }

  // Our own countdown ended. Clear "mine" here as well: if someone else takes the
  // seat at once, it goes from held to held and no "available" message comes.
  function expire(seat) {
    setSeats((all) => all.map((s) => (s.seatNo === seat.seatNo ? { ...s, mine: false } : s)))
    setNotice(`Your time ran out, so seat ${seat.seatNo} was released. You were not charged.`)
  }

  const mine = seats?.find((seat) => seat.mine)
  const shown = seats?.find((seat) => seat.seatNo === (hovered ?? selected))

  return (
    <Page small event={event} title="Pick your seat" intro={event && `${event.title}, ${when(event.startsAt)}`}>
      {!online && <ErrorBox error={{ message: 'Connection lost. The map may be out of date until we reconnect.' }} />}
      {online && joinError && <ErrorBox error={joinError} onRetry={join} />}
      {!seats && !joinError && notice && <ErrorBox error={{ message: notice }} onRetry={() => { setNotice(null); join() }} />}
      {!seats && !joinError && !notice && <Loading label="Loading seats" />}
      {seats && (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_300px] xl:grid-cols-[1fr_380px]">
          {/* A card from tablets up. A phone needs the full width for the seats. */}
          <div className="grid min-w-0 gap-5 rounded-(--card-corner) border-line sm:border sm:bg-card sm:justify-items-center sm:p-6">
            <Legend />
            <SeatMap seats={seats} selected={selected} onSelect={setSelected} onHover={setHovered} />
          </div>

          <aside aria-label="Your choice" className="card sticky bottom-2 overflow-hidden p-5 lg:top-4 lg:bottom-auto">
            {/* Here, not at the top of the page, so it is in view on a phone too */}
            {notice && <div className="mb-4"><ErrorBox error={{ message: notice }} /></div>}
            {mine && <HoldPanel eventId={id} eventTitle={event?.title} seat={mine} busy={busy} onRelease={() => release(mine)} onExpire={() => expire(mine)} />}
            {!mine && !shown && <p className="text-lg">Pick a green seat to see its price and hold it.</p>}
            {shown && !shown.mine && <SeatInfo seat={shown} small={Boolean(mine)} />}
            {!mine && shown?.status === 'available' && (
              <button type="button" className="btn btn-main mt-4 w-full" disabled={busy} onClick={() => hold(shown)}>
                {busy ? 'Holding…' : `Hold ${shown.seatNo} for ${money(shown.price)}`}
              </button>
            )}
          </aside>
        </div>
      )}
      {api.USE_MOCK && seats && !mine && (
        <div className="mt-8">
          <button type="button" className="btn btn-plain" aria-pressed={loseRace} onClick={() => setLoseRace(!loseRace)}>Simulate losing the race</button>
          <p className="mt-2 text-sm text-muted">{loseRace ? 'On. Someone will take the next seat you try to hold, just before you.' : 'Demo: makes someone else take the next seat you try to hold.'}</p>
        </div>
      )}
    </Page>
  )
}

function SeatInfo({ seat, small }) {
  return (
    <p data-info className={small ? 'mt-4 border-t border-line pt-3' : ''}>
      <strong className={`font-display ${small ? 'text-xl' : 'text-4xl'}`}>{seat.seatNo}</strong>{' '}
      <span className="ml-2">{seat.category}, {money(seat.price)}</span>
      <span className="block text-muted">{lookOf(seat).label}</span>
    </p>
  )
}

function HoldPanel({ eventId, eventTitle, seat, busy, onRelease, onExpire }) {
  return (
    <div data-hold>
      <Countdown key={seat.holdExpiresAt} expiresAt={seat.holdExpiresAt} onExpire={onExpire}>
        <p><strong className="font-display text-3xl">{seat.seatNo}</strong> is held for you</p>
      </Countdown>
      <div className="tear -mx-5 my-4" />
      <div className="flex gap-2 lg:flex-col">
        {/* The payment page gets the seat this way, so it needs no request of its own */}
        <Link to={`/events/${eventId}/pay`} state={{ seat, eventTitle }} className="btn btn-main flex-1">Pay {money(seat.price)}</Link>
        <button type="button" className="btn btn-plain" disabled={busy} onClick={onRelease}>Release seat</button>
      </div>
    </div>
  )
}
