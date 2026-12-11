/** Turn the risk list into follow-up cases: high first, then by score. */
export function buildCases(rows, statuses) {
  return rows
    .filter((row) => row.risk_level === 'high' || row.risk_level === 'medium')
    .map((row) => {
      const key = `${row.student_id}:${row.prediction_id ?? row.predicted_at}`
      const saved = statuses[key]
      return {
        key,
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
