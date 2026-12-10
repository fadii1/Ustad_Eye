import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { academicApi } from '../../api/records'
import { studentsApi } from '../../api/students'
import { ApiError } from '../../lib/apiClient'
import { todayLocal } from '../../lib/dates'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import AcademicPage from './AcademicPage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/students', () => ({ studentsApi: { list: vi.fn() } }))
vi.mock('../../api/records', () => ({
  academicApi: { list: vi.fn(), create: vi.fn(), createBulk: vi.fn(), update: vi.fn(), remove: vi.fn(), forStudent: vi.fn() },
}))

const classes = {
  items: [{ id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' }], total: 1, page: 1, page_size: 100,
}
const students = {
  items: [
    { id: 's1', full_name: 'Ali Hassan', class_label: 'Grade 8 / A', roll_number: '01' },
    { id: 's2', full_name: 'Bina Tariq', class_label: 'Grade 8 / A', roll_number: '02' },
  ],
  total: 2, page: 1, page_size: 100,
}
const record = {
  id: 'r1', student_id: 's1', student_name: 'Ali Hassan', class_label: 'Grade 8 / A', subject: 'Math',
  assessment_type: 'quiz', title: 'Week 1 Quiz', score: 8, max_score: 10, percentage: 80,
  assessed_on: todayLocal(), recorded_by: 't1',
}
const page = (items, extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra })

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(classes)
  studentsApi.list.mockReset().mockResolvedValue(students)
  academicApi.list.mockReset().mockResolvedValue(page([record]))
  academicApi.create.mockReset().mockResolvedValue(record)
  academicApi.createBulk.mockReset().mockResolvedValue({ saved: 2, skipped: 0 })
  academicApi.update.mockReset().mockResolvedValue(record)
  academicApi.remove.mockReset().mockResolvedValue(null)
})

const show = (auth) => renderWithProviders(<AcademicPage />, { route: '/admin/academic', auth })
const firstButton = (name) => screen.getAllByRole('button', { name })[0]

