import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { HomeRedirect, ProtectedRoute, PublicOnlyRoute, RoleRoute } from './guards'
import { adminProfile, renderWithProviders, teacherProfile } from '../tests/renderWithProviders'

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function AppUnderTest() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<h1>Login page</h1>} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/set-password" element={<h1>Set password page</h1>} />
        <Route index element={<HomeRedirect />} />
        <Route element={<RoleRoute allow={['admin']} />}>
          <Route path="/admin" element={<h1>Admin page</h1>} />
        </Route>
        <Route element={<RoleRoute allow={['teacher']} />}>
          <Route path="/teacher" element={<h1>Teacher page</h1>} />
        </Route>
      </Route>
      <Route path="*" element={<Where />} />
    </Routes>
  )
}

const show = (route, auth) => renderWithProviders(<AppUnderTest />, { route, auth })

describe('ProtectedRoute', () => {
  it('shows a loader while the session is being checked', () => {
    show('/admin', { status: 'loading', profile: null })
    expect(screen.getByText(/checking your sign-in/i)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /admin page/i })).not.toBeInTheDocument()
  })

  it('sends signed-out visitors to the login page', () => {
    show('/admin', { status: 'signedOut', profile: null })
    expect(screen.getByRole('heading', { name: /login page/i })).toBeInTheDocument()
  })

  it('offers a retry when the account could not be loaded', async () => {
    const { auth } = show('/admin', { status: 'error', profile: null, error: { message: 'Cannot reach the server.' } })
    expect(screen.getByText(/could not load your account/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot reach the server/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(auth.retry).toHaveBeenCalledTimes(1)
  })

  it('forces people with a temporary password to choose a new one first', () => {
    show('/admin', { mustSetPassword: true })
    expect(screen.getByRole('heading', { name: /set password page/i })).toBeInTheDocument()
  })

  it('still lets them reach the set-password page itself (no redirect loop)', () => {
    show('/set-password', { mustSetPassword: true })
    expect(screen.getByRole('heading', { name: /set password page/i })).toBeInTheDocument()
  })
})

describe('RoleRoute', () => {
  it('lets the right role in', () => {
    show('/admin', { profile: adminProfile })
    expect(screen.getByRole('heading', { name: /admin page/i })).toBeInTheDocument()
  })

  it('shows a clear message, not the page, to the wrong role', () => {
    show('/admin', { profile: teacherProfile })
    expect(screen.queryByRole('heading', { name: /admin page/i })).not.toBeInTheDocument()
    expect(screen.getByText(/do not have access to this page/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /go to your dashboard/i })).toHaveAttribute('href', '/teacher')
  })

  it('keeps administrators out of teacher pages too', () => {
    show('/teacher', { profile: adminProfile })
    expect(screen.getByText(/do not have access to this page/i)).toBeInTheDocument()
  })
})

describe('HomeRedirect', () => {
  it.each([
    [adminProfile, 'Admin page'],
    [teacherProfile, 'Teacher page'],
  ])('sends %# to their own home', (profile, heading) => {
    show('/', { profile })
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })
})

describe('PublicOnlyRoute', () => {
  it('shows the login page to signed-out visitors', () => {
    show('/login', { status: 'signedOut', profile: null })
    expect(screen.getByRole('heading', { name: /login page/i })).toBeInTheDocument()
  })

  it('moves signed-in people on to their home page', () => {
    show('/login', { profile: teacherProfile })
    expect(screen.getByRole('heading', { name: /teacher page/i })).toBeInTheDocument()
  })

  it('does not send a different user back to the previous visitor’s page', () => {
    renderWithProviders(<AppUnderTest />, {
      route: { pathname: '/login', state: { from: { pathname: '/admin' } } },
      auth: { profile: teacherProfile },
    })
    expect(screen.getByRole('heading', { name: /teacher page/i })).toBeInTheDocument()
  })

  it('moves people who must choose a password to that page', () => {
    show('/login', { mustSetPassword: true })
    expect(screen.getByRole('heading', { name: /set password page/i })).toBeInTheDocument()
  })
})
