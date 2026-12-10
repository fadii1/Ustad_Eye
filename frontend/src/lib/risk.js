export const RISK_LEVELS = [
  { value: 'low', label: 'Low risk' },
  { value: 'medium', label: 'Medium risk' },
  { value: 'high', label: 'High risk' },
]

export const RISK_LABELS = {
  low: 'Low risk',
  medium: 'Medium risk',
  high: 'High risk',
}

export const SEVERITY_TONES = {
  info: 'neutral',
  warning: 'warning',
  high: 'danger',
}

export function riskScoreLabel(score) {
  return score === null || score === undefined ? 'Not available' : `${Math.round(Number(score) * 100)} / 100`
}

export function formatModelName(model) {
  if (!model) return ''
  if (model.model_type === 'baseline_rules') return `Rule-based baseline (${model.version})`
  return `Trained model (${model.version})`
}
