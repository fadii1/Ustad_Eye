import { BookOpen, CalendarCheck, CircleDollarSign } from 'lucide-react'
import { Alert } from '../ui/Alert'
import { Card } from '../ui/Layout'
import { PageLoader } from '../ui/Spinner'
import { FeeStatusBadge } from '../../lib/feeStatusBadge'
import { StudentRiskCard } from '../risk/StudentRiskCard'
import { useStudentAcademic, useStudentAttendance, useStudentFees } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { formatDate } from '../../lib/dates'
import { ATTENDANCE_LABELS, formatMoney, monthInputValue, percentageLabel } from '../../lib/records'

function RecordCard({ icon: Icon, title, isPending, error, children }) {
  return (
    <Card className="flex flex-col">
      <div className="mb-3 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <h3 className="font-bold text-brand-900">{title}</h3>
      </div>
      {isPending ? (
        <PageLoader label={`Loading ${title.toLowerCase()}…`} />
      ) : error ? (
        <Alert tone="error">
          {error instanceof ApiError ? error.message : `We could not load ${title.toLowerCase()}.`}
        </Alert>
      ) : (
        children
      )}
    </Card>
  )
}

function AttendanceCard({ studentId }) {
  const query = useStudentAttendance(studentId)
  const data = query.data
  return (
    <RecordCard icon={CalendarCheck} title="Attendance" isPending={query.isPending} error={query.isError ? query.error : null}>
      {data && (
        <div className="space-y-3">
          <p className="text-2xl font-bold text-brand-900">{percentageLabel(data.summary.percentage)}</p>
          <p className="text-sm text-ink-muted">
            {data.summary.present} present · {data.summary.absent} absent · {data.summary.late} late ·{' '}
            {data.summary.excused} excused
          </p>
          {data.items.length === 0 ? (
            <p className="text-sm text-ink-muted">No attendance marked yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.items.slice(0, 5).map((item) => (
                <li key={item.id} className="flex justify-between gap-3 border-t border-paper-edge pt-1">
                  <span>{formatDate(item.attendance_date)}</span>
                  <span className="font-semibold">{ATTENDANCE_LABELS[item.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </RecordCard>
  )
}

function AcademicCard({ studentId }) {
  const query = useStudentAcademic(studentId)
  const data = query.data
  return (
    <RecordCard icon={BookOpen} title="Quiz and test scores" isPending={query.isPending} error={query.isError ? query.error : null}>
      {data && (
        <div className="space-y-3">
          <p className="text-2xl font-bold text-brand-900">{percentageLabel(data.summary.average_percentage)}</p>
          <p className="text-sm text-ink-muted">
            {data.summary.record_count} {data.summary.record_count === 1 ? 'assessment' : 'assessments'}
            {data.summary.latest_assessed_on && ` · latest ${formatDate(data.summary.latest_assessed_on)}`}
          </p>
          {data.items.length === 0 ? (
            <p className="text-sm text-ink-muted">No scores recorded yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.items.slice(0, 5).map((item) => (
                <li key={item.id} className="flex justify-between gap-3 border-t border-paper-edge pt-1">
                  <span>{item.title} <span className="text-ink-muted">({item.subject})</span></span>
                  <span className="shrink-0 font-semibold">{item.score}/{item.max_score} · {item.percentage}%</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </RecordCard>
  )
}

function FeesCard({ studentId }) {
  const query = useStudentFees(studentId)
  const data = query.data
  return (
    <RecordCard icon={CircleDollarSign} title="Fee payments" isPending={query.isPending} error={query.isError ? query.error : null}>
      {data && (
        <div className="space-y-3">
          <p className="text-2xl font-bold text-brand-900">Balance {formatMoney(data.summary.balance)}</p>
          <p className="text-sm text-ink-muted">
            {data.summary.paid} paid · {data.summary.pending} pending · {data.summary.overdue} overdue
          </p>
          {data.items.length === 0 ? (
            <p className="text-sm text-ink-muted">No fee records yet.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {data.items.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 border-t border-paper-edge pt-1">
                  <span>{monthInputValue(item.fee_month)} · {formatMoney(item.balance)}</span>
                  <FeeStatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </RecordCard>
  )
}

/** Records from Modules 1-3 plus an honest placeholder for the risk module. */
export function StudentRecords({ studentId }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <AttendanceCard studentId={studentId} />
      <AcademicCard studentId={studentId} />
      <FeesCard studentId={studentId} />
      <StudentRiskCard studentId={studentId} />
    </div>
  )
}

export { FeeStatusBadge }
