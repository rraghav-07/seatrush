// Shown for any URL that no route matches.
import { Link } from 'react-router-dom'

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-slate-600">There is nothing at this address.</p>
      <Link to="/" className="mt-4 inline-block underline">Back to events</Link>
    </>
  )
}
