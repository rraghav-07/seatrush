// Shown for any URL that no route matches.
import { Link } from 'react-router-dom'
import Page from '../components/Page.jsx'

export default function NotFound() {
  return (
    <Page title="Page not found" intro="There is nothing at this address. It may have been typed wrong.">
      <Link to="/events" className="btn btn-main">See events</Link>
    </Page>
  )
}
