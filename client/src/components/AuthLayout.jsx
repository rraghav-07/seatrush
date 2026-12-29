// The page around Login and Register: the form on the left, and a rounded, softly
// lit panel with the seat figure on the right. On a phone the form comes first.
// It stays in place when you switch between the two, so only the form changes.
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import StagePanel from './StagePanel.jsx'
import VenueFigure from './VenueFigure.jsx'

const TEXT = {
  '/login': { tab: 'Log in', title: 'Welcome back', intro: 'Your tickets are where you left them.' },
  '/register': { tab: 'Sign up', title: 'Come on in', intro: 'Make an account to queue for seats and keep your tickets.' },
}

// The two links look like one switch. The white pill slides to the current page.
function Switch({ pathname, state }) {
  return (
    <nav aria-label="Log in or sign up" className="relative grid grid-cols-2 rounded-full bg-line p-1 text-center font-semibold">
      <span aria-hidden="true" className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-card transition-transform duration-250 ${pathname === '/register' ? 'translate-x-full' : ''}`} />
      {/* state remembers the page to return to after login */}
      {Object.entries(TEXT).map(([to, { tab }]) => <NavLink key={to} to={to} state={state} className="relative rounded-full py-2.5">{tab}</NavLink>)}
    </nav>
  )
}

export default function AuthLayout() {
  const { pathname, state } = useLocation()
  const { tab, title, intro } = TEXT[pathname]
  return (
    <div className="soft grid gap-4 p-3 md:min-h-svh md:grid-cols-2 md:p-4">
      <title>{`${tab} | SeatRush`}</title>
      <div className="mx-auto w-full max-w-md px-3 py-8 md:self-center">
        <Switch pathname={pathname} state={state} />
        {/* key: a new page means a new element, so the entrance plays again */}
        <div key={pathname} className="animate-settle">
          <h1 className="mt-10 text-5xl sm:text-6xl">{title}</h1>
          <p className="mt-3 text-lg text-muted">{state?.from ? `${tab} to continue.` : intro}</p>
          <div className="mt-8"><Outlet /></div>
        </div>
        <p className="mt-8 text-muted">Just looking? <Link to="/events" className="link">Browse events</Link></p>
      </div>

      <StagePanel aria-label="Try it: pick a seat" className="grid grid-cols-1 content-center justify-items-center gap-6 px-5 py-10">
        <div className="text-center">
          <Link to="/" aria-label="SeatRush, back to the start page" className="inline-block rounded-2xl px-3 font-display text-7xl leading-tight font-bold lg:text-8xl">SeatRush</Link>
          <p className="mt-1 text-lg">Tap a seat and watch it find its person.</p>
        </div>
        <div className="w-full max-w-72 md:max-w-lg"><VenueFigure /></div>
      </StagePanel>
    </div>
  )
}
