// Log in, then go back to the page that asked for it.
import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import * as api from '../api.js'
import AuthLayout from '../components/AuthLayout.jsx'
import Field from '../components/Field.jsx'
import { ErrorBox } from '../components/Status.jsx'
import { startPage, useAuth } from '../hooks.js'

const DEMO_LOGINS = ['customer1', 'customer2', 'organiser1', 'organiser2', 'admin1']

export default function Login() {
  const { user, login } = useAuth()
  const { state } = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  // Runs after a successful login, and for anyone already logged in.
  if (user) return <Navigate to={startPage(user, state)} replace />

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(email, password)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Log in" intro={state?.from && 'Log in to continue.'}>
      <form onSubmit={submit} className="grid gap-5">
        {error && <ErrorBox error={error} />}
        <Field id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="btn btn-main" disabled={busy}>{busy ? 'Logging in…' : 'Log in to SeatRush'}</button>
      </form>
      <p className="mt-6">New here? <Link to="/register" state={state} className="link">Create an account</Link></p>

      {api.USE_MOCK && (
        <section className="mt-10 border-t border-line pt-6">
          <h2 className="text-xl">Demo accounts</h2>
          <p className="mt-1 text-muted">Pick one to fill in the form. The password is demo1234.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO_LOGINS.map((name) => (
              <button key={name} type="button" className="btn btn-plain" onClick={() => { setEmail(`${name}@example.com`); setPassword('demo1234') }}>{name}</button>
            ))}
          </div>
        </section>
      )}
    </AuthLayout>
  )
}
