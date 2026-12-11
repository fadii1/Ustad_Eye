import { describe, expect, it } from 'vitest'
import { classOverview, feeCollection, studentSupport } from './reports'

const risk = [
  { full_name: 'A', class_label: '7 / A', risk_level: 'high', risk_score: 0.8, features: { attendance_pct_15d: 60, academic_average_60d: 40, fee_overdue_count_6m: 2 } },
  { full_name: 'B', class_label: '7 / A', risk_level: 'low', risk_score: 0.1, features: { attendance_pct_15d: 90, academic_average_60d: null } },
  { full_name: 'C', class_label: '6 / A', risk_level: null, features: null },
]

describe('reports', () => {
  it('summarises classes from the last risk run', () => {
    const { rows } = classOverview(risk)
    expect(rows).toEqual([
      ['6 / A', 1, 'n/a', 'n/a', 0, 0, 0, 1],
      ['7 / A', 2, '75%', '40%', 1, 0, 1, 0],
    ])
  })

  it('lists students highest risk first', () => {
    expect(studentSupport(risk).rows.map((r) => [r[0], r[5]])).toEqual([['A', 'High'], ['B', 'Low'], ['C', 'Not analysed']])
  })

  it('totals fees per class', () => {
    const { rows } = feeCollection([
      { class_label: '7 / A', amount_due: 5000, amount_paid: 5000 },
      { class_label: '7 / A', amount_due: 5000, amount_paid: 0 },
    ])
    expect(rows[0]).toEqual(['7 / A', 2, '10,000', '5,000', '5,000', '50%'])
  })
})
