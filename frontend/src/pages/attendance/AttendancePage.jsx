import { Link } from 'react-router-dom'
import { useAuth } from '../../context/authContext'
import { useMemo, useState } from 'react'
import { CalendarCheck, CheckCheck, Save, Upload } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { BulkImportModal } from '../../components/ui/BulkImportModal'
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
                  <fieldset className="flex w-max">
                    <legend className="sr-only">Attendance for {item.full_name}</legend>
                    {ATTENDANCE_OPTIONS.map((option, index) => (
                      <label key={option.value} className="relative">
                        <input
                          type="radio"
                          name={`status-${item.student_id}`}
                          value={option.value}
                          checked={entries[item.student_id].status === option.value}
                          onChange={() => update(item.student_id, 'status', option.value)}
                          className="peer sr-only"
                        />
                        <span
                          className={`flex min-h-10 min-w-20 cursor-pointer items-center justify-center border border-paper-edge bg-white px-3 text-sm font-semibold text-ink-muted transition-colors hover:bg-paper peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-saffron-500 ${index > 0 ? '-ml-px' : ''} ${STATUS_TONE[option.value]}`}
                        >
                          {option.label}
                        </span>
                      </label>
                    ))}
                  </fieldset>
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

// Checked colours follow the risk palette: present calm, absent loud, late a warning, excused neutral.
const STATUS_TONE = {
  present: 'peer-checked:relative peer-checked:z-10 peer-checked:border-risk-low peer-checked:bg-risk-low peer-checked:text-white',
  absent: 'peer-checked:relative peer-checked:z-10 peer-checked:border-risk-high peer-checked:bg-risk-high peer-checked:text-white',
  late: 'peer-checked:relative peer-checked:z-10 peer-checked:border-risk-medium peer-checked:bg-risk-medium-bg peer-checked:text-risk-medium',
  excused: 'peer-checked:relative peer-checked:z-10 peer-checked:border-brand-700 peer-checked:bg-brand-50 peer-checked:text-brand-900',
}

export default function AttendancePage() {
  const { profile } = useAuth()
  const classes = useAllClasses()
  const [classId, setClassId] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [importOpen, setImportOpen] = useState(false)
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
        actions={
          activeClass && (
            <Button
              variant="secondary"
              icon={Upload}
              onClick={() => setImportOpen(true)}
              disabled={!(roll.data?.items?.length > 0)}
              title={roll.data?.items?.length > 0 ? undefined : 'Add students to this class before importing attendance.'}
            >
              Import CSV / Excel
            </Button>
          )
        }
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
        <EmptyState
          icon={CalendarCheck}
          title="No class to mark"
          action={
            profile?.role === 'teacher' && !classes.isPending ? (
              <Link to="/teacher/classes" className="font-semibold text-brand-700 underline underline-offset-4">Choose your classes</Link>
            ) : null
          }
        >
          {classes.isPending
            ? 'Loading your classes…'
            : profile?.role === 'teacher'
              ? 'Pick the classes you teach on My classes, then come back to mark attendance.'
              : 'Create a class first, then come back to mark attendance.'}
        </EmptyState>
      ) : roll.isPending ? (
        <PageLoader label="Loading the class list…" />
      ) : roll.isError ? (
        <Alert tone="error" title="We could not load this roll">
          {roll.error instanceof ApiError ? roll.error.message : 'Please try again.'}
        </Alert>
      ) : roll.data.items.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No active students in this class"
          action={
            profile?.role === 'admin' ? (
              <Link to="/admin/students" className="font-semibold text-brand-700 underline underline-offset-4">
                Go to Students
              </Link>
            ) : null
          }
        >
          Attendance, including CSV import, needs students in this class. Add or import students on the Students page and
          choose this class for them, then come back.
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
          <BulkImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            title="Import class attendance from CSV / Excel"
            description={`Upload attendance for the selected class on ${date}. Match students by roll_number or student_name.`}
            templateFilename={`attendance-${date}.csv`}
            templateHeaders={['roll_number', 'student_name', 'status', 'remarks']}
            templateSampleRows={roll.data.items.slice(0, 3).map((item) => [
              item.roll_number || '',
              item.student_name,
              item.status || 'present',
              item.remarks || '',
            ])}
            requiredColumns={['roll_number|student_name', 'status']}
            onImport={async (rows) => {
              const items = roll.data.items
              const entryMap = new Map(
                items.map((item) => [
                  item.student_id,
                  { student_id: item.student_id, status: item.status ?? 'present', remarks: item.remarks || null },
                ]),
              )
              let imported = 0
              const failed = []
              for (const row of rows) {
                const rollNo = (row.roll_number || '').trim().toLowerCase()
                const name = (row.student_name || '').trim().toLowerCase()
                const student = items.find(
                  (s) =>
                    (rollNo && (s.roll_number || '').trim().toLowerCase() === rollNo) ||
                    (name && s.student_name.trim().toLowerCase() === name),
                )
                if (!student) {
                  failed.push({ row: row._rowNumber, message: 'Student not found in this class.' })
                  continue
                }
                const statusVal = (row.status || '').trim().toLowerCase()
                if (!['present', 'absent', 'late', 'excused'].includes(statusVal)) {
                  failed.push({ row: row._rowNumber, message: 'status must be present, absent, late, or excused.' })
                  continue
                }
                entryMap.set(student.student_id, {
                  student_id: student.student_id,
                  status: statusVal,
                  remarks: (row.remarks || '').trim() || null,
                })
                imported += 1
              }
              if (imported > 0) {
                await save.mutateAsync({
                  class_id: activeClass,
                  attendance_date: date,
                  entries: [...entryMap.values()],
                })
              }
              return { imported, failed }
            }}
          />
        </>
      )}
    </>
  )
}
