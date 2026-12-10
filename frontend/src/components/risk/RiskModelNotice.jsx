import { Alert } from '../ui/Alert'
import { formatModelName } from '../../lib/risk'

/** Makes the difference between a baseline and a trained model explicit. */
export function RiskModelNotice({ model, className }) {
  if (!model) return null
  const baseline = model.model_type === 'baseline_rules'
  return (
    <Alert tone={baseline ? 'warning' : 'info'} title={formatModelName(model)} className={className}>
      {baseline ? (
        <p>
          This is a rule-based baseline, not a trained model. Its weights and thresholds are documented starting
          points and have not been validated against real dropout outcomes. <strong>No accuracy is claimed.</strong>
        </p>
      ) : (
        <p>
          Trained on {model.trained_on} outcomes. Metrics are stored only for the held-out data, and are not a promise
          of future performance.
        </p>
      )}
      <p className="mt-1">Use these results to support a human review, never as the only reason to act.</p>
    </Alert>
  )
}
