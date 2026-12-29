// Top navigation bar. The links depend on who is logged in.
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../hooks.js'

const LINKS = {
  guest: [['/login', 'Log in'], ['/register', 'Sign up']],
  customer: [['/bookings', 'My bookings']],
  organiser: [['/organiser', 'My events']],
  admin: [['/organiser', 'All events'], ['/admin/audit', 'Audit log'], ['/admin/users', 'Users']],
}

// NavLink tells us if its URL is the current page, which gets a filled pill.
const linkClass = ({ isActive }) =>
  `rounded-full px-3 py-2 font-semibold transition-colors sm:px-4 ${isActive ? 'bg-ink text-paper' : 'hover:bg-line'}`

export default function Nav() {
  const { user, logout } = useAuth()
  const links = [...(user ? [['/home', 'Home']] : []), ['/events', 'Events'], ...LINKS[user?.role ?? 'guest']]

  // A fresh load of "/". Without it, a page that needs a login would send us to /login first.
  function leave() {
    logout()
    window.location.assign('/')
  }

  return (
    <header>
      <nav aria-label="Main" className="wrap flex flex-wrap items-center gap-x-1 gap-y-1 py-3">
        <Link to={user ? '/home' : '/'} className="mr-auto px-3 py-1 font-display text-3xl font-bold">SeatRush</Link>
        {/* On a phone the links get their own row, under the name and "Log out" */}
        <div className="flex flex-wrap gap-1 max-sm:order-last max-sm:w-full">
          {links.map(([to, label]) => <NavLink key={to} to={to} className={linkClass}>{label}</NavLink>)}
        </div>
        {user && (
          <>
            <span className="px-3 py-2 text-muted max-sm:hidden" data-user>{user.name}</span>
            <button type="button" className="rounded-full px-3 py-2 font-semibold transition-colors hover:bg-line sm:px-4" onClick={leave}>Log out</button>
          </>
        )}
      </nav>
    </header>
  )
}
