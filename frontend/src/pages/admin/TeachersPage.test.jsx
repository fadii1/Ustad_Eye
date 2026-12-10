import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TeachersPage from './TeachersPage'
import { teachersApi } from '../../api/teachers'
import { ApiError } from '../../lib/apiClient'
import { renderWithProviders } from '../../tests/renderWithProviders'

vi.mock('../../api/teachers', () => ({
  teachersApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), resetPassword: vi.fn() },
}))

const sana = { id: 't1', email: 'sana@school.test', full_name: 'Sana Malik', phone: '+92 300 1111111', is_active: true, must_change_password: false, created_at: '2026-01-01T00:00:00Z' }
const bilal = { id: 't2', email: 'bilal@school.test', full_name: 'Bilal Ahmed', phone: null, is_active: false, must_change_password: false, created_at: '2026-01-02T00:00:00Z' }
const newcomer = { id: 't3', email: 'new@school.test', full_name: 'Hina Raza', phone: null, is_active: true, must_change_password: true, created_at: '2026-01-03T00:00:00Z' }

const page = (items, extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra })

beforeEach(() => {
  teachersApi.list.mockReset().mockResolvedValue(page([sana, bilal, newcomer]))
  teachersApi.create.mockReset()
  teachersApi.update.mockReset()
  teachersApi.resetPassword.mockReset()
})

const show = () => renderWithProviders(<TeachersPage />, { route: '/admin/teachers' })
// The page renders both a table (wide screens) and cards (phones); CSS decides which is visible.
const firstButton = (name) => screen.getAllByRole('button', { name })[0]

describe('TeachersPage: viewing', () => {
  it('lists teachers with their status', async () => {
    show()
    expect(await screen.findAllByText('Sana Malik')).not.toHaveLength(0)
    expect(screen.getAllByText('Bilal Ahmed')).not.toHaveLength(0)
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Deactivated').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/has not signed in yet/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/showing 1–3 of 3 teachers/i)).toBeInTheDocument()
  })

  it('shows a loading state first', () => {
    teachersApi.list.mockReturnValue(new Promise(() => {}))
    show()
    expect(screen.getByText(/loading teachers/i)).toBeInTheDocument()
  })

  it('shows a helpful empty state when there are no teachers yet', async () => {
    teachersApi.list.mockResolvedValue(page([]))
    show()
    expect(await screen.findByText(/no teachers yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add your first teacher/i })).toBeInTheDocument()
  })

  it('shows an error with a retry button, then recovers', async () => {
    teachersApi.list.mockRejectedValueOnce(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    show()
    expect(await screen.findByText(/could not load the teachers/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot reach the server/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect((await screen.findAllByText('Sana Malik')).length).toBeGreaterThan(0)
  })

  it('searches after typing stops, and returns to page 1', async () => {
    show()
    await screen.findAllByText('Sana Malik')
    teachersApi.list.mockClear()
    teachersApi.list.mockResolvedValue(page([sana]))
    await userEvent.type(screen.getByLabelText(/^search$/i), 'sana')
    await waitFor(() =>
      expect(teachersApi.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'sana', page: 1, page_size: 20 }),
        expect.anything(),
      ),
    )
    // Debounced: typing four letters must not fire four requests.
    expect(teachersApi.list.mock.calls.length).toBeLessThan(4)
  })

  it('says so when a search finds nothing', async () => {
    show()
    await screen.findAllByText('Sana Malik')
    teachersApi.list.mockResolvedValue(page([]))
    await userEvent.type(screen.getByLabelText(/^search$/i), 'zzz')
    expect(await screen.findByText(/no teachers match your search/i)).toBeInTheDocument()
  })

  it('filters by status', async () => {
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.selectOptions(screen.getByLabelText(/^status$/i), 'inactive')
    await waitFor(() =>
      expect(teachersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ is_active: false }), expect.anything()),
    )
  })

  it('moves between pages', async () => {
    teachersApi.list.mockResolvedValue(page([sana], { total: 45 }))
    show()
    await screen.findAllByText('Sana Malik')
    expect(screen.getByText(/showing 1–20 of 45/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: /next/i }))
    await waitFor(() => expect(teachersApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.anything()))
  })
})