describe('AcademicPage', () => {
  it('lists scores with percentages', async () => {
    show()
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Week 1 Quiz').length).toBeGreaterThan(0)
    expect(screen.getAllByText('80%').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Math · Quiz/).length).toBeGreaterThan(0)
  })

  it('filters by class, type and search', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.selectOptions(screen.getByLabelText(/^class$/i), 'c1')
    await waitFor(() => expect(academicApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ class_id: 'c1' }), expect.anything()))
    await userEvent.selectOptions(screen.getByLabelText(/^type$/i), 'quiz')
    await waitFor(() => expect(academicApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ assessment_type: 'quiz' }), expect.anything()))
    await userEvent.type(screen.getByLabelText(/search/i), 'math')
    await waitFor(() => expect(academicApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'math', page: 1 }), expect.anything()))
  })

  it('shows an empty state', async () => {
    academicApi.list.mockResolvedValue(page([]))
    show()
    expect(await screen.findByText(/no quiz or test scores yet/i)).toBeInTheDocument()
  })

  it('adds a score and sends a clean payload', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /add score/i }))
    const dialog = screen.getByRole('dialog', { name: /add a quiz or test score/i })
    await userEvent.click(within(dialog).getByRole('button', { name: /add score/i }))
    expect((await within(dialog).findAllByText(/choose a student/i)).length).toBeGreaterThan(0)
    expect(within(dialog).getByText(/enter the subject/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/enter a title/i)).toBeInTheDocument()
    expect(academicApi.create).not.toHaveBeenCalled()

    await userEvent.selectOptions(within(dialog).getByLabelText(/^student$/i), 's1')
    await userEvent.type(within(dialog).getByLabelText(/subject/i), ' Math ')
    await userEvent.type(within(dialog).getByLabelText(/title/i), 'Week 2 Quiz')
    await userEvent.clear(within(dialog).getByLabelText(/^score$/i))
    await userEvent.type(within(dialog).getByLabelText(/^score$/i), '18')
    await userEvent.clear(within(dialog).getByLabelText(/out of/i))
    await userEvent.type(within(dialog).getByLabelText(/out of/i), '20')
    await userEvent.click(within(dialog).getByRole('button', { name: /add score/i }))

    await waitFor(() => expect(academicApi.create).toHaveBeenCalledWith(expect.objectContaining({
      student_id: 's1', subject: 'Math', title: 'Week 2 Quiz', score: 18, max_score: 20, assessment_type: 'quiz',
    })))
  })

  it('checks that a score is not above the maximum', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /add score/i }))
    const dialog = screen.getByRole('dialog')
    await userEvent.selectOptions(within(dialog).getByLabelText(/^student$/i), 's1')
    await userEvent.type(within(dialog).getByLabelText(/subject/i), 'Math')
    await userEvent.type(within(dialog).getByLabelText(/title/i), 'Quiz')
    await userEvent.type(within(dialog).getByLabelText(/^score$/i), '25')
    await userEvent.clear(within(dialog).getByLabelText(/out of/i))
    await userEvent.type(within(dialog).getByLabelText(/out of/i), '20')
    await userEvent.click(within(dialog).getByRole('button', { name: /add score/i }))
    expect(await within(dialog).findByText(/cannot be more than the maximum/i)).toBeInTheDocument()
    expect(academicApi.create).not.toHaveBeenCalled()
  })

  it('edits a score', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/edit week 1 quiz/i))
    const dialog = screen.getByRole('dialog', { name: /edit week 1 quiz/i })
    expect(within(dialog).getByText(/ali hassan/i)).toBeInTheDocument()
    const score = within(dialog).getByLabelText(/^score$/i)
    await userEvent.clear(score)
    await userEvent.type(score, '9')
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(academicApi.update).toHaveBeenCalledWith('r1', expect.objectContaining({ score: 9 })))
  })

  it('enters scores for a whole class at once', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /class entry/i }))
    const dialog = screen.getByRole('dialog', { name: /enter scores for a class/i })
    await userEvent.selectOptions(within(dialog).getByLabelText(/^class$/i), 'c1')
    await userEvent.type(within(dialog).getByLabelText(/subject/i), 'Science')
    await userEvent.type(within(dialog).getByLabelText(/title/i), 'Midterm')
    const aliScore = await within(dialog).findByLabelText(/score for ali hassan/i)
    await userEvent.type(aliScore, '40')
    await userEvent.type(within(dialog).getByLabelText(/score for bina tariq/i), '35')
    await userEvent.clear(within(dialog).getByLabelText(/out of/i))
    await userEvent.type(within(dialog).getByLabelText(/out of/i), '50')
    await userEvent.click(within(dialog).getByRole('button', { name: /save scores/i }))
    await waitFor(() => expect(academicApi.createBulk).toHaveBeenCalledWith([
      expect.objectContaining({ student_id: 's1', score: 40, subject: 'Science', title: 'Midterm', max_score: 50 }),
      expect.objectContaining({ student_id: 's2', score: 35 }),
    ]))
    expect(await within(dialog).findByText(/2 scores were added/i)).toBeInTheDocument()
  })

  it('requires at least one score in class entry', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /class entry/i }))
    const dialog = screen.getByRole('dialog')
    await userEvent.selectOptions(within(dialog).getByLabelText(/^class$/i), 'c1')
    await userEvent.type(within(dialog).getByLabelText(/subject/i), 'Science')
    await userEvent.type(within(dialog).getByLabelText(/title/i), 'Midterm')
    await within(dialog).findByLabelText(/score for ali hassan/i)
    await userEvent.click(within(dialog).getByRole('button', { name: /save scores/i }))
    expect(await within(dialog).findByText(/at least one student/i)).toBeInTheDocument()
    expect(academicApi.createBulk).not.toHaveBeenCalled()
  })

  it('hides delete from teachers and shows it to administrators', async () => {
    show({ profile: teacherProfile })
    await screen.findAllByText('Ali Hassan')
    expect(screen.queryByRole('button', { name: /delete week 1 quiz/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /edit week 1 quiz/i }).length).toBeGreaterThan(0)
  })

  it('deletes a score after confirmation for administrators', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/delete week 1 quiz/i))
    const dialog = screen.getByRole('dialog', { name: /delete week 1 quiz/i })
    expect(within(dialog).getByText(/cannot be undone/i)).toBeInTheDocument()
    expect(academicApi.remove).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /delete score/i }))
    await waitFor(() => expect(academicApi.remove).toHaveBeenCalledWith('r1'))
  })

  it('shows an error when loading fails', async () => {
    academicApi.list.mockRejectedValue(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    show()
    expect(await screen.findByText(/could not load the scores/i)).toBeInTheDocument()
  })
})
