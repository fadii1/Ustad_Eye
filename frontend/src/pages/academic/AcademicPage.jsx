import { useState } from 'react'
import { BookOpen, Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { AcademicFormModal } from '../../components/academic/AcademicFormModal'
import { BulkAcademicModal } from '../../components/academic/BulkAcademicModal'
import { useAuth } from '../../context/authContext'
import { useAllClasses } from '../../hooks/useClasses'
import { useAcademicRecords, useDeleteAcademic } from '../../hooks/useAcademicData'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { ApiError } from '../../lib/apiClient'
import { ASSESSMENT_OPTIONS } from '../../lib/records'

const PAGE_SIZE = 20

export default function AcademicPage() {
  const { profile } = useAuth()
  const canDelete = profile.role === 'admin'
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [type, setType] = useState('all')
  const [page, setPage] = useState(1)
  const [formRecord, setFormRecord] = useState(undefined)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [actionError, setActionError] = useState(null)

  const debouncedSearch = useDebouncedValue(search.trim(), 300)
  const classes = useAllClasses()
  const deleteRecord = useDeleteAcademic()
  const query = useAcademicRecords({
    search: debouncedSearch || undefined,
    class_id: classFilter === 'all' ? undefined : classFilter,
    assessment_type: type === 'all' ? undefined : type,
    page,
    page_size: PAGE_SIZE,
  })
  const data = query.data
  const filtersActive = Boolean(debouncedSearch) || classFilter !== 'all' || type !== 'all'

  async function confirmDelete() {
    setActionError(null)
    try {
      await deleteRecord.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (error) {
      setDeleteTarget(null)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading scores…" />
  } else if (query.isError) {
    body = (
      <Alert tone="error" title="We could not load the scores" action={<Button size="sm" variant="secondary" onClick={() => query.refetch()}>Try again</Button>}>
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={Search} title="No scores match your filters">Try a different subject, class or type.</EmptyState>
    ) : (
      <EmptyState
        icon={BookOpen}
        title="No quiz or test scores yet"
        action={<Button icon={Plus} onClick={() => setFormRecord(null)}>Add the first score</Button>}
      >
        Record scores so you can see how each student is doing over time.
      </EmptyState>
    )
  } else {
    const actions = (record) => (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setFormRecord(record)} aria-label={`Edit ${record.title} for ${record.student_name}`}>
          Edit
        </Button>
        {canDelete && (
          <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setDeleteTarget(record)} aria-label={`Delete ${record.title} for ${record.student_name}`}>
            Delete
          </Button>
        )}
      </div>
    )
    body = (
      <>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Quiz and test scores</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Student</th>
                <th scope="col" className="px-4 py-3 font-bold">Assessment</th>
                <th scope="col" className="px-4 py-3 font-bold">Date</th>
                <th scope="col" className="px-4 py-3 font-bold">Score</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((record) => (
                <tr key={record.id} className="border-b border-paper-edge last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    {record.student_name}
                    <span className="block text-sm font-normal text-ink-muted">{record.class_label ?? 'No class'}</span>
                  </th>
                  <td className="px-4 py-3">
                    {record.title}
                    <span className="block text-sm text-ink-muted">{record.subject} · {record.assessment_type === 'quiz' ? 'Quiz' : 'Test'}</span>
                  </td>
                  <td className="px-4 py-3">{record.assessed_on}</td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{record.score} / {record.max_score}</span>
                    <span className="block text-sm text-ink-muted">{record.percentage}%</span>
                  </td>
                  <td className="px-4 py-3">{actions(record)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <ul className="space-y-3 md:hidden">
          {data.items.map((record) => (
            <li key={record.id}>
              <Card as="div" className="space-y-2">
                <p className="font-bold">{record.student_name}</p>
                <p className="text-sm text-ink-muted">
                  {record.title} · {record.subject} · {record.percentage}% ({record.score}/{record.max_score})
                </p>
                <p className="text-sm text-ink-muted">{record.assessed_on}</p>
                {actions(record)}
              </Card>
            </li>
          ))}
        </ul>
        <Pagination page={data.page} pageSize={data.page_size} total={data.total} noun="scores" onPageChange={setPage} disabled={query.isFetching} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Quiz and test scores"
        description="Record results for individuals, or enter a whole class at once."
        actions={
          <>
            <Button variant="secondary" icon={Users} onClick={() => setBulkOpen(true)}>Class entry</Button>
            <Button icon={Plus} onClick={() => setFormRecord(null)}>Add score</Button>
          </>
        }
      />
      {actionError && <div className="mb-4"><Alert tone="error">{actionError}</Alert></div>}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_15rem_12rem]">
        <TextField label="Search" type="search" placeholder="Subject or title" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <SelectField label="Class" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1) }}>
          <option value="all">All classes</option>
          {(classes.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>)}
        </SelectField>
        <SelectField label="Type" value={type} onChange={(event) => { setType(event.target.value); setPage(1) }}>
          <option value="all">Quizzes and tests</option>
          {ASSESSMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </SelectField>
      </div>
      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>
      <AcademicFormModal open={formRecord !== undefined} record={formRecord ?? undefined} onClose={() => setFormRecord(undefined)} />
      <BulkAcademicModal open={bulkOpen} onClose={() => setBulkOpen(false)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        tone="danger"
        title={`Delete ${deleteTarget?.title}?`}
        confirmLabel="Delete score"
        loading={deleteRecord.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      >
        This removes the score for {deleteTarget?.student_name}. This cannot be undone.
      </ConfirmDialog>
    </>
  )
}