describe('TeachersPage: adding a teacher', () => {
  async function openForm() {
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(screen.getByRole('button', { name: /^add teacher$/i }))
    return screen.getByRole('dialog', { name: /add a teacher/i })
  }

  it('checks the form before contacting the server', async () => {
    const dialog = await openForm()
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))
    expect(await within(dialog).findByText(/enter the teacher’s full name/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/enter an email address/i)).toBeInTheDocument()
    expect(teachersApi.create).not.toHaveBeenCalled()
  })

  it('rejects an invalid phone number', async () => {
    const dialog = await openForm()
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Hina Raza')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'hina@school.test')
    await userEvent.type(within(dialog).getByLabelText(/phone number/i), 'call me')
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))
    expect(await within(dialog).findByText(/digits, spaces/i)).toBeInTheDocument()
    expect(teachersApi.create).not.toHaveBeenCalled()
  })

  it('creates the account and shows the one-time password', async () => {
    teachersApi.create.mockResolvedValue({ ...newcomer, temporary_password: 'Kx7m-Qp2d-Rt9h' })
    const dialog = await openForm()
    await userEvent.type(within(dialog).getByLabelText(/full name/i), '  Hina Raza ')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'new@school.test')
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))

    await waitFor(() =>
      expect(teachersApi.create).toHaveBeenCalledWith({
        full_name: 'Hina Raza',
        email: 'new@school.test',
        phone: null,
        onboarding: 'temporary_password',
      }),
    )
    const result = await screen.findByRole('dialog', { name: /account created/i })
    expect(within(result).getByLabelText(/temporary password/i)).toHaveTextContent('Kx7m-Qp2d-Rt9h')
    expect(within(result).getByText(/shown only once/i)).toBeInTheDocument()
    // Cannot be dismissed by accident: there is no close button, only Done.
    expect(within(result).queryByRole('button', { name: /^close$/i })).not.toBeInTheDocument()
    await userEvent.click(within(result).getByRole('button', { name: /done/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sends an invitation instead when chosen', async () => {
    teachersApi.create.mockResolvedValue({ ...newcomer, temporary_password: null })
    const dialog = await openForm()
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Hina Raza')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'new@school.test')
    await userEvent.click(within(dialog).getByLabelText(/email them an invitation link/i))
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))
    await waitFor(() => expect(teachersApi.create).toHaveBeenCalledWith(expect.objectContaining({ onboarding: 'invite' })))
    const result = await screen.findByRole('dialog', { name: /invitation sent/i })
    expect(within(result).getByText(/new@school.test/)).toBeInTheDocument()
  })

  it('shows a duplicate email next to the email field', async () => {
    teachersApi.create.mockRejectedValue(new ApiError('exists', { status: 409, code: 'conflict' }))
    const dialog = await openForm()
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Hina Raza')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'sana@school.test')
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))
    expect(await within(dialog).findByText(/already exists/i)).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/email address/i)).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows other server problems inside the dialog and keeps what was typed', async () => {
    teachersApi.create.mockRejectedValue(new ApiError('Too many emails were sent recently.', { status: 429, code: 'email_rate_limited' }))
    const dialog = await openForm()
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'Hina Raza')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'new@school.test')
    await userEvent.click(within(dialog).getByRole('button', { name: /create account/i }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/too many emails/i)
    expect(within(dialog).getByLabelText(/full name/i)).toHaveValue('Hina Raza')
  })
})

describe('TeachersPage: changing accounts', () => {
  it('edits a teacher’s details', async () => {
    teachersApi.update.mockResolvedValue({ ...sana, full_name: 'Sana M. Malik' })
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/edit sana malik/i))
    const dialog = screen.getByRole('dialog', { name: /edit sana malik/i })
    const name = within(dialog).getByLabelText(/full name/i)
    expect(name).toHaveValue('Sana Malik')
    await userEvent.clear(name)
    await userEvent.type(name, 'Sana M. Malik')
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(teachersApi.update).toHaveBeenCalledWith('t1', { full_name: 'Sana M. Malik', phone: '+92 300 1111111' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('asks before deactivating, and explains the consequence', async () => {
    teachersApi.update.mockResolvedValue({ ...sana, is_active: false })
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/deactivate sana malik/i))
    const dialog = screen.getByRole('dialog', { name: /deactivate sana malik\?/i })
    expect(within(dialog).getByText(/will not be able to sign in again/i)).toBeInTheDocument()
    expect(teachersApi.update).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /^deactivate$/i }))
    await waitFor(() => expect(teachersApi.update).toHaveBeenCalledWith('t1', { is_active: false }))
  })

  it('does nothing when deactivation is cancelled', async () => {
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/deactivate sana malik/i))
    await userEvent.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(teachersApi.update).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('reactivates a deactivated teacher', async () => {
    teachersApi.update.mockResolvedValue({ ...bilal, is_active: true })
    show()
    await screen.findAllByText('Bilal Ahmed')
    await userEvent.click(firstButton(/reactivate bilal ahmed/i))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^reactivate$/i }))
    await waitFor(() => expect(teachersApi.update).toHaveBeenCalledWith('t2', { is_active: true }))
  })

  it('reports a failed status change on the page', async () => {
    teachersApi.update.mockRejectedValue(new ApiError('The sign-in service is unreachable.', { status: 503 }))
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/deactivate sana malik/i))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^deactivate$/i }))
    expect(await screen.findByText(/sign-in service is unreachable/i)).toBeInTheDocument()
  })

  it('does not offer a password reset for deactivated accounts', async () => {
    show()
    await screen.findAllByText('Bilal Ahmed')
    expect(screen.queryByRole('button', { name: /reset password for bilal ahmed/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /reset password for sana malik/i }).length).toBeGreaterThan(0)
  })

  it('resets a password and shows the new temporary password once', async () => {
    teachersApi.resetPassword.mockResolvedValue({ mode: 'temporary_password', temporary_password: 'Ab3d-Ef5g-Hj7k' })
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/reset password for sana malik/i))
    const dialog = screen.getByRole('dialog', { name: /reset password for sana malik/i })
    await userEvent.click(within(dialog).getByRole('button', { name: /^reset password$/i }))
    await waitFor(() => expect(teachersApi.resetPassword).toHaveBeenCalledWith('t1', 'temporary_password'))
    const result = await screen.findByRole('dialog', { name: /new temporary password/i })
    expect(within(result).getByLabelText(/temporary password/i)).toHaveTextContent('Ab3d-Ef5g-Hj7k')
  })

  it('can send a reset email instead', async () => {
    teachersApi.resetPassword.mockResolvedValue({ mode: 'email', temporary_password: null })
    show()
    await screen.findAllByText('Sana Malik')
    await userEvent.click(firstButton(/reset password for sana malik/i))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText(/email them a reset link/i))
    await userEvent.click(within(dialog).getByRole('button', { name: /^reset password$/i }))
    await waitFor(() => expect(teachersApi.resetPassword).toHaveBeenCalledWith('t1', 'email'))
    expect(await screen.findByRole('dialog', { name: /reset email sent/i })).toHaveTextContent('sana@school.test')
  })
})
