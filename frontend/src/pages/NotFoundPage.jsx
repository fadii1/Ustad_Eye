import { Link } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { EmptyState } from '../components/ui/Layout'

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <EmptyState
        icon={SearchX}
        title="We could not find that page"
        action={
          <Link to="/" className="font-semibold text-brand-700 underline underline-offset-4">
            Go to the home page
          </Link>
        }
      >
        The address may be mistyped, or the page may have moved.
      </EmptyState>
    </div>
  )
}
