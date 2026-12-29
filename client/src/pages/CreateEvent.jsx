// Create an event and its seat layout. Each category takes the next rows, from
// A onwards, so rows can never overlap or be left out.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import * as api from '../api.js'
import Field from '../components/Field.jsx'
import Page from '../components/Page.jsx'
import { ErrorBox } from '../components/Status.jsx'

const MAX_ROWS = 26 // rows are named A to Z
const isWhole = (text, min, max) => Number.isInteger(Number(text)) && Number(text) >= min && Number(text) <= max

// [{ name, price, rowCount }] -> [{ name, price, rows: ['A', 'B'] }], as in the Event schema
function giveRows(categories) {
  let next = 0
  return categories.map(({ name, price, rowCount }) => {
    const rows = Array.from({ length: Number(rowCount) || 0 }, () => String.fromCharCode(65 + next++))
    return { name: name.trim(), price: Number(price), rows }
  })
}

function check(form, categories) {
  const errors = {}
  if (!form.title.trim()) errors.title = 'Enter a title.'
  if (!form.venue.trim()) errors.venue = 'Enter a venue.'
  if (!(new Date(form.startsAt) > new Date())) errors.startsAt = 'Pick a date and time in the future.'
  if (!isWhole(form.seatsPerRow, 1, 30)) errors.seatsPerRow = 'Enter a number from 1 to 30.'
  categories.forEach((c, i) => {
    if (!c.name.trim()) errors[`name${i}`] = 'Enter a name.'
    if (!isWhole(c.price, 1, 1000000)) errors[`price${i}`] = 'Enter a whole price in rupees.'
    if (!isWhole(c.rowCount, 1, MAX_ROWS)) errors[`rowCount${i}`] = `Enter 1 to ${MAX_ROWS} rows.`
  })
  if (categories.reduce((sum, c) => sum + Number(c.rowCount), 0) > MAX_ROWS) errors.rowCount0 ??= `All categories together can have ${MAX_ROWS} rows.`
  return errors
}

export default function CreateEvent() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ title: '', venue: '', startsAt: '', seatsPerRow: '10' })
  const [categories, setCategories] = useState([{ name: 'Standard', price: '', rowCount: '10' }])
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [busy, setBusy] = useState(false)

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value })
  const changeCategory = (i, key) => (e) =>
    setCategories(categories.map((c, n) => (n === i ? { ...c, [key]: e.target.value } : c)))

  const withRows = giveRows(categories)
  const rowTotal = withRows.reduce((sum, c) => sum + c.rows.length, 0)
  const seatTotal = rowTotal * (Number(form.seatsPerRow) || 0)

  async function submit(e) {
    e.preventDefault()
    const found = check(form, categories)
    setErrors(found)
    setServerError(null)
    const firstBad = Object.keys(found)[0]
    if (firstBad) return document.getElementById(firstBad).focus()
    setBusy(true)
    try {
      const event = await api.createEvent({
        title: form.title.trim(),
        venue: form.venue.trim(),
        startsAt: new Date(form.startsAt).toISOString(),
        layout: { rows: rowTotal, seatsPerRow: Number(form.seatsPerRow), categories: withRows },
      })
      navigate(`/organiser/events/${event.id}`)
    } catch (err) {
      setServerError(err)
      setBusy(false)
    }
  }

  return (
    <Page title="Create an event" intro="Its seats go on sale straight away.">
      <form onSubmit={submit} noValidate className="grid items-start gap-5 lg:grid-cols-2">
        {serverError && <div className="lg:col-span-2"><ErrorBox error={serverError} /></div>}
        <section className="card grid gap-6 p-6 sm:p-10">
          <h2 className="text-3xl">The event</h2>
          <Field id="title" label="Title" value={form.title} onChange={change} error={errors.title} />
          <Field id="venue" label="Venue" value={form.venue} onChange={change} error={errors.venue} />
          <div className="grid gap-6 sm:grid-cols-2">
            <Field id="startsAt" label="Starts at" type="datetime-local" value={form.startsAt} onChange={change} error={errors.startsAt} />
            <Field id="seatsPerRow" label="Seats per row" inputMode="numeric" value={form.seatsPerRow} onChange={change} error={errors.seatsPerRow} />
          </div>
        </section>

        <section className="card grid gap-6 p-6 sm:p-10">
          <h2 className="text-3xl">Seat categories</h2>
          <p className="-mt-4 text-muted">Rows are named in order, starting from A. The last row is nearest the screen.</p>
          {categories.map((c, i) => (
            <fieldset key={i} className="border-t border-line pt-4">
              <legend className="sr-only">Category {i + 1}</legend>
              <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-[2fr_1fr_1fr]">
                <div className="col-span-2 sm:col-span-1"><Field id={`name${i}`} label="Name" value={c.name} onChange={changeCategory(i, 'name')} error={errors[`name${i}`]} /></div>
                <Field id={`price${i}`} label="Price (₹)" inputMode="numeric" value={c.price} onChange={changeCategory(i, 'price')} error={errors[`price${i}`]} />
                <Field id={`rowCount${i}`} label="Rows" inputMode="numeric" value={c.rowCount} onChange={changeCategory(i, 'rowCount')} error={errors[`rowCount${i}`]} />
              </div>
              <div className="mt-2 flex items-center justify-between text-muted">
                <span>{withRows[i].rows.length > 0 && `Rows ${withRows[i].rows[0]} to ${withRows[i].rows.at(-1)}`}</span>
                {categories.length > 1 && (
                  <button type="button" className="link py-2" aria-label={`Remove category ${i + 1}`} onClick={() => setCategories(categories.filter((_, n) => n !== i))}>Remove</button>
                )}
              </div>
            </fieldset>
          ))}
          <button type="button" className="btn btn-plain justify-self-start" onClick={() => setCategories([...categories, { name: '', price: '', rowCount: '1' }])}>Add a category</button>
        </section>

        <div className="card flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-10 lg:col-span-2">
          <p role="status"><strong className="font-display text-3xl" data-total>{seatTotal}</strong> seats in {rowTotal} rows</p>
          <button className="btn btn-main" disabled={busy}>{busy ? 'Creating…' : 'Create event'}</button>
        </div>
      </form>
    </Page>
  )
}
