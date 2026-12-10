import { Link } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { EmptyState } from '../components/ui/Layout'
import { useAuth } from '../context/authContext'
import { homePathFor } from '../config/navigation'

export default function ForbiddenPage() {
  const { profile } = useAuth()
  return (
    <EmptyState
      icon={ShieldAlert}
      title="You do not have access to this page"
      action={
        profile && (
          <Link to={homePathFor(profile.role)} className="font-semibold text-brand-700 underline underline-offset-4">
            Go to your dashboard
          </Link>
        )
      }
    >
      This page is for a different type of account. If you think this is a mistake, please ask your school
      administrator.
    </EmptyState>
  )
}
