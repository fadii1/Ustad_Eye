import { Card } from './Layout'

/** Clean label/value list for profile and detail pages. */
export function InfoCard({ title, rows, action }) {
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-brand-900">{title}</h2>
        {action}
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
            <dd className="break-words">{value ?? <span className="text-ink-muted">Not given</span>}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
