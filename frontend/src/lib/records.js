import { todayLocal } from './dates'

export const ATTENDANCE_OPTIONS = [
  { value: 'present', label: 'Present', short: 'P' },
  { value: 'absent', label: 'Absent', short: 'A' },
  { value: 'late', label: 'Late', short: 'L' },
  { value: 'excused', label: 'Excused', short: 'E' },
]

export const ATTENDANCE_LABELS = Object.fromEntries(ATTENDANCE_OPTIONS.map((option) => [option.value, option.label]))

export const ASSESSMENT_OPTIONS = [
  { value: 'quiz', label: 'Quiz' },
  { value: 'test', label: 'Test' },
]

export const FEE_STATUS_OPTIONS = [
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'overdue', label: 'Overdue' },
]

export const FEE_STATUS_LABELS = Object.fromEntries(FEE_STATUS_OPTIONS.map((option) => [option.value, option.label]))

export function feeStatusTone(status) {
  return status === 'paid' ? 'success' : status === 'overdue' ? 'danger' : 'warning'
}

export function formatMoney(value) {
  const number = Number(value)
  if (Number.isNaN(number)) return String(value ?? '')
  return new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(number)
}

export function percentageLabel(value) {
  return value === null || value === undefined ? 'Not enough data' : `${value}%`
}

/** Default due date for a generated month: the 10th of that month. */
export function defaultDueDate(month) {
  if (!month) return todayLocal()
  return `${month}-10`
}

export function monthInputValue(date) {
  return date ? String(date).slice(0, 7) : ''
}
