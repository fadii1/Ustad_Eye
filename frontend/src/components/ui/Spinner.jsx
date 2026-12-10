import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

export function Spinner({ label = 'Loading', className }) {
  return (
    <span role="status" className="inline-flex items-center">
      <Loader2 aria-hidden="true" className={cn('size-5 animate-spin', className)} />
      <span className="sr-only">{label}</span>
    </span>
  )
}

/** Centered loading state for whole pages or large panels. */
export function PageLoader({ label = 'Loading…' }) {
  return (
    <div role="status" className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-ink-muted">
      <Loader2 aria-hidden="true" className="size-8 animate-spin text-brand-700" />
      <p>{label}</p>
    </div>
  )
}
