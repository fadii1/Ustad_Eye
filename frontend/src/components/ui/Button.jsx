import { cn } from '../../lib/cn'
import { Spinner } from './Spinner'

const VARIANTS = {
  primary:
    'bg-brand-800 text-white hover:bg-brand-900 disabled:bg-brand-800/50 disabled:cursor-not-allowed',
  secondary:
    'bg-white text-brand-900 border border-brand-300 hover:bg-brand-50 disabled:text-ink-muted disabled:cursor-not-allowed',
  danger:
    'bg-risk-high text-white hover:bg-[#7d1c13] disabled:bg-risk-high/50 disabled:cursor-not-allowed',
  ghost: 'text-brand-800 hover:bg-brand-100 disabled:text-ink-muted disabled:cursor-not-allowed',
}

const SIZES = {
  md: 'min-h-11 px-4 py-2',
  sm: 'min-h-9 px-3 py-1.5 text-sm',
}

/** Buttons are at least 44px tall (36px for compact table actions) so they are easy to tap. */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className,
  disabled,
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Spinner label="Please wait" className="size-4" /> : Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
    </button>
  )
}
