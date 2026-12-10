import { useMemo, useState } from 'react'
import { CalendarCheck, CheckCheck, Save } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { PageLoader } from '../../components/ui/Spinner'
import { useAllClasses } from '../../hooks/useClasses'
import { useAttendanceRoll, useSaveAttendance } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { todayLocal } from '../../lib/dates'
import { ATTENDANCE_OPTIONS, ATTENDANCE_LABELS, percentageLabel } from '../../lib/records'

function Summary({ summary }) {
  const items = [
    { label: 'Present', value: summary.present },
    { label: 'Absent', value: summary.absent },
    { label: 'Late', value: summary.late },
    { label: 'Excused', value: summary.excused },
    { label: 'Attendance', value: percentageLabel(summary.percentage) },
  ]
  return (
    <Card className="mb-5">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-sm text-ink-muted">{item.label}</dt>
            <dd className="text-xl font-bold text-brand-900">{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-ink-muted">
        {summary.recorded} of {summary.total} students marked. Late counts as present. Excused days are left out of the percentage.
      </p>
    </Card>
  )
}

/** The editable roll. Remounted whenever the class or day changes. */
function RollEditor({ roll, onSave, saving, error }) {
  const [entries, setEntries] = useState(() =>
    Object.fromEntries(
      roll.items.map((item) => [
        item.student_id,
        { status: item.status ?? 'present', remarks: item.remarks ?? '' },
      ]),
    ),
  )
  const changed = useMemo(
    () =>
      roll.items.some(
        (item) =>
          item.status === null ||
          entries[item.student_id].status !== item.status ||
          entries[item.student_id].remarks !== (item.remarks ?? ''),
      ),
    [entries, roll.items],
  )

  function update(studentId, field, value) {
    setEntries((current) => ({
      ...current,
      [studentId]: { ...current[studentId], [field]: value },
    }))
  }

  function markAll(status) {
    setEntries(Object.fromEntries(roll.items.map((item) => [item.student_id, { status, remarks: '' }])))
  }

  function submit() {
    onSave({
      class_id: roll.class_id,
      attendance_date: roll.attendance_date,
      entries: roll.items.map((item) => ({
        student_id: item.student_id,
        status: entries[item.student_id].status,
        remarks: entries[item.student_id].remarks || null,
      })),
    })
  }

  return (
    <>
      {error && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
      {roll.summary.recorded === 0 && (
        <div className="mb-4">
          <Alert tone="info" title="This day has not been marked yet">
            Every student starts as Present. Check each row and change it before saving.
          </Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-3">
        <Button variant="secondary" icon={CheckCheck} onClick={() => markAll('present')}>
          Mark all present
        </Button>
        <Button onClick={submit} loading={saving} disabled={!changed} icon={Save}>
          Save attendance
        </Button>
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left">
          <caption className="sr-only">Attendance for {roll.class_label} on {roll.attendance_date}</caption>
          <thead className="border-b border-paper-edge bg-brand-50 text-sm">
            <tr>
              <th scope="col" className="px-4 py-3 font-bold">Student</th>
              <th scope="col" className="px-4 py-3 font-bold">Roll no.</th>
              <th scope="col" className="px-4 py-3 font-bold">Status</th>
              <th scope="col" className="px-4 py-3 font-bold">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {roll.items.map((item) => (
              <tr key={item.student_id} className="border-b border-paper-edge last:border-0">
                <th scope="row" className="px-4 py-3 font-semibold">
                  {item.full_name}
                  {item.status && <span className="block text-xs font-normal text-ink-muted">Saved: {ATTENDANCE_LABELS[item.status]}</span>}
                </th>
                <td className="px-4 py-3">{item.roll_number ?? '-'}</td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`status-${item.student_id}`}>
                    Attendance for {item.full_name}
                  </label>
                  <select
                    id={`status-${item.student_id}`}
                    value={entries[item.student_id].status}
                    onChange={(event) => update(item.student_id, 'status', event.target.value)}
                    className="min-h-11 rounded-lg border border-brand-300 bg-white px-3 py-2 font-semibold"
                  >
                    {ATTENDANCE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <label className="sr-only" htmlFor={`remarks-${item.student_id}`}>
                    Remarks for {item.full_name}
                  </label>
                  <input
                    id={`remarks-${item.student_id}`}
                    value={entries[item.student_id].remarks}
                    maxLength={500}
                    onChange={(event) => update(item.student_id, 'remarks', event.target.value)}
                    placeholder="Optional note"
                    className="min-h-11 w-full min-w-40 rounded-lg border border-brand-300 bg-white px-3 py-2"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}

export default function AttendancePage() {
  const classes = useAllClasses()
  const [classId, setClassId] = useState('')
  const [date, setDate] = useState(todayLocal())
  const save = useSaveAttendance()
  const [saveError, setSaveError] = useState(null)

  const classItems = classes.data?.items ?? []
  const activeClass = classId || classItems[0]?.id || ''
  const roll = useAttendanceRoll(activeClass, date)

  async function saveRoll(payload) {
    setSaveError(null)
    try {
      await save.mutateAsync(payload)
    } catch (error) {
      setSaveError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Mark each student for a day. You can come back and correct a day later."
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <SelectField label="Class" value={activeClass} onChange={(event) => setClassId(event.target.value)}>
          {classes.isPending && <option value="">Loading classes…</option>}
          {classItems.length === 0 && !classes.isPending && <option value="">No classes available</option>}
          {classItems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} · {item.academic_year}
            </option>
          ))}
        </SelectField>
        <TextField label="Date" type="date" max={todayLocal()} value={date} onChange={(event) => setDate(event.target.value)} />
      </div>

      {!activeClass ? (
        <EmptyState icon={CalendarCheck} title="No class to mark">
          {classes.isPending ? 'Loading your classes…' : 'Ask your administrator to create classes and assign them to you.'}
        </EmptyState>
      ) : roll.isPending ? (
        <PageLoader label="Loading the class list…" />
      ) : roll.isError ? (
        <Alert tone="error" title="We could not load this roll">
          {roll.error instanceof ApiError ? roll.error.message : 'Please try again.'}
        </Alert>
      ) : roll.data.items.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="No active students in this class">
          Add students to the class first.
        </EmptyState>
      ) : (
        <>
          <Summary summary={roll.data.summary} />
          <RollEditor
            key={`${activeClass}-${date}-${roll.data.summary.recorded}`}
            roll={roll.data}
            onSave={saveRoll}
            saving={save.isPending}
            error={saveError}
          />
        </>
      )}
    </>
  )
}
