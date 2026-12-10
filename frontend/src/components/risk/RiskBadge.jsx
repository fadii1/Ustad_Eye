import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert, XCircle } from 'lucide-react'
import { Badge } from '../ui/Badge'

const LEVELS = {
  low: { tone: 'success', icon: CheckCircle2, label: 'Low risk' },
  medium: { tone: 'warning', icon: AlertTriangle, label: 'Medium risk' },
  high: { tone: 'danger', icon: XCircle, label: 'High risk' },
}

/** Risk always has a word and an icon, never colour alone. */
export function RiskBadge({ level, sufficiency, className }) {
  if (!level) {
    return (
      <Badge tone="neutral" icon={HelpCircle} className={className}>
        Not analysed
      </Badge>
    )
  }
  if (level === 'low' && sufficiency === 'limited') {
    return (
      <Badge tone="warning" icon={HelpCircle} className={className}>
        Not enough data
      </Badge>
    )
  }
  const { tone, icon, label } = LEVELS[level]
  return (
    <Badge tone={tone} icon={icon} className={className}>
      {label}
    </Badge>
  )
}

export function DataBadge({ sufficiency, className }) {
  if (!sufficiency) return null
  return sufficiency === 'limited' ? (
    <Badge tone="warning" icon={ShieldAlert} className={className}>
      Limited data
    </Badge>
  ) : (
    <Badge tone="info" className={className}>
      All 3 indicators
    </Badge>
  )
}
