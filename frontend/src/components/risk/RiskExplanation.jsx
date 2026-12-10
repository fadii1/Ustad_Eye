import { AlertCircle, AlertTriangle, Info } from 'lucide-react'
import { SEVERITY_TONES } from '../../lib/risk'

const ICONS = { info: Info, warning: AlertTriangle, high: AlertCircle }
const TEXT = { info: 'text-ink', warning: 'text-risk-medium', high: 'text-risk-high' }

/** Plain-language reasons behind a prediction. */
export function RiskExplanation({ factors, limit }) {
  if (!factors?.length) return null
  const visible = limit ? factors.slice(0, limit) : factors
  return (
    <ul className="space-y-2">
      {visible.map((factor, index) => {
        const Icon = ICONS[factor.severity] ?? Info
        return (
          <li key={`${factor.code}-${index}`} className="flex items-start gap-2 text-sm">
            <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${TEXT[factor.severity] ?? TEXT.info}`} />
            <span>
              <span className="sr-only">{SEVERITY_TONES[factor.severity] === 'danger' ? 'Important: ' : ''}</span>
              {factor.message}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
