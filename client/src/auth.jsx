// Who is logged in, and which pages they may open.
import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import * as api from './api.js'
import Page from './components/Page.jsx'
import { AuthContext, useAuth } from './hooks.js'

const USER_KEY = 'seatrush-user'

export function AuthProvider({ children }) {
  // The user is kept next to the token, so a refresh keeps you logged in.
  const [user, setUser] = useState(() => JSON.parse(sessionStorage.getItem(USER_KEY)))

  function saveLogin(reply) {
    api.saveToken(reply.token)
    sessionStorage.setItem(USER_KEY, JSON.stringify(reply.user))
    setUser(reply.user)
    return reply.user
  }
  function logout() {
    api.clearToken()
    sessionStorage.removeItem(USER_KEY)
    setUser(null)
  }

  // A 401 from any request means the token is missing or expired: log out.
  // RequireRole below then shows the login page.
  useEffect(() => api.onUnauthenticated(logout), [])

  const value = {
    user,
    logout,
    login: (email, password) => api.login(email, password).then(saveLogin),
    register: (name, email, password) => api.register(name, email, password).then(saveLogin),
  }
  return <AuthContext value={value}>{children}</AuthContext>
}

// Wraps a page: <RequireRole roles={['admin']}><Users /></RequireRole>
// This is only for a clear screen. The server checks the role again on every request.
export function RequireRole({ roles, children }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  // Remember the page, so login can come back to it
  if (!user) return <Navigate to="/login" replace state={{ from: pathname, roles }} />
  if (!roles.includes(user.role)) {
    return (
      <Page title="You can't open this page" intro={`It is for ${roles.join(' and ')} accounts. You are logged in as ${user.name} (${user.role}).`}>
        <Link to="/events" className="btn btn-main">See events</Link>
      </Page>
    )
  }
  return children
}
