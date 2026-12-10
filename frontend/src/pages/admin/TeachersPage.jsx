import { useState } from 'react'
import { Ban, CheckCircle2, KeyRound, Pencil, RotateCcw, Search, UserPlus, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { CredentialsDialog } from '../../components/teachers/CredentialsDialog'
import { ResetPasswordDialog } from '../../components/teachers/ResetPasswordDialog'
import { TeacherFormModal } from '../../components/teachers/TeacherFormModal'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useTeachers, useUpdateTeacher } from '../../hooks/useTeachers'
import { ApiError } from '../../lib/apiClient'

const PAGE_SIZE = 20

function StatusBadges({ teacher }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {teacher.is_active ? (
        <Badge tone="success" icon={CheckCircle2}>
          Active
        </Badge>
      ) : (
        <Badge tone="neutral" icon={Ban}>
          Deactivated
        </Badge>
      )}
      {teacher.is_active && teacher.must_change_password && <Badge tone="info">Has not signed in yet</Badge>}
    </div>
  )
}

function RowActions({ teacher, onEdit, onReset, onToggle }) {
  const name = teacher.full_name
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" icon={Pencil} onClick={() => onEdit(teacher)} aria-label={`Edit ${name}`}>
        Edit
      </Button>
      {teacher.is_active && (
        <Button size="sm" variant="secondary" icon={KeyRound} onClick={() => onReset(teacher)} aria-label={`Reset password for ${name}`}>
          Reset password
        </Button>
      )}
      <Button
        size="sm"
        variant="secondary"
        icon={teacher.is_active ? Ban : RotateCcw}
        onClick={() => onToggle(teacher)}
        aria-label={`${teacher.is_active ? 'Deactivate' : 'Reactivate'} ${name}`}
      >
        {teacher.is_active ? 'Deactivate' : 'Reactivate'}
      </Button>
    </div>
  )
}

export default function TeachersPage() {
  const [searchText, setSearchText] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)
  const search = useDebouncedValue(searchText.trim(), 300)

  const [formTeacher, setFormTeacher] = useState(undefined) // undefined = closed, null = new, object = edit
  const [resetTarget, setResetTarget] = useState(null)
  const [toggleTarget, setToggleTarget] = useState(null)
  const [credentials, setCredentials] = useState(null)
  const [actionError, setActionError] = useState(null)

  const update = useUpdateTeacher()
  const query = useTeachers({
    search: search || undefined,
    is_active: status === 'all' ? undefined : status === 'active',
    page,
    page_size: PAGE_SIZE,
  })

  const filtersActive = Boolean(search) || status !== 'all'
  const data = query.data

  async function confirmToggle() {
    setActionError(null)
    try {
      await update.mutateAsync({ id: toggleTarget.id, is_active: !toggleTarget.is_active })
      setToggleTarget(null)
    } catch (error) {
      setToggleTarget(null)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading teachers…" />
  } else if (query.isError) {
    body = (
      <Alert
        tone="error"
        title="We could not load the teachers"
        action={
          <Button size="sm" variant="secondary" onClick={() => query.refetch()}>
            Try again
          </Button>
        }
      >
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={Search} title="No teachers match your search">
        Try a different name or email, or clear the filters.
      </EmptyState>
    ) : (
      <EmptyState
        icon={Users}
        title="No teachers yet"
        action={
          <Button icon={UserPlus} onClick={() => setFormTeacher(null)}>
            Add your first teacher
          </Button>
        }
      >
        Create an account for each teacher so they can sign in and record attendance, scores and fees.
      </EmptyState>
    )
  } else {
    const callbacks = { onEdit: setFormTeacher, onReset: setResetTarget, onToggle: setToggleTarget }
    body = (
      <>
        {/* Wide screens: table */}
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Teachers in your school</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm text-brand-900">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Teacher</th>
                <th scope="col" className="px-4 py-3 font-bold">Phone</th>
                <th scope="col" className="px-4 py-3 font-bold">Status</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((teacher) => (
                <tr key={teacher.id} className="border-b border-paper-edge last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    {teacher.full_name}
                    <span className="block text-sm font-normal text-ink-muted">{teacher.email}</span>
                  </th>
                  <td className="px-4 py-3">{teacher.phone ?? <span className="text-ink-muted">Not given</span>}</td>
                  <td className="px-4 py-3">
                    <StatusBadges teacher={teacher} />
                  </td>
                  <td className="px-4 py-3">
                    <RowActions teacher={teacher} {...callbacks} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* Phones: one card per teacher */}
        <ul className="space-y-3 md:hidden">
          {data.items.map((teacher) => (
            <li key={teacher.id}>
              <Card as="div" className="space-y-3">
                <div>
                  <p className="font-bold">{teacher.full_name}</p>
                  <p className="break-all text-sm text-ink-muted">{teacher.email}</p>
                  <p className="text-sm text-ink-muted">{teacher.phone ?? 'No phone number'}</p>
                </div>
                <StatusBadges teacher={teacher} />
                <RowActions teacher={teacher} {...callbacks} />
              </Card>
            </li>
          ))}
        </ul>

        <Pagination page={data.page} pageSize={data.page_size} total={data.total} noun="teachers" onPageChange={setPage} disabled={query.isFetching} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Teachers"
        description="Create and manage the accounts teachers use to sign in."
        actions={
          <Button icon={UserPlus} onClick={() => setFormTeacher(null)}>
            Add teacher
          </Button>
        }
      />

      {actionError && (
        <div className="mb-4">
          <Alert tone="error">{actionError}</Alert>
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
        <TextField
          label="Search"
          type="search"
          placeholder="Type a name or email"
          value={searchText}
          onChange={(event) => {
            setSearchText(event.target.value)
            setPage(1)
          }}
        />
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value)
            setPage(1)
          }}
        >
          <option value="all">All teachers</option>
          <option value="active">Active only</option>
          <option value="inactive">Deactivated only</option>
        </SelectField>
      </div>

      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>

      <TeacherFormModal
        open={formTeacher !== undefined}
        teacher={formTeacher ?? undefined}
        onClose={() => setFormTeacher(undefined)}
        onCreated={(created) => {
          setFormTeacher(undefined)
          setCredentials({
            kind: 'created',
            teacher: created,
            mode: created.temporary_password ? 'temporary_password' : 'invite',
            temporaryPassword: created.temporary_password,
          })
        }}
      />

      <ResetPasswordDialog
        teacher={resetTarget}
        onClose={() => setResetTarget(null)}
        onDone={(result) => {
          setResetTarget(null)
          setCredentials(result)
        }}
      />

      <CredentialsDialog result={credentials} onDone={() => setCredentials(null)} />

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        tone={toggleTarget?.is_active ? 'danger' : 'primary'}
        title={toggleTarget?.is_active ? `Deactivate ${toggleTarget?.full_name}?` : `Reactivate ${toggleTarget?.full_name}?`}
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        loading={update.isPending}
        onConfirm={confirmToggle}
        onCancel={() => setToggleTarget(null)}
      >
        {toggleTarget?.is_active
          ? 'They will be signed out and will not be able to sign in again. Their records are kept, and you can reactivate the account at any time.'
          : 'They will be able to sign in again with their current password.'}
      </ConfirmDialog>
    </>
  )
}
