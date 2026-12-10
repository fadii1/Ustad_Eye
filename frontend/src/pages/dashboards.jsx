import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CircleDollarSign,
  GraduationCap,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { Card, PageHeader } from '../components/ui/Layout'
import { useAuth } from '../context/authContext'

function Welcome({ children }) {
  const { profile } = useAuth()
  const firstName = profile.full_name.split(' ')[0]
  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} description={profile.school.name} />
      {children}
    </>
  )
}

function ActionList({ items }) {
  return (
    <ul className="mt-4 grid gap-3 lg:grid-cols-2">
      {items.map(({ to, icon: Icon, title, text }) => (
        <li key={to} className="flex items-center justify-between gap-3 rounded-lg border border-paper-edge p-3">
          <span>
            <span className="font-semibold">{title}</span>
            <span className="block text-sm text-ink-muted">{text}</span>
          </span>
          <Link
            to={to}
            aria-label={`Open ${title}`}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-brand-800 px-3 font-semibold text-white hover:bg-brand-900"
          >
            <Icon aria-hidden="true" className="size-4" />
            Open
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/**
 * These are navigation dashboards, not analytics. Real school-wide risk counts and
 * trends arrive in Module 5, after the transparent risk engine exists.
 */
export function AdminDashboard() {
  const setup = [
    { to: '/admin/teachers', icon: Users, title: 'Teachers', text: 'Create accounts for teaching staff.' },
    { to: '/admin/classes', icon: BookOpen, title: 'Classes', text: 'Create sections and assign teachers.' },
    { to: '/admin/students', icon: GraduationCap, title: 'Students', text: 'Manage student and guardian details.' },
  ]
  const records = [
    { to: '/admin/attendance', icon: CalendarCheck, title: 'Attendance', text: 'Mark daily present, absent, late or excused.' },
    { to: '/admin/academic', icon: BookOpen, title: 'Quiz and test scores', text: 'Enter individual or whole-class results.' },
    { to: '/admin/fees', icon: CircleDollarSign, title: 'Fees', text: 'Track paid, pending and overdue amounts.' },
    { to: '/admin/risk', icon: ShieldAlert, title: 'Dropout risk', text: 'Review baseline warnings and their reasons.' },
  ]
  return (
    <Welcome>
      <Card aria-labelledby="setup-heading">
        <h2 id="setup-heading" className="text-lg font-bold text-brand-900">School setup</h2>
        <p className="mt-1 text-ink-muted">Manage the people and classes in your school.</p>
        <ActionList items={setup} />
      </Card>
      <Card className="mt-5" aria-labelledby="records-heading">
        <h2 id="records-heading" className="text-lg font-bold text-brand-900">Daily records</h2>
        <p className="mt-1 text-ink-muted">Keep the three early-warning indicators up to date.</p>
        <ActionList items={records} />
      </Card>
      <p className="mt-5 rounded-lg border border-dashed border-paper-edge p-3 text-sm text-ink-muted">
        Risk is a transparent baseline, not a trained model. No accuracy is claimed. A trained model will only be used
        after enough real outcomes and held-out validation exist.
      </p>
    </Welcome>
  )
}

export function TeacherDashboard() {
  const actions = [
    { to: '/teacher/classes', icon: BookOpen, title: 'My classes', text: 'See your assigned classes and rosters.' },
    { to: '/teacher/students', icon: GraduationCap, title: 'Students', text: 'Open profiles for students you teach.' },
    { to: '/teacher/attendance', icon: CalendarCheck, title: 'Attendance', text: 'Mark or correct a daily roll call.' },
    { to: '/teacher/academic', icon: BookOpen, title: 'Quiz and test scores', text: 'Record results for your students.' },
    { to: '/teacher/fees', icon: CircleDollarSign, title: 'Fees', text: 'Update payment records for your students.' },
    { to: '/teacher/risk', icon: ShieldAlert, title: 'Dropout risk', text: 'Review baseline warnings and explanations.' },
  ]
  return (
    <Welcome>
      <Card>
        <h2 className="text-lg font-bold text-brand-900">Your work areas</h2>
        <p className="mt-1 text-ink-muted">
          You can only see the classes assigned to you and the students in those classes.
        </p>
        <ActionList items={actions} />
      </Card>
      <p className="mt-5 rounded-lg border border-dashed border-paper-edge p-3 text-sm text-ink-muted">
        Risk is a transparent rule-based baseline, not a trained model. Review the reasons behind every result before
        taking action.
      </p>
    </Welcome>
  )
}
