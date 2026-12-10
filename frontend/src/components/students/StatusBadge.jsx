import { Badge } from '../ui/Badge'
import { STATUS_LABELS, statusTone } from '../../lib/studentOptions'

/** Status always has text. Colour is only a hint. */
export function StudentStatusBadge({ status, className }) {
  return (
    <Badge tone={statusTone(status)} className={className}>
      {STATUS_LABELS[status] ?? status}
    </Badge>
  )
}
