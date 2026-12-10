import { cn } from '../../lib/cn'

export function Card({ children, className, as: Tag = 'section', ...props }) {
  return (
    <Tag className={cn('rounded-xl border border-paper-edge bg-white p-5 shadow-sm', className)} {...props}>
      {children}
    </Tag>
  )
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-brand-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

/** Shown instead of an empty table or chart. Always says what to do next. */
export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-brand-300 bg-white/60 px-6 py-12 text-center">
      {Icon && (
        <span className="mb-3 flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-700">
          <Icon aria-hidden="true" className="size-7" />
        </span>
      )}
      <h2 className="text-lg font-bold text-brand-900">{title}</h2>
      {children && <p className="mt-1 max-w-md text-ink-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
