import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { feesApi } from '../../api/records'
import { studentsApi } from '../../api/students'
import { ApiError } from '../../lib/apiClient'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import FeesPage from './FeesPage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/students', () => ({ studentsApi: { list: vi.fn() } }))
vi.mock('../../api/records', () => ({
  feesApi: {
    list: vi.fn(), get: vi.fn(), create: vi.fn(), createBulk: vi.fn(), update: vi.fn(), remove: vi.fn(), forStudent: vi.fn(),
  },
}))

const classes = {
  items: [{ id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' }], total: 1, page: 1, page_size: 100,
}
const students = {
  items: [{ id: 's1', full_name: 'Ali Hassan', class_label: 'Grade 8 / A' }], total: 1, page: 1, page_size: 100,
}
const fee = {
  id: 'f1', student_id: 's1', student_name: 'Ali Hassan', class_label: 'Grade 8 / A', fee_month: '2026-12-01',
  amount_due: 5000, amount_paid: 2000, balance: 3000, due_date: '2026-12-10', status: 'pending', paid_on: null, recorded_by: 't1',
}
const page = (items, extra = {}) => ({ items, total: items.length, page: 1, page_size: 20, ...extra })

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(classes)
  studentsApi.list.mockReset().mockResolvedValue(students)
  feesApi.list.mockReset().mockResolvedValue(page([fee]))
  feesApi.create.mockReset().mockResolvedValue(fee)
  feesApi.createBulk.mockReset().mockResolvedValue({ saved: 12, skipped: 1 })
  feesApi.update.mockReset().mockResolvedValue({ ...fee, status: 'paid', amount_paid: 5000, balance: 0 })
  feesApi.remove.mockReset().mockResolvedValue(null)
})

const show = (auth) => renderWithProviders(<FeesPage />, { route: '/admin/fees', auth })
const firstButton = (name) => screen.getAllByRole('button', { name })[0]

