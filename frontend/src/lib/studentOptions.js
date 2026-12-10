export const GENDER_OPTIONS = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
]

export const STATUS_OPTIONS = [
  { value: 'active', label: 'Active', tone: 'success' },
  { value: 'dropped_out', label: 'Dropped out', tone: 'danger' },
  { value: 'transferred', label: 'Transferred', tone: 'neutral' },
  { value: 'graduated', label: 'Graduated', tone: 'info' },
]

export const STATUS_LABELS = Object.fromEntries(STATUS_OPTIONS.map((option) => [option.value, option.label]))

export function statusTone(status) {
  return STATUS_OPTIONS.find((option) => option.value === status)?.tone ?? 'neutral'
}

/** "2026-2027" -> "2026–2027", "2026-27" stays as is. */
export function formatYear(year) {
  return year ?? ''
}
