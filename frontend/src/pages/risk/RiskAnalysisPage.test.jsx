import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { riskApi } from '../../api/risk'
import { ApiError } from '../../lib/apiClient'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import RiskAnalysisPage from './RiskAnalysisPage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/risk', () => ({
  riskApi: {
    model: vi.fn(), summary: vi.fn(), students: vi.fn(), student: vi.fn(),
    recalculateStudent: vi.fn(), recalculateVisible: vi.fn(),
  },
}))

const model = {
  id: 'm1', version: 'baseline-2026-12-09-v1', model_type: 'baseline_rules', trained_on: 'none',
  is_active: true, school_id: null, n_train: 0, n_positive: 0, metrics: null,
  config: { description: 'Deterministic baseline', weights: { attendance: 0.4, academic: 0.4, fees: 0.2 } },
}
const summary = { total: 3, low: 1, medium: 0, high: 1, limited: 1, unanalysed: 1 }
const students = {
  items: [
    {
      student_id: 's1', full_name: 'Ali Hassan', gender: 'male', roll_number: '01', student_status: 'active',
      class_id: 'c1', class_label: 'Grade 8 / A', academic_year: '2026-2027', prediction_id: 'p1',
      as_of_date: '2026-12-09', risk_level: 'high', risk_score: 0.82, data_sufficiency: 'limited',
      features: {}, explanation: [{ indicator: 'attendance', code: 'absence', message: 'Absent 5 days in a row.', severity: 'high' }],
      predicted_at: '2026-12-09T10:00:00Z', model_version: 'baseline-2026-12-09-v1', model_type: 'baseline_rules',
      trained_on: 'none', model_metrics: null,
    },
    {
      student_id: 's2', full_name: 'Bina Tariq', gender: 'female', roll_number: '02', student_status: 'active',
      class_id: 'c1', class_label: 'Grade 8 / A', academic_year: '2026-2027', prediction_id: 'p2',
      as_of_date: '2026-12-09', risk_level: 'low', risk_score: 0.05, data_sufficiency: 'ok',
      features: {}, explanation: [{ indicator: 'data', code: 'no_major_warning', message: 'No major warning signs.', severity: 'info' }],
      predicted_at: '2026-12-09T10:00:00Z', model_version: 'baseline-2026-12-09-v1', model_type: 'baseline_rules',
      trained_on: 'none', model_metrics: null,
    },
    {
      student_id: 's3', full_name: 'Unassigned Uma', gender: 'female', roll_number: null, student_status: 'active',
      class_id: null, class_label: null, academic_year: null, prediction_id: null,
      risk_level: null, risk_score: null, data_sufficiency: null, features: null, explanation: null,
      predicted_at: null, model_version: null, model_type: null, trained_on: null, model_metrics: null,
    },
  ],
  total: 3,
  page: 1,
  page_size: 20,
}
const classes = {
  items: [{ id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' }], total: 1, page: 1, page_size: 100,
}

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(classes)
  riskApi.model.mockReset().mockResolvedValue(model)
  riskApi.summary.mockReset().mockResolvedValue(summary)
  riskApi.students.mockReset().mockResolvedValue(students)
  riskApi.recalculateStudent.mockReset().mockResolvedValue({})
  riskApi.recalculateVisible.mockReset().mockResolvedValue({ processed: 3, low: 1, medium: 1, high: 1, limited: 1, model_version: model.version, model_type: 'baseline_rules' })
})

const show = (auth) => renderWithProviders(<RiskAnalysisPage />, { route: '/admin/risk', auth })

describe('RiskAnalysisPage', () => {
  it('clearly labels the baseline and does not claim accuracy', async () => {
    show()
    expect((await screen.findAllByText(/rule-based baseline/i)).length).toBeGreaterThan(0)
    expect(screen.getByText(/no accuracy is claimed/i)).toBeInTheDocument()
  })

  it('shows summary counts and students with their risk', async () => {
    show()
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('High risk').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Low risk').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Not analysed').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Limited data').length).toBeGreaterThan(0)
    expect(screen.getAllByText('82 / 100').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/absent 5 days in a row/i).length).toBeGreaterThan(0)
  })

  it('filters by risk level when a summary card is clicked', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /high risk/i }))
    await waitFor(() => expect(riskApi.students).toHaveBeenLastCalledWith(expect.objectContaining({ risk_level: 'high', page: 1 }), expect.anything()))
  })

  it('filters by class and search', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.selectOptions(screen.getByLabelText(/^class$/i), 'c1')
    await waitFor(() => expect(riskApi.students).toHaveBeenLastCalledWith(expect.objectContaining({ class_id: 'c1' }), expect.anything()))
    await userEvent.type(screen.getByLabelText(/search/i), 'ali')
    await waitFor(() => expect(riskApi.students).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ali' }), expect.anything()))
    await userEvent.selectOptions(screen.getByLabelText(/^risk$/i), 'unanalysed')
    await waitFor(() => expect(riskApi.students).toHaveBeenLastCalledWith(expect.objectContaining({ risk_level: 'unanalysed' }), expect.anything()))
  })

  it('recalculates one student', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getAllByRole('button', { name: /recalculate risk for ali hassan/i })[0])
    await waitFor(() => expect(riskApi.recalculateStudent).toHaveBeenCalledWith('s1'))
  })

  it('asks before recalculating everyone and reports the result', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /recalculate all/i }))
    const dialog = screen.getByRole('dialog', { name: /recalculate risk for all students/i })
    expect(within(dialog).getByText(/previous predictions are kept/i)).toBeInTheDocument()
    expect(riskApi.recalculateVisible).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /^recalculate$/i }))
    await waitFor(() => expect(riskApi.recalculateVisible).toHaveBeenCalled())
    expect(await screen.findByText(/3 students analysed/i)).toBeInTheDocument()
    expect(screen.getByText(/1 had limited records/i)).toBeInTheDocument()
  })

  it('shows an error if the risk list cannot load', async () => {
    riskApi.students.mockRejectedValue(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    show()
    expect(await screen.findByText(/could not load the risk list/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot reach the server/i)).toBeInTheDocument()
  })

  it('shows an empty state', async () => {
    riskApi.students.mockResolvedValue({ ...students, items: [], total: 0 })
    show()
    expect(await screen.findByText(/no students to analyse/i)).toBeInTheDocument()
  })

  it('works for teachers with the same scoped data', async () => {
    show({ profile: teacherProfile })
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/not analysed/i).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('button', { name: /recalculate risk for ali hassan/i }).length).toBeGreaterThan(0)
  })
})
