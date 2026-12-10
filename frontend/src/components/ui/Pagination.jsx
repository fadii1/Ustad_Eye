import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'

/** "Showing 21–40 of 53" with Previous and Next buttons. */
export function Pagination({ page, pageSize, total, onPageChange, noun = 'results', disabled = false }) {
  if (total === 0) return null
  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  return (
    <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-ink-muted" aria-live="polite">
        {first > total ? `No ${noun} on this page` : `Showing ${first}–${last} of ${total} ${noun}`}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" icon={ChevronLeft} onClick={() => onPageChange(page - 1)} disabled={disabled || page <= 1}>
          Previous
        </Button>
        <Button variant="secondary" onClick={() => onPageChange(page + 1)} disabled={disabled || page >= pageCount}>
          Next
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </nav>
  )
}
