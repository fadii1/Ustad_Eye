import { describe, expect, it } from 'vitest'
import {
  canonicalHeader,
  describeImportError,
  mapWithLimit,
  missingColumns,
  normalizeDate,
  normalizeMonth,
  parseSpreadsheetFile,
} from './spreadsheet'

describe('normalizeDate', () => {
  it('reads ISO and day-first dates', () => {
    expect(normalizeDate('2026-12-09')).toBe('2026-12-09')
    expect(normalizeDate('2026/12/9')).toBe('2026-12-09')
    expect(normalizeDate('09/12/2026')).toBe('2026-12-09')
    expect(normalizeDate('9-12-2026')).toBe('2026-12-09')
  })
  it('returns empty for blank and null for nonsense or impossible dates', () => {
    expect(normalizeDate('  ')).toBe('')
    expect(normalizeDate('next week')).toBeNull()
    expect(normalizeDate('31/02/2026')).toBeNull()
    expect(normalizeDate('12/13/2026')).toBeNull()
  })
})

describe('normalizeMonth', () => {
  it('reads month forms as the first of the month', () => {
    expect(normalizeMonth('2026-12')).toBe('2026-12-01')
    expect(normalizeMonth('12/2026')).toBe('2026-12-01')
    expect(normalizeMonth('15/12/2026')).toBe('2026-12-01')
  })
  it('rejects bad months', () => {
    expect(normalizeMonth('2026-13')).toBeNull()
    expect(normalizeMonth('')).toBeNull()
  })
})

describe('columns', () => {
  it('reports missing required columns, with either-or groups', () => {
    expect(missingColumns(['student_name', 'score'], ['roll_number|student_name', 'score', 'subject'])).toEqual(['subject'])
    expect(missingColumns(['score'], ['roll_number|student_name'])).toEqual(['roll_number or student_name'])
  })
  it('maps common header spellings to template columns', () => {
    expect(canonicalHeader('roll_no', ['roll_number'])).toBe('roll_number')
    expect(canonicalHeader('roll_no', ['full_name'])).toBe('roll_no')
  })
  it('applies aliases while parsing', async () => {
    const file = new File(['Roll No,Student Name\n8A-01,Amina\n'], 'x.csv')
    const parsed = await parseSpreadsheetFile(file, ['roll_number', 'student_name'])
    expect(parsed.headers).toEqual(['roll_number', 'student_name'])
    expect(parsed.rows[0].roll_number).toBe('8A-01')
  })
})

describe('describeImportError', () => {
  it('adds field details and strips bulk paths', () => {
    const error = { message: 'Some fields are invalid.', details: [{ field: 'records.2.assessed_on', message: 'Input should be a valid date' }] }
    expect(describeImportError(error)).toBe('Some fields are invalid. assessed_on: Input should be a valid date')
  })
  it('falls back when there is no message', () => {
    expect(describeImportError(null, 'Failed.')).toBe('Failed.')
  })
})

describe('mapWithLimit', () => {
  it('keeps order, caps concurrency and reports progress', async () => {
    let inFlight = 0
    let peak = 0
    const seen = []
    const out = await mapWithLimit(
      [1, 2, 3, 4, 5, 6],
      2,
      async (n) => {
        inFlight += 1
        peak = Math.max(peak, inFlight)
        await new Promise((r) => setTimeout(r, 5))
        inFlight -= 1
        return n * 10
      },
      (done, total) => seen.push(`${done}/${total}`),
    )
    expect(out).toEqual([10, 20, 30, 40, 50, 60])
    expect(peak).toBe(2)
    expect(seen.at(-1)).toBe('6/6')
  })
})
