// The landing page for people who are not logged in.
// Everything it needs is in this folder, so it can be changed or replaced on its own.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Auditorium from './Auditorium.jsx'
import Story from './Story.jsx'

export default function Landing() {
  const [seat, setSeat] = useState('A7') // the target of the rush
  const [phase, setPhase] = useState('ready') // ready -> running -> booked
  const [race, setRace] = useState(0) // goes up by one for each rush

  function chooseSeat(name) {
    if (phase === 'running') return // the target can't move during a rush
    setSeat(name)
    setPhase('ready')
  }

  function start() {
    if (phase === 'running') return
    setPhase('running')
    setRace(race + 1)
  }

  const news = {
    ready: `Seat ${seat} is free. Tap any seat to change the target.`,
    running: `Everyone is running for ${seat}.`,
    booked: `${seat} is booked. Everyone else hears “Seat taken”.`,
  }[phase]

  return (
    <>
      <title>SeatRush | Everyone wants the same seat. One person gets it.</title>

      <section className="on-stage flex min-h-[calc(100svh-4rem)] flex-col">
        <Auditorium seat={seat} booked={phase === 'booked'} race={race} onSeat={chooseSeat} onStart={start} onBooked={() => setPhase('booked')} />
        <div className="px-4 pt-2 pb-8 text-center">
          <h1 className="text-7xl leading-none sm:text-9xl">SeatRush</h1>
          <p className="mt-3 font-display text-2xl font-bold text-balance sm:text-4xl">Everyone wants {seat}. One person gets it.</p>
          <div className="mt-5 flex flex-col items-center gap-2">
            <button type="button" className="btn btn-plain" aria-disabled={phase === 'running'} onClick={start}>
              {race === 0 ? 'Start the rush' : 'Run it again'}
            </button>
            <p className="min-h-12 max-w-md"><strong>Simulation.</strong> <span role="status">{news}</span></p>
          </div>
        </div>
      </section>

      {/* The house lights come up: from the dark hero to the light page */}
      <div className="h-32 bg-linear-to-b from-stage to-paper" aria-hidden="true" />
      <Story seat={seat} />

      <section className="border-t border-line bg-card px-4 py-16 text-center md:py-24">
        <h2 className="text-4xl sm:text-5xl">Get your place in line</h2>
        <p className="mt-3 text-lg text-muted">Create an account, pick an event and join its queue.</p>
        <div className="mt-7 flex justify-center gap-3">
          <Link to="/register" className="btn btn-main">Sign up</Link>
          <Link to="/login" className="btn btn-plain">Log in</Link>
        </div>
      </section>

      <section id="contact" className="mx-auto max-w-3xl px-4 py-14">
        <h2 className="text-3xl">Contact</h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-3">
          <div><dt className="text-muted">Email</dt><dd className="font-semibold">hello@seatrush.example</dd></div>
          <div><dt className="text-muted">Phone</dt><dd className="font-semibold">+91 00000 00000</dd></div>
          <div><dt className="text-muted">Address</dt><dd className="font-semibold">1 Demo Street, Sample City 000000</dd></div>
        </dl>
        <p className="mt-5 text-sm text-muted">These are placeholder details for a student project.</p>
      </section>
    </>
  )
}
