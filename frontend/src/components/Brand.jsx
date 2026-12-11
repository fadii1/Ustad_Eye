import { AlertTriangle } from 'lucide-react'
import { cn } from '../lib/cn'

/**
 * The mark: a school hand bell, rung early. The saffron clapper is the warning,
 * the arc beside it the first ring. Lines use currentColor.
 */
export function EyeMark({ className }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('size-9 shrink-0', className)} fill="none">
      <path d="M20 5.5v3" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M11 27V18.5a9 9 0 0 1 18 0V27l2.5 3h-23L11 27Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="33.5" r="3" fill="var(--color-saffron-500)" />
      <path d="M33 11.5a8 8 0 0 1 2.5 6" stroke="var(--color-saffron-500)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

/** Mark and name. `tone="dark"` is for the navy sidebar and auth panel. */
export function Logo({ tone = 'dark' }) {
  const dark = tone === 'dark'
  return (
    <span className="flex items-center gap-2.5">
      <EyeMark className={dark ? 'text-white' : 'text-brand-900'} />
      <span className={cn('font-serif text-xl leading-none font-semibold', dark ? 'text-white' : 'text-brand-900')}>
        Early <span className={dark ? 'text-saffron-300' : 'text-saffron-600'}>Bell</span>
      </span>
    </span>
  )
}

/** Permanent banner for the demo school so sample data is never mistaken for real data. */
export function DemoBanner() {
  return (
    <div role="note" className="flex items-center gap-2 bg-saffron-200 px-4 py-2 text-sm font-semibold text-brand-900">
      <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
      <span>
        Demo data: this school contains made-up sample records for demonstration. Do not use it for real
        decisions about students.
      </span>
    </div>
  )
}
