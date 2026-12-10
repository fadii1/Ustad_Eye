import { EyeMark, Logo } from './Brand'

/** Frame for sign-in, forgot-password and set-password screens. */
export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between bg-brand-900 p-12 text-white lg:flex">
        <Logo />
        <div>
          <EyeMark className="mb-6 size-20" />
          <p className="max-w-md text-4xl font-bold leading-tight">See the signs early. Support every student.</p>
          <p className="mt-4 max-w-md text-lg text-brand-200">
            Attendance, test scores and fee status in one place, so no child quietly slips away from school.
          </p>
        </div>
        <p className="text-sm text-brand-300">For school administrators and teachers</p>
      </aside>

      <main id="main" className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo tone="light" />
          </div>
          <h1 className="text-3xl font-bold text-brand-900">{title}</h1>
          {subtitle && <p className="mt-2 text-ink-muted">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-center">{footer}</div>}
        </div>
      </main>
    </div>
  )
}
