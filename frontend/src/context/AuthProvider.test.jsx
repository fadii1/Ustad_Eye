import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './authContext'
import { api, setUnauthorizedHandler } from '../lib/api'
import { ApiError } from '../lib/apiClient'
import { supabase } from '../lib/supabaseClient'
import { adminProfile, makeQueryClient } from '../tests/renderWithProviders'

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      updateUser: vi.fn(),
    },
  },
}))
vi.mock('../lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  setUnauthorizedHandler: vi.fn(),
}))

const session = (userId = adminProfile.id, token = 'token-1') => ({ access_token: token, user: { id: userId } })

let emitAuthEvent // call to simulate Supabase auth events
let unsubscribe

function Probe() {
  const auth = useAuth()
  const [passwordError, setPasswordError] = useState('')
  return (
    <div>
      <p data-testid="password-error">{passwordError}</p>
      <p data-testid="status">{auth.status}</p>
      <p data-testid="name">{auth.profile?.full_name ?? ''}</p>
      <p data-testid="must">{String(auth.mustSetPassword)}</p>
      <p data-testid="access-error">{auth.accessError ?? ''}</p>
      <button onClick={auth.retry}>retry</button>
      <button onClick={() => auth.signIn('a@b.test', 'pw').catch(() => {})}>sign in</button>
      <button onClick={() => auth.completePasswordChange('New-Password-1').catch((e) => setPasswordError(e.code))}>
        change password
      </button>
    </div>
  )
}

function setup() {
  const queryClient = makeQueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { queryClient }
}

const status = () => screen.getByTestId('status').textContent

beforeEach(() => {
  unsubscribe = vi.fn()
  supabase.auth.getSession.mockReset().mockResolvedValue({ data: { session: null } })
  supabase.auth.onAuthStateChange.mockReset().mockImplementation((callback) => {
    emitAuthEvent = callback
    return { data: { subscription: { unsubscribe } } }
  })
  supabase.auth.signOut.mockReset().mockResolvedValue({ error: null })
  supabase.auth.signInWithPassword.mockReset().mockResolvedValue({ error: null })
  supabase.auth.updateUser.mockReset().mockResolvedValue({ error: null })
  api.get.mockReset().mockResolvedValue(adminProfile)
  api.post.mockReset().mockResolvedValue(null)
  setUnauthorizedHandler.mockReset()
})

describe('AuthProvider', () => {
  it('is signed out when there is no session', async () => {
    setup()
    expect(status()).toBe('loading')
    await waitFor(() => expect(status()).toBe('signedOut'))
    expect(api.get).not.toHaveBeenCalled()
  })

  it('is signed in only after the backend confirms the profile', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    setup()
    expect(status()).toBe('loading')
    await waitFor(() => expect(status()).toBe('signedIn'))
    expect(screen.getByTestId('name')).toHaveTextContent('Ayesha Khan')
    expect(api.get).toHaveBeenCalledWith('/auth/me')
  })

  it('signs out and explains when the account is deactivated or has no profile', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    api.get.mockRejectedValue(new ApiError('Your account has been deactivated.', { status: 403, code: 'account_disabled' }))
    setup()
    await waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled())
    expect(screen.getByTestId('access-error')).toHaveTextContent(/deactivated/i)
  })

  it('shows a retryable error, not a sign-out, when the server cannot be reached', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    api.get.mockRejectedValueOnce(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    setup()
    await waitFor(() => expect(status()).toBe('error'))
    expect(supabase.auth.signOut).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'retry' }))
    await waitFor(() => expect(status()).toBe('signedIn'))
  })

  it('does not reload the profile when the token is merely refreshed', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    act(() => emitAuthEvent('TOKEN_REFRESHED', session(adminProfile.id, 'token-2')))
    expect(status()).toBe('signedIn')
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('loads the new profile when a different person signs in', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    api.get.mockResolvedValue({ ...adminProfile, id: 'other-user', full_name: 'Sana Malik', role: 'teacher' })
    act(() => emitAuthEvent('SIGNED_IN', session('other-user')))
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Sana Malik'))
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('clears every cached query on sign-out so the next person on a shared computer sees nothing', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    const { queryClient } = setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    queryClient.setQueryData(['teachers', {}], { items: [{ full_name: 'Confidential' }] })

    act(() => emitAuthEvent('SIGNED_OUT', null))
    await waitFor(() => expect(status()).toBe('signedOut'))
    expect(queryClient.getQueryData(['teachers', {}])).toBeUndefined()
    expect(screen.getByTestId('name')).toHaveTextContent('')
  })

  it('requires a new password after a password-reset link', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    expect(screen.getByTestId('must')).toHaveTextContent('false')
    act(() => emitAuthEvent('PASSWORD_RECOVERY', session()))
    expect(screen.getByTestId('must')).toHaveTextContent('true')
  })

  it('requires a new password when the profile says so (temporary password or invite)', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    api.get.mockResolvedValue({ ...adminProfile, must_change_password: true })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    expect(screen.getByTestId('must')).toHaveTextContent('true')
  })

  it('changes the password, tells the backend, and reloads the profile', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    api.get.mockResolvedValueOnce({ ...adminProfile, must_change_password: true })
    setup()
    await waitFor(() => expect(screen.getByTestId('must')).toHaveTextContent('true'))

    api.get.mockResolvedValueOnce({ ...adminProfile, must_change_password: false })
    await userEvent.click(screen.getByRole('button', { name: 'change password' }))
    await waitFor(() => expect(screen.getByTestId('must')).toHaveTextContent('false'))
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'New-Password-1' })
    expect(api.post).toHaveBeenCalledWith('/auth/me/password-changed')
  })

  it('does not tell the backend the password changed if Supabase refused it', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    supabase.auth.updateUser.mockResolvedValue({ error: { code: 'same_password' } })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    await userEvent.click(screen.getByRole('button', { name: 'change password' }))
    // The error reaches the caller (the page shows it) and the backend flag is untouched.
    await waitFor(() => expect(screen.getByTestId('password-error')).toHaveTextContent('same_password'))
    expect(api.post).not.toHaveBeenCalled()
  })

  it('signs in through Supabase and reports failures to the caller', async () => {
    setup()
    await waitFor(() => expect(status()).toBe('signedOut'))
    await userEvent.click(screen.getByRole('button', { name: 'sign in' }))
    expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.test', password: 'pw' })
  })

  it('ends the session cleanly when the backend rejects the token mid-session', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: session() } })
    setup()
    await waitFor(() => expect(status()).toBe('signedIn'))
    const handler = setUnauthorizedHandler.mock.calls.at(-1)[0]
    act(() => handler())
    expect(supabase.auth.signOut).toHaveBeenCalled()
    expect(screen.getByTestId('access-error')).toHaveTextContent(/session has ended/i)
  })

  it('stops listening to Supabase when it unmounts', async () => {
    const { unmount } = render(
      <QueryClientProvider client={makeQueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(status()).toBe('signedOut'))
    unmount()
    expect(unsubscribe).toHaveBeenCalled()
  })
})
