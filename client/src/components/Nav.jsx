// Top navigation bar.
import { Link, NavLink } from 'react-router-dom'

// Every link shows for now. Step 3 filters them by the user's role.
const LINKS = [
  { to: '/events', label: 'Events' },
  { to: '/bookings', label: 'My bookings' },
  { to: '/organiser', label: 'My events' },
  { to: '/admin/audit', label: 'Audit log' },
  { to: '/admin/users', label: 'Users' },
  { to: '/login', label: 'Log in' },
  { to: '/register', label: 'Register' },
]

// NavLink tells us if its URL is the current page, so we can underline it.
const linkClass = ({ isActive }) =>
  `py-2 font-semibold decoration-2 underline-offset-8 hover:underline ${isActive ? 'underline' : ''}`

export default function Nav() {
  return (
    <header className="border-b border-line bg-card">
      <nav aria-label="Main" className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 px-4 py-2">
        <Link to="/" className="mr-auto py-2 font-display text-2xl font-bold">SeatRush</Link>
        {LINKS.map((link) => <NavLink key={link.to} to={link.to} className={linkClass}>{link.label}</NavLink>)}
      </nav>
    </header>
  )
}
