import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarCheck, GraduationCap, Layers, ShieldAlert, ShieldQuestion } from 'lucide-react'
import { Alert } from '../components/ui/Alert'
import { Card, PageHeader } from '../components/ui/Layout'
import { RiskBadge } from '../components/risk/RiskBadge'
import { useAuth } from '../context/authContext'
import { useClasses } from '../hooks/useClasses'
import { useRiskStudents, useRiskSummary } from '../hooks/useRisk'
import { useStudents } from '../hooks/useStudents'

const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-PK') : '…')

const quickLinks = [
  { to: '/admin/students', label: 'Manage students', icon: GraduationCap, text: 'Review enrollment and student records' },
  { to: '/admin/attendance', label: 'Take attendance', icon: CalendarCheck, text: 'Record today’s class attendance' },
  { to: '/admin/interventions', label: 'Intervention center', icon: ShieldAlert, text: 'Coordinate student follow-ups' },
  { to: '/admin/reports', label: 'View reports', icon: BookOpen, text: 'Explore school performance summaries' },
]
const teacherLinks = [
  { to: '/teacher/attendance', label: 'Take attendance', icon: CalendarCheck, text: 'Record a daily roll call' },
  { to: '/teacher/students', label: 'My students', icon: GraduationCap, text: 'Open your assigned student profiles' },
  { to: '/teacher/interventions', label: 'Follow-up actions', icon: ShieldAlert, text: 'Review and update assigned cases' },
  { to: '/teacher/reports', label: 'Class reports', icon: BookOpen, text: 'Review your class summaries' },
]

function StatCard({ item }) {
  const Icon = item.icon
  return (
    <Card className="p-4 sm:p-5">
      <span className="grid size-10 place-items-center rounded-lg bg-brand-50 text-brand-800">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <p className="mt-4 text-sm text-ink-muted">{item.label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums text-brand-900">{fmt(item.value)}</p>
    </Card>
  )
}

function RiskBreakdown({ summary, riskPath }) {
  const flagged = useRiskStudents({ risk_level: 'high', student_status: 'active', page: 1, page_size: 5 })
  const rows = flagged.data?.items ?? []
  const levels = [
    ['High', summary?.high, 'bg-risk-high-bg text-risk-high'],
    ['Medium', summary?.medium, 'bg-risk-medium-bg text-risk-medium'],
    ['Low', summary?.low, 'bg-risk-low-bg text-risk-low'],
    ['Not analysed', summary?.unanalysed, 'bg-paper text-ink-muted'],
  ]
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-brand-900">Risk overview</h2>
          <p className="text-sm text-ink-muted">Active students, from the latest analysis</p>
        </div>
        <ShieldAlert aria-hidden="true" className="size-5 text-saffron-600" />
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {levels.map(([label, value, tone]) => (
          <div key={label} className={`rounded-lg p-3 ${tone}`}>
            <strong className="block text-xl tabular-nums">{fmt(value)}</strong>
            <span className="text-xs font-semibold text-ink">{label}</span>
          </div>
        ))}
      </div>
      <h3 className="mt-6 text-base font-bold text-brand-900">High risk, needs a conversation</h3>
      {flagged.isError ? (
        <p className="mt-2 text-sm text-ink-muted">Could not load the list. Open Dropout risk to see it.</p>
      ) : rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">{flagged.isLoading ? 'Loading…' : 'No active student is at high risk right now.'}</p>
      ) : (
        <ul className="mt-2">
          {rows.map((row) => (
            <li key={row.student_id} className="flex items-center justify-between gap-3 border-t border-paper-edge py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{row.full_name}</p>
                <p className="text-xs text-ink-muted">{row.class_label ?? 'No class'}</p>
              </div>
              <RiskBadge level={row.risk_level} sufficiency={row.data_sufficiency} />
            </li>
          ))}
        </ul>
      )}
      <Link to={riskPath} className="mt-2 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand-800 hover:text-brand-900">
        Review risk analysis <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </Card>
  )
}

function Shortcuts({ links }) {
  return (
    <div className="grid gap-3">
      {links.map(({ to, label, icon: Icon, text }) => (
        <Link
          key={to}
          to={to}
          className="group flex min-h-20 items-center gap-4 rounded-lg border border-paper-edge bg-sheet p-4 transition-colors hover:border-brand-300"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-800">
            <Icon aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-brand-900">{label}</span>
            <span className="block text-xs text-ink-muted">{text}</span>
          </span>
          <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand-700 transition-transform group-hover:translate-x-1 motion-reduce:transition-none" />
        </Link>
      ))}
    </div>
  )
}

function Dashboard({ teacher = false }) {
  const { profile } = useAuth()
  const name = profile?.full_name?.split(' ')[0] || (teacher ? 'Teacher' : 'Admin')
  // Totals come from the paged lists; page_size 1 keeps the payload tiny. The API already scopes a teacher to their classes.
  const students = useStudents({ status: 'active', page: 1, page_size: 1 })
  const classes = useClasses({ page: 1, page_size: 1 })
  const summary = useRiskSummary({ student_status: 'active' })
  const failed = students.isError || classes.isError || summary.isError
  const stats = [
    { label: teacher ? 'Active students in your classes' : 'Active students', value: students.data?.total, icon: GraduationCap },
    { label: teacher ? 'Your classes' : 'Classes', value: classes.data?.total, icon: Layers },
    { label: 'High risk', value: summary.data?.high, icon: ShieldAlert },
    { label: 'Not yet analysed', value: summary.data?.unanalysed, icon: ShieldQuestion },
  ]
  return (
    <>
      <PageHeader
        title={`${teacher ? 'Teacher' : 'School'} dashboard`}
        description={`Welcome back, ${name}. ${profile?.school?.name ?? ''}`}
      />
      {failed && <Alert tone="error" className="mb-4">Some figures could not be loaded. Check your connection and reload.</Alert>}
      <section aria-label="Key school figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((item) => (
          <StatCard key={item.label} item={item} />
        ))}
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <RiskBreakdown summary={summary.data} riskPath={teacher ? '/teacher/risk' : '/admin/risk'} />
        <div>
          <h2 className="mb-3 text-lg font-bold text-brand-900">{teacher ? 'Your next steps' : 'Quick actions'}</h2>
          <Shortcuts links={teacher ? teacherLinks : quickLinks} />
        </div>
      </section>
    </>
  )
}
export function AdminDashboard(){return <Dashboard/>}
export function TeacherDashboard(){return <Dashboard teacher/>}
