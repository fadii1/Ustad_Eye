import { describe, expect, it } from 'vitest'
import { buildCases, statusesByPrediction } from '../../lib/interventions'

const row = (over) => ({
  student_id: 's',
  full_name: 'Student',
  class_label: '6 / A',
  risk_level: 'medium',
  risk_score: 0.5,
  prediction_id: 'p',
  predicted_at: '2026-12-11T08:00:00Z',
  explanation: [{ code: 'att', message: 'Attendance is low.', severity: 'warning' }],
  ...over,
})

describe('buildCases', () => {
  it('keeps only high and medium risk, high first then by score', () => {
    const cases = buildCases(
      [
        row({ student_id: 'a', prediction_id: 'pa', risk_level: 'medium', risk_score: 0.6 }),
        row({ student_id: 'b', prediction_id: 'pb', risk_level: 'low' }),
        row({ student_id: 'c', prediction_id: 'pc', risk_level: 'high', risk_score: 0.7 }),
        row({ student_id: 'd', prediction_id: 'pd', risk_level: 'high', risk_score: 0.9 }),
      ],
      {},
    )
    expect(cases.map((c) => c.studentId)).toEqual(['d', 'c', 'a'])
    expect(cases.every((c) => c.status === 'Open')).toBe(true)
  })

  it('applies a saved status only to the same prediction', () => {
    const statuses = statusesByPrediction([{ prediction_id: 'p1', status: 'resolved', updated_at: '2026-12-11T09:00:00Z' }])
    expect(buildCases([row({ student_id: 'a', prediction_id: 'p1' })], statuses)[0].status).toBe('Resolved')
    // A newer prediction reopens the case.
    expect(buildCases([row({ student_id: 'a', prediction_id: 'p2' })], statuses)[0].status).toBe('Open')
  })
})
