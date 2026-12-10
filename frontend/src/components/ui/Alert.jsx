import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

const TONES = {
  info: { icon: Info, box: 'border-brand-300 bg-brand-50 text-brand-900', role: 'status' },
  success: { icon: CheckCircle2, box: 'border-risk-low/40 bg-risk-low-bg text-risk-low', role: 'status' },
  warning: { icon: AlertTriangle, box: 'border-saffron-400 bg-saffron-50 text-risk-medium', role: 'alert' },
  error: { icon: XCircle, box: 'border-risk-high/40 bg-risk-high-bg text-risk-high', role: 'alert' },
}

/** Message box. Icon + text, never colour alone. Errors are announced by screen readers. */
export function Alert({ tone = 'info', title, children, action, className }) {
  const { icon: Icon, box, role } = TONES[tone]
  return (
    <div role={role} className={cn('flex gap-3 rounded-lg border p-3', box, className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'text-sm' : undefined}>{children}</div>}
      </div>
      {action}
    </div>
  )
}
