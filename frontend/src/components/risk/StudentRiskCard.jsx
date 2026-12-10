import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Card } from '../ui/Layout'
import { PageLoader } from '../ui/Spinner'
import { DataBadge, RiskBadge } from './RiskBadge'
import { RiskExplanation } from './RiskExplanation'
import { useRecalculateStudent, useRiskDetail } from '../../hooks/useRisk'
import { ApiError } from '../../lib/apiClient'
import { formatDate } from '../../lib/dates'
import { formatModelName, riskScoreLabel } from '../../lib/risk'

/** The risk section of a student profile. No prediction is invented here. */
export function StudentRiskCard({ studentId }) {
  const query = useRiskDetail(studentId)
  const recalculate = useRecalculateStudent()
  const detail = query.data

  async function run() {
    try {
      await recalculate.mutateAsync(studentId)
    } catch {
      // The mutation error is shown below.
    }
  }

  return (
    <Card className="md:col-span-2">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
            <ShieldCheck aria-hidden="true" className="size-5" />
          </span>
          <h3 className="font-bold text-brand-900">Dropout risk</h3>
        </div>
        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={run} loading={recalculate.isPending}>
          {detail?.latest ? 'Recalculate' : 'Run analysis'}
        </Button>
      </div>

      {query.isPending ? (
        <PageLoader label="Loading risk…" />
      ) : query.isError ? (
        <Alert tone="error">
          {query.error instanceof ApiError ? query.error.message : 'We could not load the risk analysis.'}
        </Alert>
      ) : (
        <div className="space-y-4">
          {recalculate.isError && (
            <Alert tone="error">
              {recalculate.error instanceof ApiError ? recalculate.error.message : 'The analysis could not be run.'}
            </Alert>
          )}
          {detail.latest ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <RiskBadge level={detail.latest.risk_level} sufficiency={detail.latest.data_sufficiency} />
                <DataBadge sufficiency={detail.latest.data_sufficiency} />
                <span className="text-sm font-semibold">Score {riskScoreLabel(detail.latest.risk_score)}</span>
                <span className="text-sm text-ink-muted">
                  Analysed {formatDate(detail.latest.created_at?.slice(0, 10))}
                </span>
              </div>
              <RiskExplanation factors={detail.latest.explanation} />
              <p className="text-sm text-ink-muted">
                {formatModelName(detail.model)}. {detail.model.model_type === 'baseline_rules'
                  ? 'This is a transparent rule-based result, not a trained prediction.'
                  : 'This result comes from a trained model.'}
              </p>
              {detail.history.length > 1 && (
                <details className="text-sm">
                  <summary className="min-h-11 cursor-pointer font-semibold">Previous analyses ({detail.history.length})</summary>
                  <ul className="mt-2 space-y-2">
                    {detail.history.slice(1).map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center gap-2 border-t border-paper-edge pt-2">
                        <RiskBadge level={item.risk_level} />
                        <span>{riskScoreLabel(item.risk_score)}</span>
                        <span className="text-ink-muted">{formatDate(item.created_at?.slice(0, 10))}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <p className="text-ink-muted">
              No analysis has been run for this student yet. Select <strong>Run analysis</strong> to use the latest
              attendance, scores and fee records.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
