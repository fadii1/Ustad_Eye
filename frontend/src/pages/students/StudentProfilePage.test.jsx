import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { classesApi } from '../../api/classes'
import { studentsApi } from '../../api/students'
import { ApiError } from '../../lib/apiClient'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import StudentProfilePage from './StudentProfilePage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/students', () => ({
  studentsApi: { overview: vi.fn(), update: vi.fn(), remove: vi.fn(), changeStatus: vi.fn() },
}))
vi.mock('../../api/records', () => ({
  attendanceApi: { forStudent: vi.fn() },
  academicApi: { forStudent: vi.fn() },
  feesApi: { forStudent: vi.fn() },
}))

vi.mock('../../api/risk', () => ({
  riskApi: {
    model: vi.fn(), summary: vi.fn(), students: vi.fn(), student: vi.fn(),
    recalculateStudent: vi.fn(), recalculateVisible: vi.fn(),
  },
}))

import { attendanceApi, academicApi, feesApi } from '../../api/records'
import { riskApi } from '../../api/risk'

const student = {
  id: 's1',
  full_name: 'Ali Hassan',
  gender: 'male',
  roll_number: '01',
  class_id: 'c1',
  class_label: 'Grade 8 / A',
  academic_year: '2026-2027',
  guardian_name: 'Hassan Raza',
  guardian_phone: '+92 300 1234567',
  guardian_email: 'hassan@example.com',
  date_of_birth: '2013-05-14',
  enrollment_date: '2024-04-01',
  status: 'active',
  status_changed_on: null,
  teachers: [{ id: 't1', full_name: 'Sana Malik' }],
  modules: { attendance: false, academic: false, fees: false, risk: false },
}

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 })
  studentsApi.overview.mockReset().mockResolvedValue(student)
  studentsApi.remove.mockReset().mockResolvedValue(null)
  studentsApi.update.mockReset().mockResolvedValue(student)
  studentsApi.changeStatus.mockReset().mockResolvedValue(student)
  attendanceApi.forStudent.mockReset().mockResolvedValue({
    student_id: 's1', from_date: null, to_date: null,
    summary: { present: 8, absent: 1, late: 1, excused: 0, recorded: 10, total: 10, percentage: 90 },
    items: [{ id: 'a1', student_id: 's1', attendance_date: '2026-12-07', status: 'late', remarks: null, recorded_by: 't1' }],
  })
  academicApi.forStudent.mockReset().mockResolvedValue({
    student_id: 's1',
    summary: { record_count: 2, average_percentage: 85, latest_assessed_on: '2026-12-01' },
    items: [{ id: 'r1', student_id: 's1', subject: 'Math', assessment_type: 'quiz', title: 'Week 1 Quiz', score: 8, max_score: 10, percentage: 80, assessed_on: '2026-12-01', recorded_by: 't1' }],
  })
  feesApi.forStudent.mockReset().mockResolvedValue({
    student_id: 's1',
    summary: { paid: 1, pending: 1, overdue: 0, total_due: 9000, total_paid: 4000, balance: 5000 },
    items: [{ id: 'f1', student_id: 's1', fee_month: '2026-12-01', amount_due: 5000, amount_paid: 0, balance: 5000, due_date: '2026-12-10', status: 'pending', paid_on: null, recorded_by: 't1' }],
  })
  riskApi.student.mockReset().mockResolvedValue({
    student_id: 's1', full_name: 'Ali Hassan', class_id: 'c1', class_label: 'Grade 8 / A', academic_year: '2026-2027',
    student_status: 'active', latest: null, history: [],
    model: { id: 'm1', version: 'baseline-2026-12-09-v1', model_type: 'baseline_rules', trained_on: 'none', is_active: true, school_id: null, n_train: 0, n_positive: 0, metrics: null, config: {} },
  })
  riskApi.recalculateStudent.mockReset().mockResolvedValue({})
})

function show(auth) {
  return renderWithProviders(
    <Routes>
      <Route path="/students/:studentId" element={<StudentProfilePage />} />
      <Route path="/admin/students" element={<h1>Students list</h1>} />
    </Routes>,
    { route: '/students/s1', auth },
  )
}

