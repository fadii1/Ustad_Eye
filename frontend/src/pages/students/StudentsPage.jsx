import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Eye, Pencil, Search, ShieldCheck, Upload, UserPlus, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { BulkImportModal } from '../../components/ui/BulkImportModal'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { StudentStatusBadge } from '../../components/students/StatusBadge'
import { StudentFormModal } from '../../components/students/StudentFormModal'
import { StudentStatusDialog } from '../../components/students/StudentStatusDialog'
import { studentsApi } from '../../api/students'
import { useAllClasses } from '../../hooks/useClasses'
import { useStudents } from '../../hooks/useStudents'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { ApiError } from '../../lib/apiClient'
import { describeImportError, mapWithLimit, normalizeDate } from '../../lib/spreadsheet'
import { todayLocal } from '../../lib/dates'
import { STATUS_OPTIONS } from '../../lib/studentOptions'

const PAGE_SIZE = 20

/** Shared by administrators (canManage) and teachers (read-only, assigned classes). */
export default function StudentsPage({ canManage }) {
  const navigate = useNavigate()
  const [searchText, setSearchText] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const search = useDebouncedValue(searchText.trim(), 300)
  const [formStudent, setFormStudent] = useState(undefined)
  const [importOpen, setImportOpen] = useState(false)
  const [importClassId, setImportClassId] = useState('')
  const [statusTarget, setStatusTarget] = useState(null)
  const queryClient = useQueryClient()

  const classes = useAllClasses()
  const query = useStudents({
    search: search || undefined,
    class_id: classFilter !== 'all' && classFilter !== 'unassigned' ? classFilter : undefined,
    status: status === 'all' ? undefined : status,
    unassigned: classFilter === 'unassigned' ? true : undefined,
    page,
    page_size: PAGE_SIZE,
  })
  const data = query.data
  const filtersActive = Boolean(search) || classFilter !== 'all' || status !== 'all'
  const profilePath = (student) => `/students/${student.id}`

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading students…" />
  } else if (query.isError) {
    body = (
      <Alert
        tone="error"
        title="We could not load the students"
        action={<Button size="sm" variant="secondary" onClick={() => query.refetch()}>Try again</Button>}
      >
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={Search} title="No students match your filters">
        Try a different name, class or status.
      </EmptyState>
    ) : canManage ? (
      <EmptyState
        icon={Users}
        title="No students yet"
        action={<Button icon={UserPlus} onClick={() => setFormStudent(null)}>Add your first student</Button>}
      >
        Add each student and their parent or guardian’s contact details. You can assign a class now or later.
      </EmptyState>
    ) : (
      <EmptyState icon={Users} title="No students in your classes yet">
        Ask your administrator to add students and assign them to the classes you teach.
      </EmptyState>
    )
  } else {
    const actions = (student) => (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Eye} onClick={() => navigate(profilePath(student))} aria-label={`View ${student.full_name}`}>
          View
        </Button>
        {canManage && (
          <>
            <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setFormStudent(student)} aria-label={`Edit ${student.full_name}`}>
              Edit
            </Button>
            <Button size="sm" variant="secondary" icon={ShieldCheck} onClick={() => setStatusTarget(student)} aria-label={`Change status for ${student.full_name}`}>
              Status
            </Button>
          </>
        )}
      </div>
    )

    body = (
      <>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Students</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm text-brand-900">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Student</th>
                <th scope="col" className="px-4 py-3 font-bold">Class</th>
                <th scope="col" className="px-4 py-3 font-bold">Roll no.</th>
                <th scope="col" className="px-4 py-3 font-bold">Status</th>
                <th scope="col" className="px-4 py-3 font-bold">Guardian phone</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((student) => (
                <tr key={student.id} className="border-b border-paper-edge last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    <button type="button" className="text-left underline underline-offset-4" onClick={() => navigate(profilePath(student))}>
                      {student.full_name}
                    </button>
                    <span className="block text-sm font-normal text-ink-muted">{student.gender}</span>
                  </th>
                  <td className="px-4 py-3">{student.class_label ?? <span className="text-ink-muted">Not assigned</span>}</td>
                  <td className="px-4 py-3">{student.roll_number ?? <span className="text-ink-muted">-</span>}</td>
                  <td className="px-4 py-3"><StudentStatusBadge status={student.status} /></td>
                  <td className="px-4 py-3">{student.guardian_phone}</td>
                  <td className="px-4 py-3">{actions(student)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <ul className="space-y-3 md:hidden">
          {data.items.map((student) => (
            <li key={student.id}>
              <Card as="div" className="space-y-3">
                <div>
                  <button type="button" className="text-lg font-bold underline underline-offset-4" onClick={() => navigate(profilePath(student))}>
                    {student.full_name}
                  </button>
                  <p className="text-sm text-ink-muted">
                    {student.class_label ?? 'No class'} · {student.gender}
                    {student.roll_number ? ` · Roll ${student.roll_number}` : ''}
                  </p>
                  <p className="text-sm text-ink-muted">Guardian: {student.guardian_name} ({student.guardian_phone})</p>
                </div>
                <StudentStatusBadge status={student.status} />
                {actions(student)}
              </Card>
            </li>
          ))}
        </ul>
        <Pagination page={data.page} pageSize={data.page_size} total={data.total} noun="students" onPageChange={setPage} disabled={query.isFetching} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Students"
        description={
          canManage
            ? 'Add students, assign them to classes and keep their details up to date.'
            : 'Students in the classes assigned to you.'
        }
        actions={
          canManage && (
            <>
              <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>
                Import CSV / Excel
              </Button>
              <Button icon={UserPlus} onClick={() => setFormStudent(null)}>
                Add student
              </Button>
            </>
          )
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_15rem_12rem]">
        <TextField
          label="Search"
          type="search"
          placeholder="Type a name or roll number"
          value={searchText}
          onChange={(event) => { setSearchText(event.target.value); setPage(1) }}
        />
        <SelectField label="Class" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1) }}>
          <option value="all">All classes</option>
          {canManage && <option value="unassigned">No class assigned</option>}
          {(classes.data?.items ?? []).map((item) => (
            <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>
          ))}
        </SelectField>
        <SelectField label="Status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="all">All statuses</option>
          {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </SelectField>
      </div>

      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>

      {canManage && (
        <>
          <StudentFormModal open={formStudent !== undefined} student={formStudent ?? undefined} onClose={() => setFormStudent(undefined)} />
          <BulkImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            title="Import students from CSV / Excel"
            description="Upload a class roster in CSV or Excel format to add multiple students at once."
            templateFilename="students-template.csv"
            templateHeaders={[
              'full_name',
              'gender',
              'roll_number',
              'guardian_name',
              'guardian_phone',
              'guardian_email',
              'date_of_birth',
              'enrollment_date',
              'class_name',
            ]}
            templateSampleRows={[
              ['Amina Yusuf', 'female', '8A-01', 'Fatima Yusuf', '03001234567', '', '2012-04-10', todayLocal(), 'Grade 8 - A'],
              ['Bilal Ahmed', 'male', '8A-02', 'Nadia Ahmed', '03017654321', '', '2012-07-18', todayLocal(), 'Grade 8 - A'],
            ]}
            requiredColumns={['full_name', 'guardian_name', 'guardian_phone']}
            onImport={async (rows, onProgress) => {
              const classList = classes.data?.items ?? []
              let imported = 0
              const failed = []
              // Several rows in flight at once; each is still its own request so one bad row never blocks the rest.
              await mapWithLimit(rows, 8, async (row) => {
                const fullName = (row.full_name || '').trim()
                const guardianName = (row.guardian_name || '').trim()
                const guardianPhone = (row.guardian_phone || '').trim()
                if (!fullName || !guardianName || !guardianPhone) {
                  failed.push({ row: row._rowNumber, message: 'full_name, guardian_name, and guardian_phone are required.' })
                  return
                }
                const dateOfBirth = normalizeDate(row.date_of_birth)
                const enrollmentDate = normalizeDate(row.enrollment_date)
                if (dateOfBirth === null || enrollmentDate === null) {
                  failed.push({ row: row._rowNumber, message: 'Dates must look like 2012-04-10 or 10/04/2012 (day/month/year).' })
                  return
                }
                const genderRaw = (row.gender || '').trim().toLowerCase()
                const gender = { f: 'female', female: 'female', girl: 'female', m: 'male', male: 'male', boy: 'male' }[genderRaw] ?? 'other'
                let resolvedClassId = importClassId || null
                if (!resolvedClassId && row.class_name) {
                  const needle = row.class_name.trim().toLowerCase()
                  const match = classList.find(
                    (c) => c.label.toLowerCase() === needle || c.name.toLowerCase() === needle,
                  )
                  resolvedClassId = match?.id ?? null
                }
                try {
                  await studentsApi.create({
                    full_name: fullName,
                    gender,
                    date_of_birth: dateOfBirth || null,
                    roll_number: (row.roll_number || '').trim() || null,
                    class_id: resolvedClassId,
                    guardian_name: guardianName,
                    guardian_phone: guardianPhone,
                    guardian_email: (row.guardian_email || '').trim() || null,
                    enrollment_date: enrollmentDate || todayLocal(),
                  })
                  imported += 1
                } catch (err) {
                  failed.push({ row: row._rowNumber, message: describeImportError(err, 'Failed to create student.') })
                }
              }, onProgress)
              failed.sort((a, b) => a.row - b.row)
              if (imported > 0) {
                queryClient.invalidateQueries({ queryKey: ['students'] })
                queryClient.invalidateQueries({ queryKey: ['classes'] })
              }
              return { imported, failed }
            }}
          >
            <SelectField
              label="Assign all imported students to class (optional)"
              value={importClassId}
              onChange={(event) => setImportClassId(event.target.value)}
              hint="Leave on Auto to match each row's class_name column."
            >
              <option value="">Auto (match class_name column or unassigned)</option>
              {(classes.data?.items ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.academic_year}
                </option>
              ))}
            </SelectField>
          </BulkImportModal>
          <StudentStatusDialog student={statusTarget} onClose={() => setStatusTarget(null)} />
        </>
      )}
    </>
  )
}
