import { cn } from '../../lib/cn'

export function Card({ children, className, as: Tag = 'section', ...props }) {
  return (
    <Tag className={cn('rounded-lg border border-paper-edge border-t-2 border-t-rule-firm bg-sheet p-5', className)} {...props}>
      {children}
    </Tag>
  )
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b-2 border-rule-firm pb-5">
      <div>
        <h1 className="text-3xl font-semibold text-brand-900 sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

/** Shown instead of an empty table or chart. Always says what to do next. */
export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed border-brand-300 bg-brand-50/50 px-6 py-12 text-center">
      {Icon && (
        <span className="mb-3 flex size-14 items-center justify-center rounded-md bg-saffron-100 text-saffron-700">
          <Icon aria-hidden="true" className="size-7" />
        </span>
      )}
      <h2 className="text-lg font-bold text-brand-900">{title}</h2>
      {children && <p className="mt-1 max-w-md text-ink-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
