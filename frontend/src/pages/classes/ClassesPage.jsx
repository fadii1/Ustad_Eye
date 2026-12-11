import { ChooseClasses } from '../../components/classes/ChooseClasses'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { BookOpen, Edit3, Eye, Trash2, Upload, UserPlus, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { BulkImportModal } from '../../components/ui/BulkImportModal'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { AssignTeachersDialog } from '../../components/classes/AssignTeachersDialog'
import { ClassFormModal } from '../../components/classes/ClassFormModal'
import { classesApi } from '../../api/classes'
import { useClasses, useDeleteClass } from '../../hooks/useClasses'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { currentAcademicYear } from '../../lib/academicYear'
import { ApiError } from '../../lib/apiClient'
import { describeImportError } from '../../lib/spreadsheet'

const PAGE_SIZE = 20

/** `canManage` = administrator; teachers see the same list without edit actions. */
export default function ClassesPage({ canManage }) {
  const navigate = useNavigate()
  const [searchText, setSearchText] = useState('')
  const [year, setYear] = useState('all')
  const [page, setPage] = useState(1)
  const search = useDebouncedValue(searchText.trim(), 300)

  const [formClass, setFormClass] = useState(undefined)
  const [importOpen, setImportOpen] = useState(false)
  const [assignClass, setAssignClass] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [actionError, setActionError] = useState(null)
  const queryClient = useQueryClient()
  const deleteClass = useDeleteClass()

  const query = useClasses({
    search: search || undefined,
    academic_year: year === 'all' ? undefined : year,
    page,
    page_size: PAGE_SIZE,
  })
  const data = query.data
  const filtersActive = Boolean(search) || year !== 'all'

  const years = [...new Set((data?.items ?? []).map((item) => item.academic_year))]
  const openClass = (item) => navigate(canManage ? `/admin/classes/${item.id}` : `/classes/${item.id}`)

  async function confirmDelete() {
    setActionError(null)
    try {
      await deleteClass.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (error) {
      setDeleteTarget(null)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading classes…" />
  } else if (query.isError) {
    body = (
      <Alert tone="error" title="We could not load the classes" action={<Button size="sm" variant="secondary" onClick={() => query.refetch()}>Try again</Button>}>
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={BookOpen} title="No classes match your filters">
        Try a different search or academic year.
      </EmptyState>
    ) : canManage ? (
      <EmptyState
        icon={BookOpen}
        title="No classes yet"
        action={<Button icon={UserPlus} onClick={() => setFormClass(null)}>Add your first class</Button>}
      >
        Add each class or section, then assign its teachers and students.
      </EmptyState>
    ) : (
      <EmptyState icon={BookOpen} title="No classes assigned to you yet">
        Choose the classes you teach above, or ask your administrator to assign them.
      </EmptyState>
    )
  } else {
    const rowActions = (item) => (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Eye} onClick={() => openClass(item)} aria-label={`View ${item.label}`}>
          View
        </Button>
        {canManage && (
          <>
            <Button size="sm" variant="secondary" icon={Edit3} onClick={() => setFormClass(item)} aria-label={`Edit ${item.label}`}>
              Edit
            </Button>
            <Button size="sm" variant="secondary" icon={Users} onClick={() => setAssignClass(item)} aria-label={`Assign teachers to ${item.label}`}>
              Teachers
            </Button>
            <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setDeleteTarget(item)} aria-label={`Delete ${item.label}`}>
              Delete
            </Button>
          </>
        )}
      </div>
    )

    body = (
      <>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Classes</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm text-brand-900">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Class</th>
                <th scope="col" className="px-4 py-3 font-bold">Academic year</th>
                <th scope="col" className="px-4 py-3 font-bold">Teachers</th>
                <th scope="col" className="px-4 py-3 font-bold">Students</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id} className="border-b border-paper-edge last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    <button type="button" className="text-left underline underline-offset-4" onClick={() => openClass(item)}>
                      {item.label}
                    </button>
                  </th>
                  <td className="px-4 py-3">{item.academic_year}</td>
                  <td className="px-4 py-3">
                    {item.teachers.length ? item.teachers.map((t) => t.full_name).join(', ') : <span className="text-ink-muted">None assigned</span>}
                  </td>
                  <td className="px-4 py-3">{item.student_count}</td>
                  <td className="px-4 py-3">{rowActions(item)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <ul className="space-y-3 md:hidden">
          {data.items.map((item) => (
            <li key={item.id}>
              <Card as="div" className="space-y-3">
                <div>
                  <button type="button" className="text-lg font-bold underline underline-offset-4" onClick={() => openClass(item)}>
                    {item.label}
                  </button>
                  <p className="text-sm text-ink-muted">
                    {item.academic_year} · {item.student_count} {item.student_count === 1 ? 'student' : 'students'}
                  </p>
                  <p className="text-sm text-ink-muted">
                    Teachers: {item.teachers.length ? item.teachers.map((t) => t.full_name).join(', ') : 'none assigned'}
                  </p>
                </div>
                {rowActions(item)}
              </Card>
            </li>
          ))}
        </ul>
        <Pagination page={data.page} pageSize={data.page_size} total={data.total} noun="classes" onPageChange={setPage} disabled={query.isFetching} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={canManage ? 'Classes' : 'My classes'}
        description={
          canManage
            ? 'Add each class and section, assign its teachers, and manage its student list.'
            : 'Choose the classes you teach, then mark their attendance, scores and fees.'
        }
        actions={
          canManage && (
            <>
              <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>
                Import CSV / Excel
              </Button>
              <Button onClick={() => setFormClass(null)}>Add class</Button>
            </>
          )
        }
      />

      {!canManage && <ChooseClasses />}

      {actionError && <div className="mb-4"><Alert tone="error">{actionError}</Alert></div>}

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <TextField
          label="Search"
          type="search"
          placeholder="Type a class name or section"
          value={searchText}
          onChange={(event) => { setSearchText(event.target.value); setPage(1) }}
        />
        <SelectField label="Academic year" value={year} onChange={(event) => { setYear(event.target.value); setPage(1) }}>
          <option value="all">All years</option>
          {years.map((value) => <option key={value} value={value}>{value}</option>)}
        </SelectField>
      </div>

      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>

      {canManage && (
        <>
          <ClassFormModal open={formClass !== undefined} classItem={formClass ?? undefined} onClose={() => setFormClass(undefined)} />
          <BulkImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            title="Import classes from CSV / Excel"
            description="Upload a spreadsheet to create multiple classes and sections at once."
            templateFilename="classes-template.csv"
            templateHeaders={['name', 'section', 'academic_year']}
            templateSampleRows={[
              ['Grade 8', 'A', currentAcademicYear()],
              ['Grade 8', 'B', currentAcademicYear()],
            ]}
            requiredColumns={['name']}
            onImport={async (rows) => {
              let imported = 0
              const failed = []
              for (const row of rows) {
                const name = (row.name || '').trim()
                if (!name) {
                  failed.push({ row: row._rowNumber, message: 'Missing class name.' })
                  continue
                }
                try {
                  await classesApi.create({
                    name,
                    section: (row.section || '').trim() || null,
                    academic_year: (row.academic_year || '').trim() || currentAcademicYear(),
                  })
                  imported += 1
                } catch (err) {
                  failed.push({ row: row._rowNumber, message: describeImportError(err, 'Failed to create class.') })
                }
              }
              if (imported > 0) queryClient.invalidateQueries({ queryKey: ['classes'] })
              return { imported, failed }
            }}
          />
          <AssignTeachersDialog classItem={assignClass} onClose={() => setAssignClass(null)} />
          <ConfirmDialog
            open={Boolean(deleteTarget)}
            tone="danger"
            title={`Delete ${deleteTarget?.label}?`}
            confirmLabel="Delete class"
            loading={deleteClass.isPending}
            onConfirm={confirmDelete}
            onCancel={() => setDeleteTarget(null)}
          >
            The students stay in the system but are removed from this class. This cannot be undone.
          </ConfirmDialog>
        </>
      )}
    </>
  )
}
