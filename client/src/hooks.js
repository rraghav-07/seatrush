// Shared React hooks.
import { createContext, use, useCallback, useEffect, useState } from 'react'

// The logged-in user and the login functions. auth.jsx fills it in.
export const AuthContext = createContext(null)
export const useAuth = () => use(AuthContext)

// Where to go after login: back to the page that asked for it, if this role may
// open it, or else the role's own first page.
const START = { customer: '/events', organiser: '/organiser', admin: '/admin/audit' }
export const startPage = (user, state) => (state?.roles?.includes(user.role) ? state.from : START[user.role])

// Loads data for a page: const { data, error, reload } = useLoad(api.getEvents)
// With an argument, such as an event id: useLoad(api.getEvent, id)
// While loading, data and error are both null.
export function useLoad(load, arg) {
  const [state, setState] = useState({ arg, data: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true // false once the page changes, so a late reply is ignored
    load(arg)
      .then((data) => current && setState({ arg, data, error: null }))
      .catch((error) => current && setState({ arg, data: null, error }))
    return () => { current = false }
  }, [load, arg, attempt])

  // Keeps the old data on screen until the new data arrives
  const reload = useCallback(() => {
    setState((old) => ({ ...old, error: null }))
    setAttempt((n) => n + 1)
  }, [])

  // Data for another event is never shown, even for a moment
  if (state.arg !== arg) return { data: null, error: null, reload }
  return { data: state.data, error: state.error, reload }
}
