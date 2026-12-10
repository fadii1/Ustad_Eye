import { describe, expect, it } from 'vitest'
import { calculateAge, formatDate, todayLocal } from './dates'

describe('formatDate', () => {
  it('formats ISO dates for people', () => {
    expect(formatDate('2013-05-14')).toBe('14 May 2013')
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026')
  })
  it('handles empty and invalid values', () => {
    expect(formatDate(null)).toBe('Not given')
    expect(formatDate('')).toBe('Not given')
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })
})

describe('calculateAge', () => {
  const today = new Date()
  const yearsAgo = (n) => `${today.getFullYear() - n}-01-01`

  it('returns whole years', () => {
    expect(calculateAge(yearsAgo(10))).toBe(10)
    expect(calculateAge(null)).toBeNull()
    expect(calculateAge('nope')).toBeNull()
  })

  it('subtracts a year when the birthday is still ahead', () => {
    const nextMonth = new Date(today.getFullYear() - 10, today.getMonth() + 1, 15)
    if (nextMonth.getMonth() !== (today.getMonth() + 1) % 12) return // year rollover, skip
    const iso = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-${nextMonth.getDate()}`
    expect(calculateAge(iso)).toBe(9)
  })
})

describe('todayLocal', () => {
  it('is a valid yyyy-mm-dd date', () => {
    const value = todayLocal()
    expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(new Date(value).getTime())).toBe(false)
  })
})
