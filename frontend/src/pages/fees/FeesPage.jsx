import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, CircleDollarSign, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { BulkImportModal } from '../../components/ui/BulkImportModal'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { BulkFeeModal } from '../../components/fees/BulkFeeModal'
import { FeeFormModal } from '../../components/fees/FeeFormModal'
import { feesApi } from '../../api/records'
import { studentsApi } from '../../api/students'
import { useAuth } from '../../context/authContext'
import { useAllClasses } from '../../hooks/useClasses'
import { useDeleteFee, useFees } from '../../hooks/useAcademicData'
import { ApiError } from '../../lib/apiClient'
import { describeImportError, mapWithLimit, normalizeDate, normalizeMonth } from '../../lib/spreadsheet'
import { todayLocal } from '../../lib/dates'
import { FeeStatusBadge } from '../../lib/feeStatusBadge'
import { FEE_STATUS_OPTIONS, formatMoney, monthInputValue } from '../../lib/records'

const PAGE_SIZE = 20

const monthFormat = new Intl.DateTimeFormat('en-PK', { month: 'short', year: 'numeric' })
const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric' })
// API dates are YYYY-MM-DD; build them in local time so the day never shifts.
const toDate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(y, m - 1, d || 1)
}
const monthLabel = (iso) => (iso ? monthFormat.format(toDate(iso)) : '')
const dateLabel = (iso) => (iso ? dateFormat.format(toDate(iso)) : '')

/** How much of the fee is paid, as a thin bar. */
function PaidBar({ paid, due }) {
  const share = Number(due) > 0 ? Math.min(1, Number(paid) / Number(due)) : 1
  return (
    <span aria-hidden="true" className="mt-1.5 ml-auto block h-1 w-20 bg-paper-edge">
      <span className={`block h-full ${share >= 1 ? 'bg-risk-low' : 'bg-saffron-500'}`} style={{ width: `${share * 100}%` }} />
    </span>
  )
}

