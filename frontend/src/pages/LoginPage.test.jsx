import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LoginPage from './LoginPage'
import { renderWithProviders } from '../tests/renderWithProviders'

const show = (auth) => renderWithProviders(<LoginPage />, { route: '/login', auth: { status: 'signedOut', profile: null, ...auth } })

describe('LoginPage', () => {
  it('asks for missing details without contacting the server', async () => {
    const { auth } = show()
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    expect(await screen.findByText(/enter your email address/i)).toBeInTheDocument()
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument()
    expect(auth.signIn).not.toHaveBeenCalled()
  })

  it('rejects an email that is not an email', async () => {
    const { auth } = show()
    await userEvent.type(screen.getByLabelText(/email address/i), 'not-an-email')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'secret')
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    expect(await screen.findByText(/valid email address/i)).toBeInTheDocument()
    expect(auth.signIn).not.toHaveBeenCalled()
  })

  it('signs in with the trimmed email', async () => {
    const { auth } = show()
    await userEvent.type(screen.getByLabelText(/email address/i), '  sana@school.test ')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'My-Password-1')
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    await waitFor(() => expect(auth.signIn).toHaveBeenCalledWith('sana@school.test', 'My-Password-1'))
  })

  it('explains a wrong password in plain language and keeps the typed email', async () => {
    const { auth } = show()
    auth.signIn.mockRejectedValueOnce({ code: 'invalid_credentials' })
    await userEvent.type(screen.getByLabelText(/email address/i), 'sana@school.test')
    await userEvent.type(screen.getByLabelText(/^password$/i), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: /^sign in$/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/email or password is not correct/i)
    expect(screen.getByLabelText(/email address/i)).toHaveValue('sana@school.test')
  })

  it('shows why a signed-in person was turned away (for example a deactivated account)', () => {
    show({ accessError: 'Your account has been deactivated. Please contact your administrator.' })
    expect(screen.getByRole('alert')).toHaveTextContent(/deactivated/i)
  })

  it('shows problems with invite or reset links', () => {
    show({ linkError: 'This link has expired or was already used.' })
    expect(screen.getByRole('alert')).toHaveTextContent(/expired/i)
  })

  it('can reveal and hide the password', async () => {
    show()
    const field = screen.getByLabelText(/^password$/i)
    expect(field).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(field).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: /hide password/i }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('links to password recovery', () => {
    show()
    expect(screen.getByRole('link', { name: /forgot your password/i })).toHaveAttribute('href', '/forgot-password')
  })
})
