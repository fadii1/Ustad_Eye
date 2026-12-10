import { Settings } from 'lucide-react'
import { Alert } from '../components/ui/Alert'
import { describeVariable } from '../lib/config'

/** Shown instead of a blank page when frontend/.env.local is missing or incomplete. */
export default function SetupScreen({ missing }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-6">
      <div className="flex items-center gap-3">
        <Settings aria-hidden="true" className="size-8 text-brand-700" />
        <h1 className="text-2xl font-bold text-brand-900">Setup needed</h1>
      </div>
      <p>The app cannot start because some settings are missing. Open the file below and fill in:</p>
      <ul className="list-disc space-y-1 pl-6">
        {missing.map((name) => (
          <li key={name}>
            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-sm">{name}</code>
            <span className="text-ink-muted"> ({describeVariable(name)})</span>
          </li>
        ))}
      </ul>
      <Alert tone="info">
        Copy <code className="font-mono">frontend/.env.example</code> to{' '}
        <code className="font-mono">frontend/.env.local</code>, fill in the values, then restart{' '}
        <code className="font-mono">npm run dev</code>.
      </Alert>
    </main>
  )
}
