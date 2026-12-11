import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { classesApi } from '../../api/classes'
import { attendanceApi } from '../../api/records'
import { ApiError } from '../../lib/apiClient'
import { todayLocal } from '../../lib/dates'
import { renderWithProviders, teacherProfile } from '../../tests/renderWithProviders'
import AttendancePage from './AttendancePage'

vi.mock('../../api/classes', () => ({ classesApi: { list: vi.fn() } }))
vi.mock('../../api/records', () => ({
  attendanceApi: { roll: vi.fn(), save: vi.fn(), update: vi.fn(), remove: vi.fn(), forStudent: vi.fn() },
}))

const classes = {
  items: [
    { id: 'c1', label: 'Grade 8 / A', academic_year: '2026-2027' },
    { id: 'c2', label: 'Grade 9', academic_year: '2026-2027' },
  ],
  total: 2,
  page: 1,
  page_size: 100,
}

const roll = {
  class_id: 'c1',
  class_label: 'Grade 8 / A',
  attendance_date: todayLocal(),
  items: [
    { student_id: 's1', full_name: 'Ali Hassan', roll_number: '01', status: 'present', remarks: null, record_id: 'a1' },
    { student_id: 's2', full_name: 'Bina Tariq', roll_number: '02', status: null, remarks: null, record_id: null },
  ],
  summary: { present: 1, absent: 0, late: 0, excused: 0, recorded: 1, total: 2, percentage: 100 },
}

const savedRoll = {
  ...roll,
  items: [
    { ...roll.items[0], status: 'absent', remarks: 'Sick' },
    { ...roll.items[1], status: 'present', remarks: null, record_id: 'a2' },
  ],
  summary: { present: 1, absent: 1, late: 0, excused: 0, recorded: 2, total: 2, percentage: 50 },
}

beforeEach(() => {
  classesApi.list.mockReset().mockResolvedValue(classes)
  attendanceApi.roll.mockReset().mockResolvedValue(roll)
  attendanceApi.save.mockReset().mockResolvedValue(savedRoll)
})

const show = () => renderWithProviders(<AttendancePage />, { auth: { profile: teacherProfile } })

// The status control is a radio group; its checked radio holds the value.
const checkedStatus = (name) => within(screen.getByRole('group', { name })).getByRole('radio', { checked: true })

describe('AttendancePage', () => {
  it('loads a class roll and shows the summary', async () => {
    show()
    expect(await screen.findByText('Ali Hassan')).toBeInTheDocument()
    expect(screen.getByText('Bina Tariq')).toBeInTheDocument()
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText(/1 of 2 students marked/i)).toBeInTheDocument()
    expect(attendanceApi.roll).toHaveBeenCalledWith('c1', todayLocal())
  })

  it('warns when a day is unmarked and starts everyone as present', async () => {
    attendanceApi.roll.mockResolvedValue({ ...roll, items: roll.items.map((i) => ({ ...i, status: null, record_id: null })), summary: { ...roll.summary, present: 0, recorded: 0, percentage: null } })
    show()
    expect(await screen.findByText(/this day has not been marked yet/i)).toBeInTheDocument()
    expect(screen.getByText(/starts as Present/i)).toBeInTheDocument()
    expect(checkedStatus(/attendance for ali hassan/i).value).toBe('present')
  })

  it('saves changed attendance with remarks', async () => {
    attendanceApi.roll.mockResolvedValueOnce(roll).mockResolvedValue(savedRoll)
    show()
    await screen.findByText('Ali Hassan')
    await userEvent.click(within(screen.getByRole('group', { name: /attendance for ali hassan/i })).getByRole('radio', { name: 'Absent' }))
    await userEvent.type(screen.getByLabelText(/remarks for ali hassan/i), 'Sick')
    await userEvent.click(screen.getByRole('button', { name: /save attendance/i }))
    await waitFor(() => expect(attendanceApi.save).toHaveBeenCalledWith({
      class_id: 'c1',
      attendance_date: todayLocal(),
      entries: [
        { student_id: 's1', status: 'absent', remarks: 'Sick' },
        { student_id: 's2', status: 'present', remarks: null },
      ],
    }))
    expect(await screen.findByText('50%')).toBeInTheDocument()
    expect(screen.getByText(/2 of 2 students marked/i)).toBeInTheDocument()
  })

  it('can mark everyone present at once', async () => {
    attendanceApi.roll.mockResolvedValue({
      ...roll,
      items: roll.items.map((i) => ({ ...i, status: 'absent' })),
      summary: { ...roll.summary, present: 0, absent: 2, percentage: 0 },
    })
    show()
    await screen.findByText('Ali Hassan')
    await userEvent.click(screen.getByRole('button', { name: /mark all present/i }))
    expect(checkedStatus(/attendance for ali hassan/i).value).toBe('present')
    expect(checkedStatus(/attendance for bina tariq/i).value).toBe('present')
  })

  it('disables saving when every student is already marked and nothing changed', async () => {
    attendanceApi.roll.mockResolvedValue({
      ...roll,
      items: roll.items.map((item) => ({ ...item, status: 'present', record_id: item.record_id ?? 'a2' })),
      summary: { ...roll.summary, present: 2, recorded: 2, percentage: 100 },
    })
    show()
    await screen.findByText('Ali Hassan')
    expect(screen.getByRole('button', { name: /save attendance/i })).toBeDisabled()
  })

  it('shows an error if the roll cannot be loaded', async () => {
    attendanceApi.roll.mockRejectedValue(new ApiError('Cannot reach the server.', { code: 'network_error' }))
    show()
    expect(await screen.findByText(/could not load this roll/i)).toBeInTheDocument()
    expect(screen.getByText(/cannot reach the server/i)).toBeInTheDocument()
  })

  it('shows an error if saving fails and keeps the marks', async () => {
    attendanceApi.save.mockRejectedValue(new ApiError('The student is not in this class.', { status: 422 }))
    show()
    await screen.findByText('Ali Hassan')
    await userEvent.click(within(screen.getByRole('group', { name: /attendance for ali hassan/i })).getByRole('radio', { name: 'Absent' }))
    await userEvent.click(screen.getByRole('button', { name: /save attendance/i }))
    expect(await screen.findByText(/not in this class/i)).toBeInTheDocument()
    expect(checkedStatus(/attendance for ali hassan/i).value).toBe('absent')
  })

  it('handles classes with no students', async () => {
    attendanceApi.roll.mockResolvedValue({ ...roll, items: [], summary: { ...roll.summary, total: 0, recorded: 0, percentage: null } })
    show()
    expect(await screen.findByText(/no active students in this class/i)).toBeInTheDocument()
  })

  it('does not allow future dates in the date picker', async () => {
    show()
    await screen.findByText('Ali Hassan')
    expect(screen.getByLabelText(/^date$/i)).toHaveAttribute('max', todayLocal())
  })
})
