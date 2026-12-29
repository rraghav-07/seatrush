// The mock payment: one button that succeeds and one that fails.
import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import * as api from '../api.js'
import Countdown from '../components/Countdown.jsx'
import Page from '../components/Page.jsx'
import { ErrorBox } from '../components/Status.jsx'
import { money } from '../format.js'
import { useLoad } from '../hooks.js'

export default function Pay() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation() // the seat map passes the held seat; a refresh keeps it
  const { data: event } = useLoad(api.getEvent, id) // only for its type and photo
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const key = useRef(null) // idempotency key of the current payment attempt

  const map = `/events/${id}/seats`
  if (!state?.seat) return <Navigate to={map} replace />
  const { seat, eventTitle } = state

  const backToMap = (notice) => navigate(map, { replace: true, state: { notice } })

  async function pay(payOk) {
    setBusy(true)
    setError(null)
    // After a lost connection we can't know if the payment went through. Sending
    // the same key again is safe: the server returns the first booking, not a second.
    key.current ??= crypto.randomUUID()
    try {
      const reply = await api.createBooking(seat.id, key.current, payOk)
      if (reply.released) return backToMap(`The payment failed, so seat ${seat.seatNo} was released. You were not charged. Pick a seat to try again.`)
      navigate(`/bookings/${reply.id}`, { replace: true, state: { justBooked: true } })
    } catch (err) {
      if (err.code === 'HOLD_EXPIRED') return backToMap(`Your time ran out, so seat ${seat.seatNo} was released. You were not charged.`)
      if (err.code === 'NOT_HOLDER') return backToMap(`Seat ${seat.seatNo} is no longer held for you. You were not charged.`)
      if (err.code !== 'NETWORK') key.current = null // the server answered, so this attempt is over
      setError(err)
      setBusy(false)
    }
  }

  // If a payment is on its way when the time runs out, wait for the server's answer.
  const onExpire = () => busy || backToMap(`Your time ran out, so seat ${seat.seatNo} was released. You were not charged.`)

  return (
    <Page small event={event} title={`Pay for seat ${seat.seatNo}`} intro={eventTitle}
      action={<Link to={map} className="btn btn-plain">Back to the seat map</Link>}>
      <div className="card stub md:grid md:grid-cols-[1fr_auto_1fr]">
        <div className="grid gap-8 p-6 sm:p-10">
          <Countdown expiresAt={seat.holdExpiresAt} onExpire={onExpire} />
          <p className="flex items-end justify-between gap-4">
            <span><span className="block text-muted">{seat.category}, seat</span><strong className="font-display text-7xl leading-none lg:text-8xl">{seat.seatNo}</strong></span>
            <strong className="font-display text-4xl lg:text-5xl">{money(seat.price)}</strong>
          </p>
        </div>
        <div className="tear tear-side" />
        <div className="grid content-center gap-4 p-6 sm:p-10">
          {error && <ErrorBox error={error} />}
          <button type="button" className="btn btn-main" disabled={busy} onClick={() => pay(true)}>{busy ? 'Paying…' : `Pay ${money(seat.price)}`}</button>
          <button type="button" className="btn btn-plain" disabled={busy} onClick={() => pay(false)}>Make the payment fail</button>
          <p className="text-sm text-muted">This is a mock payment. No money moves and no card is needed.</p>
        </div>
      </div>
    </Page>
  )
}
