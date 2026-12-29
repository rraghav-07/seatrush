// Create a customer account. Checks the form here first; the server checks it again.
import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import Field from '../components/Field.jsx'
import { ErrorBox } from '../components/Status.jsx'
import { startPage, useAuth } from '../hooks.js'

function check({ name, email, password }) {
  const errors = {}
  if (!name.trim()) errors.name = 'Enter your name.'
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Enter an email like name@example.com.'
  if (password.length < 8) errors.password = 'Use at least 8 characters.'
  return errors
}

export default function Register() {
  const { user, register } = useAuth()
  const { state } = useLocation()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={startPage(user, state)} replace />

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    const found = check(form)
    setErrors(found)
    setServerError(null)
    const firstBad = Object.keys(found)[0]
    if (firstBad) return document.getElementById(firstBad).focus()
    setBusy(true)
    try {
      await register(form.name.trim(), form.email, form.password)
    } catch (err) {
      setServerError(err)
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Create an account" intro="You need one to queue for seats and keep your tickets.">
      {/* noValidate: we show our own messages instead of the browser's */}
      <form onSubmit={submit} noValidate className="grid gap-5">
        {serverError && <ErrorBox error={serverError} />}
        <Field id="name" label="Name" autoComplete="name" value={form.name} onChange={change} error={errors.name} />
        <Field id="email" label="Email" type="email" autoComplete="email" value={form.email} onChange={change} error={errors.email} />
        <Field id="password" label="Password" hint="At least 8 characters." type="password" autoComplete="new-password" value={form.password} onChange={change} error={errors.password} />
        <button className="btn btn-main" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="mt-6">Already have one? <Link to="/login" state={state} className="link">Log in</Link></p>
    </AuthLayout>
  )
}
