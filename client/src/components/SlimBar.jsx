// The slim top bar on the landing, login and sign-up pages. It stays in view while scrolling.
import { Link, NavLink, useLocation } from 'react-router-dom'

export default function SlimBar() {
  const { pathname } = useLocation()
  // On the login and sign-up pages the form has the one magenta button
  const signUp = pathname === '/' ? 'btn-main' : 'btn-plain'
  return (
    <header className="on-stage sticky top-0 z-10">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4 sm:gap-4">
        <Link to="/" className="mr-auto py-2 font-display text-2xl font-bold">SeatRush</Link>
        <NavLink to="/events" className="px-1 py-2 font-semibold underline-offset-8 hover:underline">Events</NavLink>
        <NavLink to="/login" className="btn btn-plain px-3! sm:px-5!">Log in</NavLink>
        <NavLink to="/register" className={`btn ${signUp} px-3! sm:px-5!`}>Sign up</NavLink>
      </nav>
    </header>
  )
}
