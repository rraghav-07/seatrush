// Top navigation bar. The links depend on who is logged in.
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../hooks.js'

const LINKS = {
  guest: [['/login', 'Log in'], ['/register', 'Sign up']],
  customer: [['/bookings', 'My bookings']],
  organiser: [['/organiser', 'My events']],
  admin: [['/organiser', 'All events'], ['/admin/audit', 'Audit log'], ['/admin/users', 'Users']],
}

// NavLink tells us if its URL is the current page, so we can underline it.
const linkClass = ({ isActive }) =>
  `py-2 font-semibold decoration-2 underline-offset-8 hover:underline ${isActive ? 'underline' : ''}`

export default function Nav() {
  const { user, logout } = useAuth()
  const links = [...(user ? [['/home', 'Home']] : []), ['/events', 'Events'], ...LINKS[user?.role ?? 'guest']]

  // A fresh load of "/". Without it, a page that needs a login would send us to /login first.
  function leave() {
    logout()
    window.location.assign('/')
  }

  return (
    <header className="border-b border-line bg-card">
      <nav aria-label="Main" className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 px-4 py-2">
        <Link to={user ? '/home' : '/'} className="mr-auto py-2 font-display text-2xl font-bold">SeatRush</Link>
        {links.map(([to, label]) => <NavLink key={to} to={to} className={linkClass}>{label}</NavLink>)}
        {user && (
          <>
            <span className="py-2 text-muted" data-user>{user.name}</span>
            <button type="button" className="py-2 font-semibold underline-offset-8 hover:underline" onClick={leave}>Log out</button>
          </>
        )}
      </nav>
    </header>
  )
}
