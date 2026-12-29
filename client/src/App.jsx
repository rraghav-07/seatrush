// The page frame (nav, content, footer) and the URL -> page table.
import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import * as api from './api.js'
import Nav from './components/Nav.jsx'
import NotFound from './pages/NotFound.jsx'

// Stands in for pages that later steps will build.
function Placeholder({ title, step }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-slate-600">Coming in step {step}.</p>
    </>
  )
}

// Calls GET /health once, to show that api.js reaches a server.
function ServerStatus() {
  const [text, setText] = useState('Checking server…')
  useEffect(() => {
    api.getHealth()
      .then((h) => setText(`Server: mongo ${h.mongo}, redis ${h.redis}`))
      .catch((err) => setText(`Server error: ${err.message}`))
  }, [])
  return <p>{text}</p>
}

export default function App() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Nav />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Routes>
          <Route path="/" element={<Placeholder title="Events" step={2} />} />
          <Route path="/events/:id" element={<Placeholder title="Event details" step={2} />} />
          <Route path="/login" element={<Placeholder title="Log in" step={3} />} />
          <Route path="/register" element={<Placeholder title="Register" step={3} />} />
          <Route path="/events/:id/queue" element={<Placeholder title="Waiting room" step={4} />} />
          <Route path="/events/:id/seats" element={<Placeholder title="Seat map" step={5} />} />
          <Route path="/events/:id/pay" element={<Placeholder title="Payment" step={6} />} />
          <Route path="/bookings" element={<Placeholder title="My bookings" step={6} />} />
          <Route path="/bookings/:id" element={<Placeholder title="Ticket" step={6} />} />
          <Route path="/organiser" element={<Placeholder title="My events" step={7} />} />
          <Route path="/organiser/new" element={<Placeholder title="Create event" step={7} />} />
          <Route path="/organiser/events/:id" element={<Placeholder title="Analytics" step={7} />} />
          <Route path="/admin/audit" element={<Placeholder title="Audit log" step={8} />} />
          <Route path="/admin/users" element={<Placeholder title="Users" step={8} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="border-t border-slate-200 px-4 py-4 text-center text-sm text-slate-600">
        <ServerStatus />
        {api.USE_MOCK && <p>Mock mode: all events, users and prices are demo data.</p>}
      </footer>
    </div>
  )
}
