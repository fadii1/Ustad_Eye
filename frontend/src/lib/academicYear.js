/** Suggested current academic year, e.g. "2026-2027" from July onwards. */
export function currentAcademicYear(now = new Date()) {
  const year = now.getFullYear()
  const start = now.getMonth() >= 6 ? year : year - 1
  return `${start}-${start + 1}`
}

export const ACADEMIC_YEAR_PATTERN = /^20[0-9]{2}(-[0-9]{2,4})?$/
