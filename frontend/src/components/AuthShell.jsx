import { BarChart3, CalendarCheck, ShieldCheck } from 'lucide-react'
import { Logo } from './Brand'

const HIGHLIGHTS = [
  { icon: CalendarCheck, text: 'Daily attendance and class-level roll call' },
  { icon: BarChart3, text: 'Assessment scores and fee payment tracking' },
  { icon: ShieldCheck, text: 'Early dropout risk review with clear reasons' },
]

/** Frame for sign-in, forgot-password and set-password screens. */
export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
      <aside className="hidden flex-col justify-between bg-brand-900 p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-screen">
        <Logo />
        <div className="max-w-md space-y-6">
          <div>
            <p className="text-sm font-semibold text-brand-300">School Management Portal</p>
            <h2 className="mt-2 text-3xl font-bold leading-snug">
              Student attendance, academics, and early support in one place.
            </h2>
          </div>
          <ul className="space-y-3 border-t border-white/15 pt-6">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-brand-100">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-saffron-300">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-brand-300">Authorized school administrators and teachers only</p>
      </aside>

      <main id="main" className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md rounded-xl border border-paper-edge bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6 lg:hidden">
            <Logo tone="light" />
          </div>
          <h1 className="text-2xl font-bold text-brand-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-center text-sm">{footer}</div>}
        </div>
      </main>
    </div>
  )
}
