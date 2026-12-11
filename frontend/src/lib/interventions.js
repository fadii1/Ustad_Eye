const LABEL = { open: 'Open', acknowledged: 'Acknowledged', resolved: 'Resolved', dismissed: 'Dismissed' }

/** Index saved case rows by prediction, for buildCases. */
export function statusesByPrediction(rows) {
  return Object.fromEntries(rows.map((row) => [row.prediction_id, { status: LABEL[row.status], at: row.updated_at }]))
}

/** Turn the risk list into follow-up cases: high first, then by score. A newer prediction starts a new, open case. */
export function buildCases(rows, statuses) {
  return rows
    .filter((row) => row.risk_level === 'high' || row.risk_level === 'medium')
    .map((row) => {
      const key = row.prediction_id
      const saved = statuses[key]
      return {
        key,
        predictionId: row.prediction_id,
        studentId: row.student_id,
        student: row.full_name,
        classLabel: row.class_label ?? 'No class',
        level: row.risk_level === 'high' ? 'High' : 'Medium',
        score: row.risk_score ?? 0,
        reasons: row.explanation ?? [],
        status: saved?.status ?? 'Open',
        updated: saved?.at ?? row.predicted_at,
      }
    })
    .sort((a, b) => (a.level === b.level ? b.score - a.score : a.level === 'High' ? -1 : 1))
}
