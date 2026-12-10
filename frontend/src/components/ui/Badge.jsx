import { cn } from '../../lib/cn'

const TONES = {
  neutral: 'bg-paper-edge/60 text-ink',
  success: 'bg-risk-low-bg text-risk-low',
  warning: 'bg-risk-medium-bg text-risk-medium',
  danger: 'bg-risk-high-bg text-risk-high',
  info: 'bg-brand-100 text-brand-800',
}

export function Badge({ tone = 'neutral', icon: Icon, children, className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold',
        TONES[tone],
        className,
      )}
    >
      {Icon && <Icon aria-hidden="true" className="size-3.5" />}
      {children}
    </span>
  )
}
