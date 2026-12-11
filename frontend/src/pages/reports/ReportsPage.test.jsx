import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReportsPage from './ReportsPage'
import { renderWithProviders } from '../../tests/renderWithProviders'
import { riskApi } from '../../api/risk'
import { feesApi } from '../../api/records'

vi.mock('../../api/risk', () => ({ riskApi: { students: vi.fn() } }))
vi.mock('../../api/records', () => ({ feesApi: { list: vi.fn() } }))

const students = [
  { full_name: 'Ayesha Raza', class_label: '8 / B', risk_level: 'high', risk_score: 0.8, features: { attendance_pct_15d: 61, academic_average_60d: 48, fee_overdue_count_6m: 2 } },
  { full_name: 'Hina Shah', class_label: '7 / A', risk_level: 'low', risk_score: 0.1, features: { attendance_pct_15d: 93, academic_average_60d: 71, fee_overdue_count_6m: 0 } },
]

beforeEach(() => {
  riskApi.students.mockResolvedValue({ items: students, total: 2 })
  feesApi.list.mockResolvedValue({ items: [{ class_label: '8 / B', amount_due: 5000, amount_paid: 2000 }], total: 1 })
})

const renderReports = () => renderWithProviders(<ReportsPage />, { route: '/admin/reports' })

describe('ReportsPage', () => {
  it('builds the class overview from real risk data', async () => {
    renderReports()
    const table = await screen.findByRole('table', { name: 'Class overview' })
    expect(within(table).getByText('8 / B')).toBeInTheDocument()
    expect(within(table).getByText('61%')).toBeInTheDocument()
  })

  it('switches to student support and fee collection', async () => {
    renderReports()
    const select = await screen.findByRole('combobox', { name: 'Report' })
    await userEvent.selectOptions(select, 'support')
    expect(await screen.findByText('Ayesha Raza')).toBeInTheDocument()
    await userEvent.selectOptions(select, 'fees')
    expect(await screen.findByText('3,000')).toBeInTheDocument()
    expect(feesApi.list).toHaveBeenCalledWith(expect.objectContaining({ fee_month: expect.stringMatching(/^\d{4}-\d{2}-01$/) }))
  })

  it('filters rows and exports the visible rows as CSV', async () => {
    const createObjectURL = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderReports()
    const table = await screen.findByRole('table')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter rows' }), '8 / B')
    expect(within(table).queryByText('7 / A')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /export csv/i }))
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('says so when the filter matches nothing', async () => {
    renderReports()
    await screen.findByRole('table')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Filter rows' }), 'no such class')
    expect(screen.getByText('No rows match this filter.')).toBeInTheDocument()
  })
})
