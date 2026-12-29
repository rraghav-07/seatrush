// Admin: everything that happened to seats, newest first.
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { Empty, ErrorBox, Loading } from '../components/Status.jsx'
import Table from '../components/Table.jsx'
import { when } from '../format.js'
import { useLoad } from '../hooks.js'

const ACTIONS = {
  HELD: 'Seat held',
  RELEASED: 'Seat released',
  EXPIRED: 'Hold expired',
  PAYMENT_FAILED: 'Payment failed',
  BOOKED: 'Seat booked',
}

const COLUMNS = [
  { name: 'Time', show: (entry) => when(entry.at) },
  { name: 'Action', show: (entry) => <strong>{ACTIONS[entry.action] ?? entry.action}</strong> },
  { name: 'Seat', show: (entry) => entry.seatNo },
  { name: 'Event', show: (entry) => entry.eventTitle },
  { name: 'User', show: (entry) => entry.userName },
]

export default function Audit() {
  const { data: entries, error, reload } = useLoad(api.getAuditLog)
  return (
    <Page title="Audit log" intro="Every hold, release, payment and booking, newest first.">
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!entries && !error && <Loading label="Loading the audit log" />}
      {entries?.length === 0 && <Empty title="Nothing has happened yet">Entries appear here once a customer holds a seat.</Empty>}
      {entries?.length > 0 && <Table caption="Audit log" columns={COLUMNS} rows={entries} />}
    </Page>
  )
}
