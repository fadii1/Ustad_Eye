import { useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Search, Users } from 'lucide-react'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { SelectField, TextField } from '../../components/ui/Fields'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { ConfirmDialog } from '../../components/ui/Modal'
import { Pagination } from '../../components/ui/Pagination'
import { PageLoader } from '../../components/ui/Spinner'
import { DataBadge, RiskBadge } from '../../components/risk/RiskBadge'
import { RiskExplanation } from '../../components/risk/RiskExplanation'
import { RiskModelNotice } from '../../components/risk/RiskModelNotice'
import { useAllClasses } from '../../hooks/useClasses'
import { useRecalculateStudent, useRecalculateVisible, useRiskModel, useRiskStudents, useRiskSummary } from '../../hooks/useRisk'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { ApiError } from '../../lib/apiClient'
import { formatDate } from '../../lib/dates'
import { RISK_LEVELS, riskScoreLabel } from '../../lib/risk'

const PAGE_SIZE = 20

function SummaryCard({ label, value, tone = 'neutral', active, onClick }) {
  const tones = {
    neutral: 'border-paper-edge',
    success: 'border-risk-low/40 bg-risk-low-bg',
    warning: 'border-saffron-400 bg-saffron-50',
    danger: 'border-risk-high/40 bg-risk-high-bg',
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border bg-white p-4 text-left transition-shadow hover:shadow-md ${tones[tone]} ${active ? 'ring-2 ring-brand-700' : ''}`}
    >
      <span className="block text-sm font-semibold text-ink-muted">{label}</span>
      <span className="mt-1 block text-3xl font-bold text-brand-900">{value}</span>
    </button>
  )
}

export default function RiskAnalysisPage() {
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [riskFilter, setRiskFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [result, setResult] = useState(null)
  const [actionError, setActionError] = useState(null)

  const debounced = useDebouncedValue(search.trim(), 300)
  const classes = useAllClasses()
  const model = useRiskModel()
  const summary = useRiskSummary({ class_id: classFilter === 'all' ? undefined : classFilter })
  const recalcAll = useRecalculateVisible()
  const recalcOne = useRecalculateStudent()
  const query = useRiskStudents({
    search: debounced || undefined,
    class_id: classFilter === 'all' ? undefined : classFilter,
    risk_level: riskFilter === 'all' ? undefined : riskFilter,
    student_status: 'active',
    page,
    page_size: PAGE_SIZE,
  })
  const data = query.data
  const filtersActive = Boolean(debounced) || classFilter !== 'all' || riskFilter !== 'all'

  function toggleFilter(value) {
    setRiskFilter((current) => (current === value ? 'all' : value))
    setPage(1)
  }

  async function runAll() {
    setActionError(null)
    try {
      const response = await recalcAll.mutateAsync()
      setResult(response)
      setConfirmOpen(false)
    } catch (error) {
      setConfirmOpen(false)
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  async function runOne(studentId) {
    setActionError(null)
    try {
      await recalcOne.mutateAsync(studentId)
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
    }
  }

  let body
  if (query.isPending) {
    body = <PageLoader label="Loading risk analysis…" />
  } else if (query.isError) {
    body = (
      <Alert tone="error" title="We could not load the risk list" action={<Button size="sm" variant="secondary" onClick={() => query.refetch()}>Try again</Button>}>
        {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
      </Alert>
    )
  } else if (data.total === 0) {
    body = filtersActive ? (
      <EmptyState icon={Search} title="No students match your filters">Try another name, class or risk level.</EmptyState>
    ) : (
      <EmptyState icon={Users} title="No students to analyse">
        Add students and their attendance, scores and fee records first.
      </EmptyState>
    )
  } else {
    body = (
      <>
        <Card className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left">
            <caption className="sr-only">Dropout risk analysis</caption>
            <thead className="border-b border-paper-edge bg-brand-50 text-sm">
              <tr>
                <th scope="col" className="px-4 py-3 font-bold">Student</th>
                <th scope="col" className="px-4 py-3 font-bold">Risk</th>
                <th scope="col" className="px-4 py-3 font-bold">Score</th>
                <th scope="col" className="px-4 py-3 font-bold">Main reason</th>
                <th scope="col" className="px-4 py-3 font-bold">Last analysis</th>
                <th scope="col" className="px-4 py-3 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((student) => (
                <tr key={student.student_id} className="border-b border-paper-edge align-top last:border-0">
                  <th scope="row" className="px-4 py-3 font-semibold">
                    <Link to={`/students/${student.student_id}`} className="underline underline-offset-4">
                      {student.full_name}
                    </Link>
                    <span className="block text-sm font-normal text-ink-muted">
                      {student.class_label ?? 'No class'}
                      {student.roll_number ? ` · Roll ${student.roll_number}` : ''}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <RiskBadge level={student.risk_level} sufficiency={student.data_sufficiency} />
                      <DataBadge sufficiency={student.data_sufficiency} />
                    </div>
                  </td>
                  <td className="px-4 py-3">{riskScoreLabel(student.risk_score)}</td>
                  <td className="max-w-xs px-4 py-3">
                    {student.explanation?.length ? <RiskExplanation factors={student.explanation} limit={1} /> : <span className="text-ink-muted">No analysis yet</span>}
                  </td>
                  <td className="px-4 py-3">{student.predicted_at ? formatDate(student.predicted_at.slice(0, 10)) : <span className="text-ink-muted">Never</span>}</td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => runOne(student.student_id)} loading={recalcOne.isPending && recalcOne.variables === student.student_id} aria-label={`Recalculate risk for ${student.full_name}`}>
                      Recalculate
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <ul className="space-y-3 md:hidden">
          {data.items.map((student) => (
            <li key={student.student_id}>
              <Card as="div" className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link to={`/students/${student.student_id}`} className="text-lg font-bold underline underline-offset-4">
                      {student.full_name}
                    </Link>
                    <p className="text-sm text-ink-muted">{student.class_label ?? 'No class'} · {riskScoreLabel(student.risk_score)}</p>
                  </div>
                  <RiskBadge level={student.risk_level} sufficiency={student.data_sufficiency} />
                </div>
                <DataBadge sufficiency={student.data_sufficiency} />
                {student.explanation?.length && <RiskExplanation factors={student.explanation} limit={2} />}
                <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => runOne(student.student_id)} loading={recalcOne.isPending && recalcOne.variables === student.student_id}>
                  Recalculate
                </Button>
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
        title="Dropout risk"
        description="Review early warning signs from attendance, quiz and test scores, and fee records."
        actions={
          <Button icon={RefreshCw} onClick={() => setConfirmOpen(true)} loading={recalcAll.isPending}>
            Recalculate all
          </Button>
        }
      />
      <RiskModelNotice model={model.data} className="mb-5" />
      {actionError && <div className="mb-4"><Alert tone="error">{actionError}</Alert></div>}
      {result && (
        <div className="mb-4">
          <Alert tone="success" title="Analysis updated">
            {result.processed} students analysed: {result.high} high, {result.medium} medium, {result.low} low.
            {result.limited > 0 && ` ${result.limited} had limited records.`}
          </Alert>
        </div>
      )}

      {summary.data && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard label="Low risk" value={summary.data.low} tone="success" active={riskFilter === 'low'} onClick={() => toggleFilter('low')} />
          <SummaryCard label="Medium risk" value={summary.data.medium} tone="warning" active={riskFilter === 'medium'} onClick={() => toggleFilter('medium')} />
          <SummaryCard label="High risk" value={summary.data.high} tone="danger" active={riskFilter === 'high'} onClick={() => toggleFilter('high')} />
          <SummaryCard label="Not analysed" value={summary.data.unanalysed} active={riskFilter === 'unanalysed'} onClick={() => toggleFilter('unanalysed')} />
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_15rem_12rem]">
        <TextField label="Search" type="search" placeholder="Name or roll number" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} />
        <SelectField label="Class" value={classFilter} onChange={(event) => { setClassFilter(event.target.value); setPage(1) }}>
          <option value="all">All classes</option>
          {(classes.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.label} · {item.academic_year}</option>)}
        </SelectField>
        <SelectField label="Risk" value={riskFilter} onChange={(event) => { setRiskFilter(event.target.value); setPage(1) }}>
          <option value="all">All levels</option>
          {RISK_LEVELS.map((level) => <option key={level.value} value={level.value}>{level.label}</option>)}
          <option value="unanalysed">Not analysed</option>
        </SelectField>
      </div>

      <div aria-busy={query.isFetching} className={query.isFetching && !query.isPending ? 'opacity-70 transition-opacity' : undefined}>
        {body}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Recalculate risk for all students?"
        confirmLabel="Recalculate"
        loading={recalcAll.isPending}
        onConfirm={runAll}
        onCancel={() => setConfirmOpen(false)}
      >
        This analyses every active student you can access using the latest attendance, scores and fee records. Previous
        predictions are kept as history.
      </ConfirmDialog>
    </>
  )
}
