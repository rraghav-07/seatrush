// Top navigation bar.
import { NavLink } from 'react-router-dom'

// Every link shows for now. Step 3 filters them by the user's role.
const LINKS = [
  { to: '/', label: 'Events' },
  { to: '/bookings', label: 'My bookings' },
  { to: '/organiser', label: 'My events' },
  { to: '/admin/audit', label: 'Audit log' },
  { to: '/admin/users', label: 'Users' },
  { to: '/login', label: 'Log in' },
  { to: '/register', label: 'Register' },
]

// NavLink tells us if its URL is the current page, so we can underline it.
const linkClass = ({ isActive }) =>
  isActive ? 'font-semibold underline underline-offset-4' : 'text-slate-600 hover:text-slate-900'

export default function Nav() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-4">
        <span className="mr-auto text-lg font-bold">SeatRush</span>
        {LINKS.map((link) => (
          // "end" stops "/" from counting as active on every page
          <NavLink key={link.to} to={link.to} end className={linkClass}>
            {link.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
