import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { WifiOff } from 'lucide-react'
import { useAuth } from '../context/authContext'
import { homePathFor } from '../config/navigation'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/Layout'
import { PageLoader } from '../components/ui/Spinner'
import ForbiddenPage from '../pages/ForbiddenPage'

function FullPage({ children }) {
  return <div className="flex min-h-screen items-center justify-center p-6">{children}</div>
}

/**
 * Everything behind sign-in. Handles every authentication state in one place:
 * loading, signed out, server unreachable, and "must choose a new password first".
 */
export function ProtectedRoute() {
  const { status, mustSetPassword, retry, error } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <FullPage>
        <PageLoader label="Checking your sign-in…" />
      </FullPage>
    )
  }
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (status === 'error') {
    return (
      <FullPage>
        <EmptyState
          icon={WifiOff}
          title="We could not load your account"
          action={<Button onClick={retry}>Try again</Button>}
        >
          {error?.message ?? 'Something went wrong while contacting the server.'}
        </EmptyState>
      </FullPage>
    )
  }
  if (mustSetPassword && location.pathname !== '/set-password') {
    return <Navigate to="/set-password" replace />
  }
  return <Outlet />
}

/** The sign-in and forgot-password pages. Signed-in people are sent on to their home page. */
export function PublicOnlyRoute() {
  const { status, profile, mustSetPassword } = useAuth()

  if (status === 'loading') {
    return (
      <FullPage>
        <PageLoader label="Loading…" />
      </FullPage>
    )
  }
  if (status === 'signedIn') {
    // Always go to this person's home page. Reusing the previous visitor's deep link
    // would land a different user on a page they may not be allowed to see.
    return <Navigate to={mustSetPassword ? '/set-password' : homePathFor(profile.role)} replace />
  }
  return <Outlet />
}

/** Only lets the listed roles through. Others see a clear "not allowed" page, not a blank screen. */
export function RoleRoute({ allow }) {
  const { profile } = useAuth()
  if (!profile || !allow.includes(profile.role)) return <ForbiddenPage />
  return <Outlet />
}

/** "/" sends everyone to their own home page. */
export function HomeRedirect() {
  const { profile } = useAuth()
  return <Navigate to={homePathFor(profile.role)} replace />
}
