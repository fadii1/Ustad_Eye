import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { studentsApi } from '../../api/students'
import { renderWithProviders } from '../../tests/renderWithProviders'
import { StudentFormModal } from './StudentFormModal'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/students', () => ({
  studentsApi: { create: vi.fn(), update: vi.fn(), overview: vi.fn(), list: vi.fn() },
}))

const classPage = {
  items: [
    { id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' },
    { id: 'c2', label: 'Grade 9', academic_year: '2026-2027' },
  ],
  total: 2,
  page: 1,
  page_size: 100,
}

const existing = {
  id: 's1',
  full_name: 'Ali Hassan',
  gender: 'male',
  date_of_birth: '2013-05-14',
  roll_number: '01',
  class_id: 'c1',
  class_label: 'Grade 8 / A',
  guardian_name: 'Hassan Raza',
  guardian_phone: '+92 300 1234567',
  guardian_email: 'hassan@example.com',
  enrollment_date: '2024-04-01',
  status: 'active',
}

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(classPage)
  studentsApi.create.mockReset().mockResolvedValue({ id: 's2' })
  studentsApi.update.mockReset().mockResolvedValue(existing)
})

const open = (props = {}) =>
  renderWithProviders(
    <StudentFormModal open onClose={() => {}} {...props} />,
  )

describe('StudentFormModal', () => {
  it('validates required fields before calling the API', async () => {
    open()
    const dialog = await screen.findByRole('dialog', { name: /add a student/i })
    await userEvent.click(within(dialog).getByRole('button', { name: /add student/i }))
    expect(await within(dialog).findByText(/^Enter the student/)).toBeInTheDocument()
    expect(within(dialog).getByText(/^Enter the parent/)).toBeInTheDocument()
    expect(within(dialog).getByText(/enter a phone number/i)).toBeInTheDocument()
    expect(studentsApi.create).not.toHaveBeenCalled()
  })

  it('shows class choices from the API', async () => {
    open()
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByRole('option', { name: /grade 8 \/ a/i })
    expect(within(dialog).getByRole('option', { name: /grade 9/i })).toBeInTheDocument()
  })

  it('rejects an invalid phone and email', async () => {
    open()
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'New Student')
    await userEvent.type(within(dialog).getByLabelText('Name', { exact: true }), 'Guardian Name')
    await userEvent.type(within(dialog).getByLabelText(/phone number/i), 'abc')
    await userEvent.type(within(dialog).getByLabelText(/email address/i), 'not-an-email')
    await userEvent.click(within(dialog).getByRole('button', { name: /add student/i }))
    expect(await within(dialog).findByText(/digits, spaces/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/valid email address/i)).toBeInTheDocument()
    expect(studentsApi.create).not.toHaveBeenCalled()
  })

  it('creates a student and sends null for empty optional fields', async () => {
    open({ initialClassId: 'c2' })
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/full name/i), '  New Student ')
    await userEvent.type(within(dialog).getByLabelText('Name', { exact: true }), 'Guardian Name')
    await userEvent.type(within(dialog).getByLabelText(/phone number/i), '0300 1234567')
    await within(dialog).findByRole('option', { name: /grade 9/i })
    await userEvent.type(within(dialog).getByLabelText(/roll number/i), '07')
    expect(within(dialog).getByLabelText(/^class/i)).toHaveValue('c2')

    await userEvent.click(within(dialog).getByRole('button', { name: /add student/i }))
    await waitFor(() => expect(studentsApi.create).toHaveBeenCalled())
    const payload = studentsApi.create.mock.calls[0][0]
    expect(payload).toMatchObject({
      full_name: 'New Student',
      guardian_name: 'Guardian Name',
      guardian_phone: '0300 1234567',
      roll_number: '07',
      class_id: 'c2',
      guardian_email: null,
      date_of_birth: null,
      gender: 'female',
    })
    expect(payload.enrollment_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('prefills an existing student and updates only the intended fields', async () => {
    open({ student: existing })
    const dialog = await screen.findByRole('dialog', { name: /edit ali hassan/i })
    expect(within(dialog).getByLabelText(/full name/i)).toHaveValue('Ali Hassan')
    await within(dialog).findByRole('option', { name: /grade 8 \/ a/i })
    expect(within(dialog).getByLabelText(/^class/i)).toHaveValue('c1')
    expect(within(dialog).getByLabelText(/date of birth/i)).toHaveValue('2013-05-14')
    const name = within(dialog).getByLabelText(/full name/i)
    await userEvent.clear(name)
    await userEvent.type(name, 'Ali Hassan Jr')
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() =>
      expect(studentsApi.update).toHaveBeenCalledWith('s1', expect.objectContaining({ full_name: 'Ali Hassan Jr' })),
    )
  })

  it('puts server validation errors next to the right fields', async () => {
    const { ApiError } = await import('../../lib/apiClient')
    studentsApi.create.mockRejectedValue(
      new ApiError('Invalid', {
        status: 422,
        code: 'validation_error',
        details: [{ field: 'guardian_phone', message: 'That phone number is not allowed.' }],
      }),
    )
    open()
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/full name/i), 'New Student')
    await userEvent.type(within(dialog).getByLabelText('Name', { exact: true }), 'Guardian Name')
    await userEvent.type(within(dialog).getByLabelText(/phone number/i), '0300 1234567')
    await userEvent.click(within(dialog).getByRole('button', { name: /add student/i }))
    expect(await within(dialog).findByText(/that phone number is not allowed/i)).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/phone number/i)).toHaveAttribute('aria-invalid', 'true')
  })

  it('does not offer editing when closed', () => {
    renderWithProviders(<StudentFormModal open={false} onClose={() => {}} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