describe('StudentProfilePage', () => {
  it('shows personal, guardian and class details', async () => {
    show()
    expect(await screen.findByRole('heading', { name: 'Ali Hassan' })).toBeInTheDocument()
    expect(screen.getByText('Hassan Raza')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '+92 300 1234567' })).toHaveAttribute('href', 'tel:+923001234567')
    expect(screen.getByRole('link', { name: 'hassan@example.com' })).toHaveAttribute('href', 'mailto:hassan@example.com')
    expect(screen.getByText('Sana Malik')).toBeInTheDocument()
    expect(screen.getByText('1 Apr 2024')).toBeInTheDocument()
    expect(screen.getByText(/age \d+/)).toBeInTheDocument()
  })

  it('shows record summaries and an honest empty risk state', async () => {
    show()
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    expect(await screen.findByText('90%')).toBeInTheDocument()
    expect(screen.getByText('85%')).toBeInTheDocument()
    expect(screen.getByText(/balance 5,000/i)).toBeInTheDocument()
    expect(screen.getByText('Week 1 Quiz')).toBeInTheDocument()
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0)
    expect(screen.getByText(/no analysis has been run for this student yet/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /run analysis/i })).toBeInTheDocument()
  })

  it('shows a baseline risk explanation when a prediction exists', async () => {
    riskApi.student.mockResolvedValue({
      student_id: 's1', full_name: 'Ali Hassan', class_id: 'c1', class_label: 'Grade 8 / A', academic_year: '2026-2027',
      student_status: 'active',
      latest: {
        id: 'p1', student_id: 's1', as_of_date: '2026-12-09', risk_level: 'high', risk_score: 0.82,
        data_sufficiency: 'limited', features: {}, model_id: 'm1', model_version: 'baseline-2026-12-09-v1',
        model_type: 'baseline_rules', trained_on: 'none', model_metrics: null, created_at: '2026-12-09T10:00:00Z',
        explanation: [{ indicator: 'attendance', code: 'absence_streak', message: 'Absent for 5 recorded school days in a row.', severity: 'high', value: 5 }],
      },
      history: [],
      model: { id: 'm1', version: 'baseline-2026-12-09-v1', model_type: 'baseline_rules', trained_on: 'none', is_active: true, school_id: null, n_train: 0, n_positive: 0, metrics: null, config: {} },
    })
    show()
    expect(await screen.findByText('High risk')).toBeInTheDocument()
    expect(screen.getByText('Limited data')).toBeInTheDocument()
    expect(screen.getByText(/absent for 5 recorded school days in a row/i)).toBeInTheDocument()
    expect(screen.getByText(/transparent rule-based result/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /recalculate/i })).toBeInTheDocument()
  })

  it('shows a status change date for non-active students', async () => {
    studentsApi.overview.mockResolvedValue({ ...student, status: 'dropped_out', status_changed_on: '2026-11-15' })
    show()
    expect(await screen.findByText(/dropped out on 15 Nov 2026/i)).toBeInTheDocument()
  })

  it('offers edit, status and delete to administrators', async () => {
    show()
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    expect(screen.getByRole('button', { name: /^edit$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^status$/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^delete$/i })).toBeInTheDocument()
  })

  it('is read-only for teachers', async () => {
    show({ profile: teacherProfile })
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    expect(screen.queryByRole('button', { name: /^edit$/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^delete$/i })).not.toBeInTheDocument()
  })

  it('opens the editor prefilled', async () => {
    show()
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    await userEvent.click(screen.getByRole('button', { name: /^edit$/i }))
    const dialog = screen.getByRole('dialog', { name: /edit ali hassan/i })
    expect(within(dialog).getByLabelText(/full name/i)).toHaveValue('Ali Hassan')
    expect(within(dialog).getByLabelText(/phone number/i)).toHaveValue('+92 300 1234567')
  })

  it('deletes after confirmation and returns to the list', async () => {
    show()
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    await userEvent.click(screen.getByRole('button', { name: /^delete$/i }))
    const dialog = screen.getByRole('dialog', { name: /delete ali hassan/i })
    expect(within(dialog).getByText(/change their status instead/i)).toBeInTheDocument()
    expect(studentsApi.remove).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /delete student/i }))
    await waitFor(() => expect(studentsApi.remove).toHaveBeenCalledWith('s1'))
    expect(await screen.findByRole('heading', { name: 'Students list' })).toBeInTheDocument()
  })

  it('shows an error if deletion fails', async () => {
    studentsApi.remove.mockRejectedValue(new ApiError('Cannot delete.', { status: 500 }))
    show()
    await screen.findByRole('heading', { name: 'Ali Hassan' })
    await userEvent.click(screen.getByRole('button', { name: /^delete$/i }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /delete student/i }))
    expect(await screen.findByText('Cannot delete.')).toBeInTheDocument()
  })

  it('shows a helpful message for an inaccessible student', async () => {
    studentsApi.overview.mockRejectedValue(new ApiError('Student not found.', { status: 404 }))
    show({ profile: teacherProfile })
    expect(await screen.findByText(/student not found/i)).toBeInTheDocument()
    expect(screen.getByText(/not in one of your classes/i)).toBeInTheDocument()
  })
})
