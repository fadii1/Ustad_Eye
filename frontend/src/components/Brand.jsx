import { AlertTriangle } from 'lucide-react'
import { cn } from '../lib/cn'

export function EyeMark({ className }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-9 shrink-0', className)}>
      <path
        d="M6 32c6.5-11 15.5-17 26-17s19.5 6 26 17c-6.5 11-15.5 17-26 17S12.5 43 6 32z"
        fill="#faf6ee"
      />
      <circle cx="32" cy="32" r="11" fill="#e0a21b" />
      <circle cx="32" cy="32" r="5" fill="#0e3b3d" />
      <circle cx="35.5" cy="28.5" r="2" fill="#faf6ee" />
    </svg>
  )
}

/** Logo with name. `tone="dark"` is for use on the deep teal sidebar. */
export function Logo({ tone = 'dark' }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="rounded-xl bg-brand-900 p-1 ring-1 ring-white/10">
        <EyeMark />
      </span>
      <span className={cn('text-xl font-bold leading-tight', tone === 'dark' ? 'text-white' : 'text-brand-900')}>
        Ustaad&apos;s Eye
        <span className={cn('block text-xs font-medium', tone === 'dark' ? 'text-brand-200' : 'text-ink-muted')}>
          Early warning for every student
        </span>
      </span>
    </span>
  )
}

/** Permanent banner for the demo school so sample data is never mistaken for real data. */
export function DemoBanner() {
  return (
    <div role="note" className="flex items-center gap-2 bg-saffron-300 px-4 py-2 text-sm font-semibold text-brand-900">
      <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
      <span>
        DEMO DATA: this school contains made-up sample records for demonstration. Do not use it for real
        decisions about students.
      </span>
    </div>
  )
}
