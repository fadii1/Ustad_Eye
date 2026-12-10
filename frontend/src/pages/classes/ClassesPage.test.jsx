import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { teachersApi } from '../../api/teachers'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import ClassesPage from './ClassesPage'

vi.mock('../../api/classes', () => ({
  classesApi: {
    list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(),
    students: vi.fn(), setTeachers: vi.fn(), forTeacher: vi.fn(), setForTeacher: vi.fn(),
  },
}))
vi.mock('../../api/teachers', () => ({
  teachersApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), resetPassword: vi.fn() },
}))

const grade8 = {
  id: 'c1', name: 'Grade 8', section: 'A', academic_year: '2026-2027', label: 'Grade 8 / A',
  student_count: 12, teachers: [{ id: 't1', full_name: 'Sana Malik' }],
}
const grade9 = { ...grade8, id: 'c2', name: 'Grade 9', section: null, label: 'Grade 9', student_count: 0, teachers: [] }
const page = (items, extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra })
const firstButton = (name) => screen.getAllByRole('button', { name })[0]

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(page([grade8, grade9]))
  classesApi.create.mockReset().mockResolvedValue(grade9)
  classesApi.update.mockReset().mockResolvedValue(grade8)
  classesApi.remove.mockReset().mockResolvedValue(null)
  classesApi.setTeachers.mockReset().mockResolvedValue({ ...grade8, teachers: [{ id: 't2', full_name: 'Bilal Ahmed' }] })
  teachersApi.list.mockReset().mockResolvedValue(page([
    { id: 't1', full_name: 'Sana Malik', email: 'sana@school.test', is_active: true },
    { id: 't2', full_name: 'Bilal Ahmed', email: 'bilal@school.test', is_active: true },
  ]))
})

const show = (auth, canManage = true) =>
  renderWithProviders(<ClassesPage canManage={canManage} />, { route: canManage ? '/admin/classes' : '/teacher/classes', auth })

describe('ClassesPage for administrators', () => {
  it('lists classes with teachers and student counts', async () => {
    show()
    expect((await screen.findAllByText('Grade 8 / A')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sana Malik').length).toBeGreaterThan(0)
    expect(screen.getAllByText('None assigned').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
  })

  it('shows an empty state and creates a class', async () => {
    classesApi.list.mockResolvedValue(page([]))
    show()
    expect(await screen.findByText(/no classes yet/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /add your first class/i }))
    const dialog = screen.getByRole('dialog', { name: /add a class/i })
    await userEvent.click(within(dialog).getByRole('button', { name: /create class/i }))
    expect(await within(dialog).findByText(/enter a class name/i)).toBeInTheDocument()
    expect(classesApi.create).not.toHaveBeenCalled()

    await userEvent.type(within(dialog).getByLabelText(/class name/i), 'Grade 7')
    await userEvent.clear(within(dialog).getByLabelText(/academic year/i))
    await userEvent.type(within(dialog).getByLabelText(/academic year/i), '2026-2027')
    await userEvent.type(within(dialog).getByLabelText(/section/i), 'B')
    await userEvent.click(within(dialog).getByRole('button', { name: /create class/i }))
    await waitFor(() =>
      expect(classesApi.create).toHaveBeenCalledWith({ name: 'Grade 7', section: 'B', academic_year: '2026-2027' }),
    )
  })

  it('rejects an invalid academic year', async () => {
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(screen.getByRole('button', { name: /^add class$/i }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText(/class name/i), 'Grade 7')
    await userEvent.clear(within(dialog).getByLabelText(/academic year/i))
    await userEvent.type(within(dialog).getByLabelText(/academic year/i), 'next year')
    await userEvent.click(within(dialog).getByRole('button', { name: /create class/i }))
    expect(await within(dialog).findByText(/use a year like/i)).toBeInTheDocument()
    expect(classesApi.create).not.toHaveBeenCalled()
  })

  it('edits a class and allows removing the section', async () => {
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(firstButton(/edit grade 8 \/ a/i))
    const dialog = screen.getByRole('dialog', { name: /edit grade 8 \/ a/i })
    expect(within(dialog).getByLabelText(/class name/i)).toHaveValue('Grade 8')
    await userEvent.clear(within(dialog).getByLabelText(/section/i))
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() =>
      expect(classesApi.update).toHaveBeenCalledWith('c1', { name: 'Grade 8', section: null, academic_year: '2026-2027' }),
    )
  })

  it('assigns teachers to a class', async () => {
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(firstButton(/assign teachers to grade 8 \/ a/i))
    const dialog = await screen.findByRole('dialog', { name: /teachers for grade 8 \/ a/i })
    const bilal = await within(dialog).findByLabelText(/bilal ahmed/i)
    expect(within(dialog).getByLabelText(/sana malik/i)).toBeChecked()
    await userEvent.click(bilal)
    await userEvent.click(within(dialog).getByRole('button', { name: /save teachers/i }))
    await waitFor(() => expect(classesApi.setTeachers).toHaveBeenCalledWith('c1', expect.arrayContaining(['t1', 't2'])))
  })

  it('can remove every teacher from a class', async () => {
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(firstButton(/assign teachers to grade 8 \/ a/i))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(await within(dialog).findByLabelText(/sana malik/i))
    await userEvent.click(within(dialog).getByRole('button', { name: /save teachers/i }))
    await waitFor(() => expect(classesApi.setTeachers).toHaveBeenCalledWith('c1', []))
  })

  it('confirms before deleting and explains that students stay', async () => {
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(firstButton(/delete grade 8 \/ a/i))
    const dialog = screen.getByRole('dialog', { name: /delete grade 8 \/ a\?/i })
    expect(within(dialog).getByText(/students stay in the system/i)).toBeInTheDocument()
    expect(classesApi.remove).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /delete class/i }))
    await waitFor(() => expect(classesApi.remove).toHaveBeenCalledWith('c1'))
  })

  it('shows a failed delete on the page', async () => {
    classesApi.remove.mockRejectedValue(new Error('no'))
    show()
    await screen.findAllByText('Grade 8 / A')
    await userEvent.click(firstButton(/delete grade 8 \/ a/i))
    await userEvent.click(screen.getByRole('button', { name: /delete class/i }))
    expect(await screen.findByText(/something went wrong/i)).toBeInTheDocument()
  })
})

describe('ClassesPage for teachers', () => {
  it('shows assigned classes without management actions', async () => {
    classesApi.list.mockResolvedValue(page([grade8]))
    show({ profile: teacherProfile }, false)
    expect((await screen.findAllByText('Grade 8 / A')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /add class/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /edit grade 8/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete grade 8/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /view grade 8/i }).length).toBeGreaterThan(0)
  })

  it('explains when no classes are assigned', async () => {
    classesApi.list.mockResolvedValue(page([]))
    show({ profile: teacherProfile }, false)
    expect(await screen.findByText(/no classes assigned to you yet/i)).toBeInTheDocument()
  })
})
