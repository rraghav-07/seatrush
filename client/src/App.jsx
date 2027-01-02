// The page frame (nav, content, footer) and the URL -> page table.
import { useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import * as api from './api.js'
import { RequireRole } from './auth.jsx'
import AuthLayout from './components/AuthLayout.jsx'
import Nav from './components/Nav.jsx'
import SlimBar from './components/SlimBar.jsx'
import WakingNotice from './components/WakingNotice.jsx'
import { useAuth } from './hooks.js'
import Landing from './landing/Landing.jsx'
import Home from './pages/Home.jsx'
import Analytics from './pages/Analytics.jsx'
import Audit from './pages/Audit.jsx'
import CreateEvent from './pages/CreateEvent.jsx'
import EventDetail from './pages/EventDetail.jsx'
import Events from './pages/Events.jsx'
import Login from './pages/Login.jsx'
import MyBookings from './pages/MyBookings.jsx'
import MyEvents from './pages/MyEvents.jsx'
import NotFound from './pages/NotFound.jsx'
import Pay from './pages/Pay.jsx'
import Queue from './pages/Queue.jsx'
import Register from './pages/Register.jsx'
import Seats from './pages/Seats.jsx'
import Ticket from './pages/Ticket.jsx'
import Users from './pages/Users.jsx'

// Who may open what (section 5 of the spec)
const CUSTOMER = ['customer']
const ORGANISER = ['organiser', 'admin']
const ADMIN = ['admin']
const EVERYONE = ['customer', 'organiser', 'admin'] // anyone logged in

// Login and sign-up have no top bar: their panel shows the name instead
const NO_BAR = ['/login', '/register']

// Calls GET /health once, to show that api.js reaches a server.
function ServerStatus() {
  const [text, setText] = useState('Checking server…')
  useEffect(() => {
    api.getHealth()
      .then((h) => setText(`Server: mongo ${h.mongo}, redis ${h.redis}`))
      .catch((err) => setText(`Server: ${err.message}`))
  }, [])
  return <p>{text}</p>
}

export default function App() {
  // A new page starts at the top, with keyboard focus on its content, like a
  // normal page load. The first page needs no help: the browser does it.
  const { pathname } = useLocation()
  const { user } = useAuth()
  const lastPath = useRef(pathname)
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    window.scrollTo(0, 0)
    document.getElementById('main').focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="btn btn-main absolute left-2 top-2 z-20 -translate-y-20 focus:translate-y-0">Skip to content</a>
      {pathname === '/' ? <SlimBar /> : !NO_BAR.includes(pathname) && <Nav />}
      <WakingNotice belowBar={pathname === '/'} />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Routes>
          <Route path="/" element={user ? <Navigate to="/home" replace /> : <Landing />} />
          <Route path="/home" element={<RequireRole roles={EVERYONE}><Home /></RequireRole>} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>
          <Route path="/events/:id/queue" element={<RequireRole roles={CUSTOMER}><Queue /></RequireRole>} />
          <Route path="/events/:id/seats" element={<RequireRole roles={CUSTOMER}><Seats /></RequireRole>} />
          <Route path="/events/:id/pay" element={<RequireRole roles={CUSTOMER}><Pay /></RequireRole>} />
          <Route path="/bookings" element={<RequireRole roles={CUSTOMER}><MyBookings /></RequireRole>} />
          <Route path="/bookings/:id" element={<RequireRole roles={CUSTOMER}><Ticket /></RequireRole>} />
          <Route path="/organiser" element={<RequireRole roles={ORGANISER}><MyEvents /></RequireRole>} />
          <Route path="/organiser/new" element={<RequireRole roles={ORGANISER}><CreateEvent /></RequireRole>} />
          <Route path="/organiser/events/:id" element={<RequireRole roles={ORGANISER}><Analytics /></RequireRole>} />
          <Route path="/admin/audit" element={<RequireRole roles={ADMIN}><Audit /></RequireRole>} />
          <Route path="/admin/users" element={<RequireRole roles={ADMIN}><Users /></RequireRole>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-sm text-muted">
        <p>SeatRush is a student project. No real tickets or payments.</p>
        {api.USE_MOCK && <p>Mock mode: all events, users and prices are demo data.</p>}
        <ServerStatus />
      </footer>
    </div>
  )
}
