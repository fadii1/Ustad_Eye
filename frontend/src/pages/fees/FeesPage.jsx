import { useState } from 'react'
import { CalendarPlus, CircleDollarSign, Pencil, Plus, Trash2 } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { BulkFeeModal } from '../../components/fees/BulkFeeModal'
import { FeeFormModal } from '../../components/fees/FeeFormModal'
import { useAuth } from '../../context/authContext'
import { useAllClasses } from '../../hooks/useClasses'
import { useDeleteFee, useFees } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { FeeStatusBadge } from '../../lib/feeStatusBadge'
import { FEE_STATUS_OPTIONS, formatMoney, monthInputValue } from '../../lib/records'

const PAGE_SIZE = 20

export default function FeesPage() {
  const { profile } = useAuth()
  const canDelete = profile.role === 'admin'
  const [classFilter, setClassFilter] = useState('all')
  const [status, setStatus] = useState('all')
  const [month, setMonth] = useState('')
  const [page, setPage] = useState(1)
  const [formRecord, setFormRecord] = useState(undefined)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [actionError, setActionError] = useState(null)

  const classes = useAllClasses()
  const deleteFee = useDeleteFee()
  const query = useFees({
    class_id: classFilter === 'all' ? undefined : classFilter,
    status: status === 'all' ? undefined : status,
    fee_month: month ? `${month}-01` : undefined,
    page,
    page_size: PAGE_SIZE,
  })
  const data = query.data
  const filtersActive = classFilter !== 'all' || status !== 'all' || Boolean(month)

  async function confirmDelete() {
    setActionError(null)
    try {
      await deleteFee.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (error) {
      setDeleteTarget(null)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading fees…" />
  } else if (query.isError) {
    body = (
      <Alert tone="error" title="We could not load the fees" action={<Button size="sm" variant="secondary" onClick={() => query.refetch()}>Try again</Button>}>
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={CircleDollarSign} title="No fee records match your filters">Try another month, class or status.</EmptyState>
    ) : (
      <EmptyState
        icon={CircleDollarSign}
        title="No fee records yet"
        action={<Button icon={CalendarPlus} onClick={() => setBulkOpen(true)}>Generate for a class</Button>}
      >
        Create a monthly fee for a whole class, or add one fee for a single student.
      </EmptyState>
    )
  } else {
    const actions = (fee) => (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setFormRecord(fee)} aria-label={`Edit fee for ${fee.student_name}`}>
          Edit
        </Button>
        {canDelete && (
          <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setDeleteTarget(fee)} aria-label={`Delete fee for ${fee.student_name}`}>
            Delete
          </Button>
        )}
      </div>
    )
    body = (
      <>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Fee records</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Student</th>
                <th scope="col" className="px-4 py-3 font-bold">Month</th>
                <th scope="col" className="px-4 py-3 font-bold">Due / paid</th>
                <th scope="col" className="px-4 py-3 font-bold">Balance</th>
                <th scope="col" className="px-4 py-3 font-bold">Due date</th>
                <th scope="col" className="px-4 py-3 font-bold">Status</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((fee) => (
                <tr key={fee.id} className="border-b border-paper-edge last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    {fee.student_name}
                    <span className="block text-sm font-normal text-ink-muted">{fee.class_label ?? 'No class'}</span>
                  </th>
                  <td className="px-4 py-3">{monthInputValue(fee.fee_month)}</td>
                  <td className="px-4 py-3">{formatMoney(fee.amount_due)} / {formatMoney(fee.amount_paid)}</td>
                  <td className="px-4 py-3">{formatMoney(fee.balance)}</td>
                  <td className="px-4 py-3">{fee.due_date}</td>
                  <td className="px-4 py-3"><FeeStatusBadge status={fee.status} /></td>
                  <td className="px-4 py-3">{actions(fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <ul className="space-y-3 md:hidden">
          {data.items.map((fee) => (
            <li key={fee.id}>
              <Card as="div" className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{fee.student_name}</p>
                    <p className="text-sm text-ink-muted">{monthInputValue(fee.fee_month)} · {fee.class_label ?? 'No class'}</p>
                  </div>
                  <FeeStatusBadge status={fee.status} />
                </div>
                <p className="text-sm">
                  Due {formatMoney(fee.amount_due)} · Paid {formatMoney(fee.amount_paid)} · Balance {formatMoney(fee.balance)}
                </p>
                <p className="text-sm text-ink-muted">Due date: {fee.due_date}</p>
                {actions(fee)}
              </Card>
            </li>
          ))}
        </ul>
        <Pagination page={data.page} pageSize={data.page_size} total={data.total} noun="fees" onPageChange={setPage} disabled={query.isFetching} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Fees"
        description="Track paid, pending and overdue fees. Status updates automatically from payments and due dates."
        actions={
          <>
            <Button variant="secondary" icon={CalendarPlus} onClick={() => setBulkOpen(true)}>Generate for a class</Button>
            <Button icon={Plus} onClick={() => setFormRecord(null)}>Add fee</Button>
          </>
        }
      />
      {actionError && <div className="mb-4"><Alert tone="error">{actionError}</Alert></div>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SelectField label="Class" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1) }}>
          <option value="all">All classes</option>
          {(classes.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>)}
        </SelectField>
        <SelectField label="Status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
          <option value="all">All statuses</option>
          {FEE_STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </SelectField>
        <TextField label="Month" type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1) }} />
      </div>
      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>
      <FeeFormModal open={formRecord !== undefined} record={formRecord ?? undefined} onClose={() => setFormRecord(undefined)} />
      <BulkFeeModal open={bulkOpen} onClose={() => setBulkOpen(false)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        tone="danger"
        title={`Delete fee for ${deleteTarget?.student_name}?`}
        confirmLabel="Delete fee"
        loading={deleteFee.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      >
        This permanently removes this fee record. This cannot be undone.
      </ConfirmDialog>
    </>
  )
}