describe('FeesPage', () => {
  it('shows fees with amounts and status', async () => {
    show()
    expect((await screen.findAllByText('Ali Hassan')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Dec 2026/).length).toBeGreaterThan(0)
    // Due, paid and balance each sit in their own figure column now.
    expect(screen.getAllByText('5,000').length).toBeGreaterThan(0)
    expect(screen.getAllByText('2,000').length).toBeGreaterThan(0)
    expect(screen.getAllByText('3,000').length).toBeGreaterThan(0)
  })

  it('filters by class, status and month', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.selectOptions(screen.getByLabelText(/^class$/i), 'c1')
    await waitFor(() => expect(feesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ class_id: 'c1' }), expect.anything()))
    await userEvent.click(screen.getByRole('radio', { name: 'Overdue' }))
    await waitFor(() => expect(feesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'overdue' }), expect.anything()))
    const month = screen.getByLabelText(/^month$/i)
    await userEvent.type(month, '2026-12')
    await waitFor(() => expect(feesApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ fee_month: '2026-12-01' }), expect.anything()))
  })

  it('shows an empty state', async () => {
    feesApi.list.mockResolvedValue(page([]))
    show()
    expect(await screen.findByText(/no fee records yet/i)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /generate for a class/i }).length).toBeGreaterThan(0)
  })

  it('adds a fee and derives status on the server', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /^add fee$/i }))
    const dialog = screen.getByRole('dialog', { name: /add a fee record/i })
    await userEvent.click(within(dialog).getByRole('button', { name: /add fee/i }))
    expect((await within(dialog).findAllByText(/choose a student/i)).length).toBeGreaterThan(0)
    expect(within(dialog).getByText(/enter the amount due/i)).toBeInTheDocument()

    await userEvent.selectOptions(within(dialog).getByLabelText(/^student$/i), 's1')
    await userEvent.type(within(dialog).getByLabelText(/amount due/i), '6000')
    await userEvent.clear(within(dialog).getByLabelText(/amount paid/i))
    await userEvent.type(within(dialog).getByLabelText(/amount paid/i), '1000')
    const month = within(dialog).getByLabelText(/fee month/i)
    await userEvent.clear(month)
    await userEvent.type(month, '2026-11')
    const due = within(dialog).getByLabelText(/due date/i)
    await userEvent.clear(due)
    await userEvent.type(due, '2026-11-10')
    await userEvent.click(within(dialog).getByRole('button', { name: /add fee/i }))
    await waitFor(() => expect(feesApi.create).toHaveBeenCalledWith({
      student_id: 's1', fee_month: '2026-11-01', amount_due: 6000, amount_paid: 1000, due_date: '2026-11-10',
    }))
  })

  it('checks that paid is not more than due', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /^add fee$/i }))
    const dialog = screen.getByRole('dialog')
    await userEvent.selectOptions(within(dialog).getByLabelText(/^student$/i), 's1')
    await userEvent.type(within(dialog).getByLabelText(/amount due/i), '100')
    await userEvent.clear(within(dialog).getByLabelText(/amount paid/i))
    await userEvent.type(within(dialog).getByLabelText(/amount paid/i), '200')
    await userEvent.click(within(dialog).getByRole('button', { name: /add fee/i }))
    expect(await within(dialog).findByText(/paid cannot be more than the amount due/i)).toBeInTheDocument()
    expect(feesApi.create).not.toHaveBeenCalled()
  })

  it('generates a fee for a class and reports skips', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /generate for a class/i }))
    const dialog = screen.getByRole('dialog', { name: /generate a fee for a class/i })
    await userEvent.selectOptions(within(dialog).getByLabelText(/^class$/i), 'c1')
    await userEvent.type(within(dialog).getByLabelText(/amount due per student/i), '4500')
    await userEvent.click(within(dialog).getByRole('button', { name: /generate fees/i }))
    await waitFor(() => expect(feesApi.createBulk).toHaveBeenCalledWith(expect.objectContaining({
      class_id: 'c1', amount_due: 4500, fee_month: expect.stringMatching(/-01$/),
    })))
    expect(await within(dialog).findByText(/12 fees were created/i)).toBeInTheDocument()
    expect(within(dialog).getByText(/1 already had this month/i)).toBeInTheDocument()
  })

  it('updates a payment', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/edit fee for ali hassan/i))
    const dialog = screen.getByRole('dialog', { name: /fee for ali hassan/i })
    const paid = within(dialog).getByLabelText(/amount paid/i)
    await userEvent.clear(paid)
    await userEvent.type(paid, '3000')
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(feesApi.update).toHaveBeenCalledWith('f1', expect.objectContaining({ amount_paid: 3000 })))
  })

  it('can set a fee to paid with the status shortcut', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/edit fee for ali hassan/i))
    const dialog = screen.getByRole('dialog')
    await userEvent.selectOptions(within(dialog).getByLabelText(/^status$/i), 'paid')
    await userEvent.click(within(dialog).getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(feesApi.update).toHaveBeenCalledWith('f1', expect.objectContaining({ status: 'paid' })))
  })

  it('hides delete for teachers and asks before deleting for administrators', async () => {
    show({ profile: teacherProfile })
    await screen.findAllByText('Ali Hassan')
    expect(screen.queryByRole('button', { name: /delete fee for ali hassan/i })).not.toBeInTheDocument()
  })

  it('deletes after confirmation', async () => {
    show()
    await screen.findAllByText('Ali Hassan')
    await userEvent.click(firstButton(/delete fee for ali hassan/i))
    const dialog = screen.getByRole('dialog', { name: /delete fee for ali hassan/i })
    expect(feesApi.remove).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: /delete fee/i }))
    await waitFor(() => expect(feesApi.remove).toHaveBeenCalledWith('f1'))
  })

  it('shows an error when loading fails', async () => {
    feesApi.list.mockRejectedValue(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    show()
    expect(await screen.findByText(/could not load the fees/i)).toBeInTheDocument()
  })
})
