const pct = (v) => (v == null ? 'n/a' : `${Math.round(v)}%`)
const mean = (values) => {
  const real = values.filter((v) => v != null)
  return real.length ? real.reduce((a, b) => a + b, 0) / real.length : null
}
const LEVEL = { high: 'High', medium: 'Medium', low: 'Low' }
const money = (n) => Math.round(n).toLocaleString('en-PK')

/** Per class: size, average attendance and score from the last risk run, and risk counts. */
export function classOverview(riskRows) {
  const byClass = new Map()
  for (const row of riskRows) {
    const label = row.class_label ?? 'No class'
    if (!byClass.has(label)) byClass.set(label, [])
    byClass.get(label).push(row)
  }
  const rows = [...byClass.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([label, list]) => {
      const count = (level) => list.filter((r) => r.risk_level === level).length
      return [
        label,
        list.length,
        pct(mean(list.map((r) => r.features?.attendance_pct_30d))),
        pct(mean(list.map((r) => r.features?.academic_average_60d))),
        count('high'),
        count('medium'),
        count('low'),
        list.filter((r) => !r.risk_level).length,
      ]
    })
  return {
    headers: ['Class', 'Students', 'Attendance, 30 days', 'Average score, 60 days', 'High', 'Medium', 'Low', 'Not analysed'],
    rows,
  }
}

/** One row per student, highest risk first. */
export function studentSupport(riskRows) {
  const order = { high: 0, medium: 1, low: 2 }
  const rows = [...riskRows]
    .sort((a, b) => (order[a.risk_level] ?? 3) - (order[b.risk_level] ?? 3) || (b.risk_score ?? 0) - (a.risk_score ?? 0))
    .map((r) => [
      r.full_name,
      r.class_label ?? 'No class',
      pct(r.features?.attendance_pct_30d),
      pct(r.features?.academic_average_60d),
      r.features?.fee_overdue_count_6m ?? 'n/a',
      LEVEL[r.risk_level] ?? 'Not analysed',
    ])
  return {
    headers: ['Student', 'Class', 'Attendance, 30 days', 'Average score, 60 days', 'Overdue fee months, 6 months', 'Risk'],
    rows,
  }
}

/** Per class fee totals for one month, in PKR. */
export function feeCollection(feeRows) {
  const byClass = new Map()
  for (const fee of feeRows) {
    const label = fee.class_label ?? 'No class'
    const t = byClass.get(label) ?? { records: 0, due: 0, paid: 0 }
    t.records += 1
    t.due += Number(fee.amount_due) || 0
    t.paid += Number(fee.amount_paid) || 0
    byClass.set(label, t)
  }
  const rows = [...byClass.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([label, t]) => [label, t.records, money(t.due), money(t.paid), money(t.due - t.paid), t.due ? pct((100 * t.paid) / t.due) : 'n/a'])
  return {
    headers: ['Class', 'Fee records', 'Due (PKR)', 'Collected (PKR)', 'Outstanding (PKR)', 'Collection rate'],
    rows,
  }
}
