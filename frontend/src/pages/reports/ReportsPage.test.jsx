import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReportsPage from './ReportsPage'
import { renderWithProviders } from '../../tests/renderWithProviders'

function renderReports() {
  return renderWithProviders(<ReportsPage />, { route: '/admin/reports' })
}

describe('ReportsPage', () => {
  it('shows labeled demo reports and an accessible data table', () => {
    renderReports()
    expect(screen.getByText(/every row is fictional sample data/i)).toBeInTheDocument()
    expect(screen.getByRole('table', { name: /attendance summary/i })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Weekly average' })).toBeInTheDocument()
  })

  it('switches among attendance, academic, support and fee reports', async () => {
    renderReports()
    const select = screen.getByRole('combobox', { name: /report type/i })
    await userEvent.selectOptions(select, 'academic')
    expect(screen.getByRole('heading', { name: 'Academic progress' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Mathematics' })).toBeInTheDocument()
    await userEvent.selectOptions(select, 'support')
    expect(screen.getByText('Amina Yusuf')).toBeInTheDocument()
    await userEvent.selectOptions(select, 'fees')
    expect(screen.getByRole('columnheader', { name: 'Outstanding (PKR)' })).toBeInTheDocument()
  })

  it('filters rows and exports only visible rows as a CSV download', async () => {
    const createObjectURL = vi.fn(() => 'blob:demo')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    renderReports()
    await userEvent.type(screen.getByRole('searchbox', { name: /filter visible rows/i }), 'Grade 8')
    const table = screen.getByRole('table')
    expect(within(table).getByText('Grade 8')).toBeInTheDocument()
    expect(within(table).queryByText('Grade 6')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /export csv/i }))
    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(document.querySelector('a[download="ustaads-eye-attendance-demo.csv"]')).toBeNull()
    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('provides a clear empty state when the row filter has no matches', async () => {
    renderReports()
    await userEvent.type(screen.getByRole('searchbox', { name: /filter visible rows/i }), 'no such grade')
    expect(screen.getByText(/no rows match/i)).toBeInTheDocument()
  })
})
