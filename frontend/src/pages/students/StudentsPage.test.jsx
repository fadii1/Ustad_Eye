import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { studentsApi } from '../../api/students'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import StudentsPage from './StudentsPage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/students', () => ({
  studentsApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    overview: vi.fn(),
    changeStatus: vi.fn(),
    remove: vi.fn(),
  },
}))

const ali = {
  id: 's1', full_name: 'Ali Hassan', gender: 'male', roll_number: '01', class_id: 'c1', class_label: 'Grade 8 / A',
  academic_year: '2026-2027', guardian_name: 'Hassan Raza', guardian_phone: '+92 300 1234567', guardian_email: null,
  date_of_birth: '2013-05-14', enrollment_date: '2024-04-01', status: 'active', status_changed_on: null,
}
const uma = {
  ...ali, id: 's2', full_name: 'Unassigned Uma', gender: 'female', roll_number: null, class_id: null,
  class_label: null, academic_year: null, guardian_name: 'Uma Guardian',
}
const page = (items, extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra })

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue({
    items: [{ id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' }], total: 1, page: 1, page_size: 100,
  })
  studentsApi.list.mockReset().mockResolvedValue(page([ali, uma]))
  studentsApi.changeStatus.mockReset().mockResolvedValue({ ...ali, status: 'dropped_out' })
  studentsApi.create.mockReset().mockResolvedValue(ali)
  studentsApi.update.mockReset().mockResolvedValue(ali)
})

const show = (auth) => renderWithProviders(<StudentsPage canManage />, { route: '/admin/students', auth })
const firstButton = (name) => screen.getAllByRole('button', { name })[0]

describe('StudentsPage for administrators', () => {
  it('lists students with classes, roll numbers and statuses', async () => {
    show()
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Unassigned Uma').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Grade 8 / A').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Not assigned').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0)
    expect(screen.getByText(/showing 1–2 of 2 students/i)).toBeInTheDocument()
  })

  it('shows a loading state then an empty state when there are no students', async () => {
    studentsApi.list.mockReturnValueOnce(new Promise(() => {}))
    const { unmount } = show()
    expect(screen.getByText(/loading students/i)).toBeInTheDocument()
    unmount()
    studentsApi.list.mockResolvedValue(page([]))
    show()
    expect(await screen.findByText(/no students yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add your first student/i })).toBeInTheDocument()
  })

  it('shows an error with a retry button', async () => {
    studentsApi.list.mockRejectedValueOnce(new Error('boom'))
    show()
    expect(await screen.findByText(/could not load the students/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
  })

  it('searches, filters by class and status, and resets to page 1', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    studentsApi.list.mockResolvedValue(page([ali]))
    await userEvent.type(screen.getByLabelText(/^search$/i), 'ali')
    await waitFor(() =>
      expect(studentsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ali', page: 1 }), expect.anything()),
    )
    await userEvent.selectOptions(screen.getByLabelText(/^class$/i), 'c1')
    await waitFor(() =>
      expect(studentsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ class_id: 'c1' }), expect.anything()),
    )
    await userEvent.selectOptions(screen.getByLabelText(/^status$/i), 'dropped_out')
    await waitFor(() =>
      expect(studentsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'dropped_out' }), expect.anything()),
    )
    await userEvent.selectOptions(screen.getByLabelText(/^class$/i), 'unassigned')
    await waitFor(() =>
      expect(studentsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ unassigned: true }), expect.anything()),
    )
  })

  it('opens the add-student form', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /add student/i }))
    expect(screen.getByRole('dialog', { name: /add a student/i })).toBeInTheDocument()
  })

  it('opens the editor for a student', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/edit ali hassan/i))
    expect(screen.getByRole('dialog', { name: /edit ali hassan/i })).toBeInTheDocument()
  })

  it('changes a student’s status and sends the date', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/change status for ali hassan/i))
    const dialog = screen.getByRole('dialog', { name: /status for ali hassan/i })
    await userEvent.click(within(dialog).getByLabelText(/dropped out/i))
    expect(within(dialog).getByText(/only choose this when you are sure/i)).toBeInTheDocument()
    const date = within(dialog).getByLabelText(/date of this change/i)
    await userEvent.clear(date)
    await userEvent.type(date, '2026-11-15')
    await userEvent.click(within(dialog).getByRole('button', { name: /save status/i }))
    await waitFor(() =>
      expect(studentsApi.changeStatus).toHaveBeenCalledWith('s1', { status: 'dropped_out', status_changed_on: '2026-11-15' }),
    )
  })

  it('marks a student active again without a date', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/change status for ali hassan/i))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByLabelText(/dropped out/i))
    await userEvent.click(within(dialog).getByLabelText(/^active/i))
    await userEvent.click(within(dialog).getByRole('button', { name: /save status/i }))
    await waitFor(() =>
      expect(studentsApi.changeStatus).toHaveBeenCalledWith('s1', { status: 'active', status_changed_on: null }),
    )
    expect(within(dialog).queryByLabelText(/date of this change/i)).not.toBeInTheDocument()
  })

  it('shows a failed status change inside the dialog', async () => {
    studentsApi.changeStatus.mockRejectedValue(new Error('nope'))
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/change status for ali hassan/i))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /save status/i }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/something went wrong/i)
  })
})

describe('StudentsPage for teachers', () => {
  it('is read-only and explains when there is nothing to show', async () => {
    renderWithProviders(<StudentsPage canManage={false} />, { route: '/teacher/students', auth: { profile: teacherProfile } })
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /add student/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /edit ali hassan/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /change status for ali hassan/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /view ali hassan/i }).length).toBeGreaterThan(0)
  })

  it('shows teacher-specific empty text', async () => {
    studentsApi.list.mockResolvedValue(page([]))
    renderWithProviders(<StudentsPage canManage={false} />, { route: '/teacher/students', auth: { profile: teacherProfile } })
    expect(await screen.findByText(/no students in your classes yet/i)).toBeInTheDocument()
  })

  it('does not offer the unassigned filter to teachers', async () => {
    renderWithProviders(<StudentsPage canManage={false} />, { route: '/teacher/students', auth: { profile: teacherProfile } })
    await screen.findAllByText('Ali Hassan')
    expect(screen.queryByRole('option', { name: /no class assigned/i })).not.toBeInTheDocument()
  })
})
