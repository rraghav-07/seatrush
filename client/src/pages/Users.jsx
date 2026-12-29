// Admin: every account. Read-only, because the spec defines no user actions.
import * as api from '../api.js'
import Page from '../components/Page.jsx'
import { ErrorBox, Loading } from '../components/Status.jsx'
import Table from '../components/Table.jsx'
import { when } from '../format.js'
import { useLoad } from '../hooks.js'

const COLUMNS = [
  { name: 'Name', show: (user) => <strong>{user.name}</strong> },
  { name: 'Email', show: (user) => user.email },
  { name: 'Role', show: (user) => user.role },
  { name: 'Joined', show: (user) => when(user.createdAt) },
]

export default function Users() {
  const { data: users, error, reload } = useLoad(api.getUsers)
  return (
    <Page title="Users">
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!users && !error && <Loading label="Loading users" />}
      {users && <Table caption="All users" columns={COLUMNS} rows={users} />}
    </Page>
  )
}