export default function FeesPage() {
  const { profile } = useAuth()
  const canDelete = profile.role === 'admin'
  const [classFilter, setClassFilter] = useState('all')
  const [status, setStatus] = useState('all')
  const [month, setMonth] = useState('')
  const [page, setPage] = useState(1)
  const [formRecord, setFormRecord] = useState(undefined)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [importClassId, setImportClassId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [actionError, setActionError] = useState(null)
  const queryClient = useQueryClient()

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
      <div className="flex justify-end gap-2">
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
            <thead className="bg-paper text-sm text-ink-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Student</th>
                <th scope="col" className="px-4 py-3 font-semibold">Month</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Due</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Paid</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Balance</th>
                <th scope="col" className="px-4 py-3 font-semibold">Due date</th>
                <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((fee) => (
                <tr key={fee.id} className={`border-t border-paper-edge transition-colors hover:bg-paper/60 ${fee.status === 'overdue' ? 'bg-risk-high-bg/40' : ''}`}>
                  <th scope="row" className="px-4 py-3 font-semibold text-brand-900">
                    {fee.student_name}
                    <span className="block text-sm font-normal text-ink-muted">{fee.class_label ?? 'No class'}</span>
                  </th>
                  <td className="px-4 py-3 whitespace-nowrap">{monthLabel(fee.fee_month)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatMoney(fee.amount_due)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatMoney(fee.amount_paid)}
                    <PaidBar paid={fee.amount_paid} due={fee.amount_due} />
                  </td>
                  <td className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${Number(fee.balance) > 0 ? (fee.status === 'overdue' ? 'text-risk-high' : 'text-ink') : 'text-ink-muted'}`}>
                    {formatMoney(fee.balance)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-muted">{dateLabel(fee.due_date)}</td>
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
                    <p className="text-sm text-ink-muted">{monthLabel(fee.fee_month)}, {fee.class_label ?? 'No class'}</p>
                  </div>
                  <FeeStatusBadge status={fee.status} />
                </div>
                <dl className="grid grid-cols-3 gap-2 border-t border-paper-edge pt-2 text-sm">
                  <div><dt className="text-ink-muted">Due</dt><dd className="font-mono tabular-nums">{formatMoney(fee.amount_due)}</dd></div>
                  <div><dt className="text-ink-muted">Paid</dt><dd className="font-mono tabular-nums">{formatMoney(fee.amount_paid)}</dd></div>
                  <div><dt className="text-ink-muted">Balance</dt><dd className={`font-mono font-semibold tabular-nums ${fee.status === 'overdue' ? 'text-risk-high' : ''}`}>{formatMoney(fee.balance)}</dd></div>
                </dl>
                <PaidBar paid={fee.amount_paid} due={fee.amount_due} />
                <p className="text-sm text-ink-muted">Due {dateLabel(fee.due_date)}</p>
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
            <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>Import CSV / Excel</Button>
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
        <fieldset>
          <legend className="mb-1.5 font-semibold">Status</legend>
          <div className="flex">
            {[{ value: 'all', label: 'All' }, ...FEE_STATUS_OPTIONS].map((option, index) => (
              <label key={option.value} className="flex-1">
                <input
                  type="radio"
                  name="fee-status"
                  value={option.value}
                  checked={status === option.value}
                  onChange={() => { setStatus(option.value); setPage(1) }}
                  className="peer sr-only"
                />
                <span className={`flex min-h-11 cursor-pointer items-center justify-center border border-brand-300 bg-white px-2 text-sm font-semibold text-ink-muted transition-colors hover:bg-paper peer-checked:relative peer-checked:z-10 peer-checked:border-brand-800 peer-checked:bg-brand-800 peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-saffron-500 ${index > 0 ? '-ml-px' : ''}`}>
                  {option.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <TextField label="Month" type="month" value={month} onChange={(event) => { setMonth(event.target.value); setPage(1) }} />
      </div>
      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>
      <FeeFormModal open={formRecord !== undefined} record={formRecord ?? undefined} onClose={() => setFormRecord(undefined)} />
      <BulkFeeModal open={bulkOpen} onClose={() => setBulkOpen(false)} />
      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import fees from CSV / Excel"
        description="Select a class and upload monthly fee records. Students are matched by roll_number or student_name."
        templateFilename="fees-template.csv"
        templateHeaders={['roll_number', 'student_name', 'fee_month', 'amount_due', 'amount_paid', 'due_date']}
        templateSampleRows={[
          ['8A-01', 'Amina Yusuf', monthInputValue(todayLocal()), '5000', '5000', todayLocal()],
          ['8A-02', 'Bilal Ahmed', monthInputValue(todayLocal()), '5000', '0', todayLocal()],
        ]}
        requiredColumns={['roll_number|student_name', 'fee_month', 'amount_due']}
        onImport={async (rows, onProgress) => {
          if (!importClassId) {
            throw new Error('Please select a class first.')
          }
          const studentList = await studentsApi.listAll({ class_id: importClassId, status: 'active' })
          let imported = 0
          const failed = []
          await mapWithLimit(rows, 8, async (row) => {
            const rollNo = (row.roll_number || '').trim().toLowerCase()
            const name = (row.student_name || '').trim().toLowerCase()
            const student = studentList.find(
              (s) =>
                (rollNo && (s.roll_number || '').trim().toLowerCase() === rollNo) ||
                (name && s.full_name.trim().toLowerCase() === name),
            )
            if (!student) {
              failed.push({ row: row._rowNumber, message: 'Student not found in selected class.' })
              return
            }
            const feeMonth = normalizeMonth(row.fee_month)
            const dueDate = normalizeDate(row.due_date)
            if (dueDate === null) {
              failed.push({ row: row._rowNumber, message: 'due_date must look like 2026-12-10 or 10/12/2026 (day/month/year).' })
              return
            }
            const amountDue = Number(row.amount_due)
            const amountPaid = row.amount_paid === '' || row.amount_paid === undefined ? 0 : Number(row.amount_paid)
            if (!feeMonth || Number.isNaN(amountDue) || Number.isNaN(amountPaid) || amountDue < 0 || amountPaid < 0 || amountPaid > amountDue) {
              failed.push({ row: row._rowNumber, message: 'Check fee_month (like 2026-12), amount_due, and amount_paid (paid cannot be more than due).' })
              return
            }
            try {
              await feesApi.create({
                student_id: student.id,
                fee_month: feeMonth,
                amount_due: amountDue,
                amount_paid: amountPaid,
                due_date: dueDate || todayLocal(),
              })
              imported += 1
            } catch (err) {
              failed.push({ row: row._rowNumber, message: describeImportError(err, 'Failed to create fee record.') })
            }
          }, onProgress)
          failed.sort((x, y) => x.row - y.row)
          if (imported > 0) queryClient.invalidateQueries({ queryKey: ['fees'] })
          return { imported, failed }
        }}
      >
        <SelectField
          label="Class"
          value={importClassId}
          onChange={(event) => setImportClassId(event.target.value)}
        >
          <option value="">Choose a class…</option>
          {(classes.data?.items ?? []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} · {item.academic_year}
            </option>
          ))}
        </SelectField>
      </BulkImportModal>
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
