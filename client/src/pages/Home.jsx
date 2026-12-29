// The home page for logged-in users: what SeatRush does, and the way to the events.
import { Link } from 'react-router-dom'
import * as api from '../api.js'
import EventCard from '../components/EventCard.jsx'
import Icon from '../components/Icon.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import VenueFigure from '../components/VenueFigure.jsx'
import { useLoad } from '../hooks.js'

const STEPS = [
  ['Wait your turn', 'Join the queue for an event. You see your position drop, and the seat map opens by itself when you reach the front.'],
  ['Hold one seat', 'Pick a seat and hold it. It is locked to you for five minutes while you decide.'],
  ['Pay and go', 'Pay before the timer ends and the seat is yours. Your ticket appears straight away.'],
]

const STATUSES = [
  ['Available', 'Nobody has it. Pick it and it can be yours.', 'bg-available text-card', null],
  ['Held', 'Someone is paying for it. It comes back if they do not finish.', 'bg-held text-ink', 'clock'],
  ['Booked', 'Sold. It will not come back.', 'bg-booked text-card', 'cross'],
]

const QUESTIONS = [
  ['What if two people pick the same seat?', 'The first request to reach the server gets it. The other person is told the seat was taken and sees the updated map.'],
  ['What happens when the timer ends?', 'Your seat goes back on sale and you return to the seat map. You are not charged.'],
  ['Can I hold two seats?', 'Not for the same event. Release your seat, or pay for it, and then you can hold another.'],
  ['Do I lose my place if I refresh the queue?', 'No. Your place depends on when you first joined.'],
  ['Is the payment real?', 'No. SeatRush is a student project. The payment step is a pair of buttons, one that succeeds and one that fails.'],
]

export default function Home() {
  const { data: events, error, reload } = useLoad(api.getEvents)

  return (
    <>
      <title>SeatRush | One seat, one buyer</title>

      <section className="on-stage">
        <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 md:grid-cols-[5fr_6fr] md:py-16">
          <div>
            <h1 className="text-5xl lg:text-6xl">One seat, one buyer, even in a rush.</h1>
            <p className="mt-5 max-w-md text-lg">Hold a seat for five minutes and pay, knowing nobody else can take it.</p>
            <Link to="/events" className="btn btn-main mt-7">See events</Link>
          </div>
          <VenueFigure />
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pt-16">
        <h2 className="text-4xl">Next on sale</h2>
        <div className="mt-8">
          {error && <ErrorBox error={error} onRetry={reload} />}
          {!events && !error && <Loading label="Loading events" />}
          <ul className="grid gap-5 md:grid-cols-3">
            {events?.slice(0, 3).map((event) => <EventCard key={event.id} event={event} />)}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-16">
        <h2 className="text-4xl">From the queue to your ticket</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="grid grid-cols-[auto_1fr] gap-x-4">
              <span className="font-display text-6xl leading-none font-bold" aria-hidden="true">{i + 1}</span>
              <div>
                <h3 className="text-2xl">{title}</h3>
                <p className="mt-2 text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-card">
        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-16 md:grid-cols-2">
          <div>
            <h2 className="text-4xl">The seat map changes while you look at it</h2>
            <p className="mt-4 max-w-md text-lg text-muted">When anyone holds, books or releases a seat, every open map shows it. There is no need to refresh.</p>
          </div>
          <dl className="grid gap-5">
            {STATUSES.map(([name, text, colours, icon]) => (
              <div key={name} className="grid grid-cols-[auto_1fr] items-center gap-x-4">
                <span className={`row-span-2 grid size-12 place-items-center rounded font-display text-lg font-bold ${colours}`} aria-hidden="true">
                  {icon ? <Icon name={icon} /> : 'A5'}
                </span>
                <dt className="font-semibold">{name}</dt>
                <dd className="text-muted">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-8 px-4 py-16 md:grid-cols-[1fr_2fr]">
        <h2 className="text-4xl">Before you join the queue</h2>
        <div>
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="border-b border-line">
              <summary className="py-4 text-lg font-semibold">{question}</summary>
              <p className="max-w-xl pb-5 text-muted">{answer}</p>
            </details>
          ))}
          <Link to="/events" className="btn btn-main mt-8">See events</Link>
        </div>
      </section>
    </>
  )
}
