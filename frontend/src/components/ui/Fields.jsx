import { useId, useState } from 'react'
import { AlertCircle, Eye, EyeOff } from 'lucide-react'
import { cn } from '../../lib/cn'

const CONTROL =
  'block w-full min-h-11 rounded-lg border bg-white px-3 py-2 text-ink placeholder:text-ink-muted/70 ' +
  'disabled:bg-paper disabled:text-ink-muted'

function FieldShell({ id, label, hint, error, optional, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
        {optional && <span className="font-normal text-ink-muted"> (optional)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1 text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 flex items-start gap-1 text-sm font-medium text-risk-high">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  )
}

function describedBy(id, hint, error) {
  return [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
}

/** Labelled text input with hint and error text wired up for screen readers. */
export function TextField({ label, hint, error, optional, id, className, ref, ...props }) {
  const autoId = useId()
  const fieldId = id ?? autoId
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} optional={optional}>
      <input
        ref={ref}
        id={fieldId}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cn(CONTROL, error ? 'border-risk-high' : 'border-brand-300', className)}
        {...props}
      />
    </FieldShell>
  )
}

/** Password input with a show/hide button, which helps people who are less comfortable typing blind. */
export function PasswordField({ label, hint, error, optional, id, className, ref, ...props }) {
  const autoId = useId()
  const fieldId = id ?? autoId
  const [visible, setVisible] = useState(false)
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} optional={optional}>
      <div className="relative">
        <input
          ref={ref}
          id={fieldId}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy(fieldId, hint, error)}
          className={cn(CONTROL, 'pr-12', error ? 'border-risk-high' : 'border-brand-300', className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-ink-muted hover:text-brand-800"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
        </button>
      </div>
    </FieldShell>
  )
}

export function SelectField({ label, hint, error, optional, id, className, children, ref, ...props }) {
  const autoId = useId()
  const fieldId = id ?? autoId
  return (
    <FieldShell id={fieldId} label={label} hint={hint} error={error} optional={optional}>
      <select
        ref={ref}
        id={fieldId}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy(fieldId, hint, error)}
        className={cn(CONTROL, error ? 'border-risk-high' : 'border-brand-300', className)}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  )
}

/** A group of large, clearly labelled radio options. */
export function RadioCards({ legend, name, options, register }) {
  return (
    <fieldset>
      <legend className="mb-1 font-semibold">{legend}</legend>
      <div className="space-y-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-brand-300 bg-white p-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50"
          >
            <input type="radio" value={option.value} className="mt-1 size-4 accent-brand-800" {...register(name)} />
            <span>
              <span className="block font-semibold">{option.label}</span>
              <span className="block text-sm text-ink-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
