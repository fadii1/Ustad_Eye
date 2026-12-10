import { Badge } from '../components/ui/Badge'
import { FEE_STATUS_LABELS, feeStatusTone } from './records'

export function FeeStatusBadge({ status }) {
  return <Badge tone={feeStatusTone(status)}>{FEE_STATUS_LABELS[status] ?? status}</Badge>
}
