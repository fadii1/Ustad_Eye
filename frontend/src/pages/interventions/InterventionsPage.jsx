import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bell, Check, CheckCheck, CircleAlert, Clock3, RotateCcw, Search, ShieldAlert, UserRound, X } from 'lucide-react'
import { studentsApi } from '../../api/students'
import { RiskExplanation } from '../../components/risk/RiskExplanation'
import { Alert } from '../../components/ui/Alert'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card, EmptyState, PageHeader } from '../../components/ui/Layout'
import { PageLoader } from '../../components/ui/Spinner'
import { useAuth } from '../../context/authContext'
import { useRiskStudents } from '../../hooks/useRisk'
import { ApiError } from '../../lib/apiClient'
import { buildCases } from '../../lib/interventions'

const STATUSES = ['All', 'Open', 'Acknowledged', 'Resolved', 'Dismissed']
const STATUS_TONE = { Open: 'danger', Acknowledged: 'warning', Resolved: 'success', Dismissed: 'neutral' }
const isActive = (status) => status !== 'Resolved' && status !== 'Dismissed'
const dateTime = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// shortcut: case statuses live in this browser's localStorage because interventions have no API yet (module 6).
// Keyed by prediction, so a new risk calculation reopens the case. Move to the API when it exists.
function useCaseStatuses(schoolId) {
  const key = `early-bell:cases:${schoolId}`
  const [statuses, setStatuses] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? {}
    } catch {
      return {}
    }
  })
  function setStatus(caseKey, status) {
    setStatuses((current) => {
      const next = { ...current, [caseKey]: { status, at: new Date().toISOString() } }
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        // Storage full or blocked: the change still shows for this visit.
      }
      return next
    })
  }
  return [statuses, setStatus]
}

function PriorityBadge({ level }) {
  return <Badge tone={level === 'High' ? 'danger' : 'warning'}>{level} risk</Badge>
}

function CountCard({ label, value, tone }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-ink-muted">{label}</p>
      <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums ${tone}`}>{value}</p>
    </Card>
  )
}

function DetailSection({ icon: Icon, title, children }) {
  return (
    <section className="border-t border-paper-edge pt-4">
      <h3 className="flex items-center gap-2 text-base font-semibold text-brand-900">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {title}
      </h3>
      <div className="mt-1.5 text-sm">{children}</div>
    </section>
  )
}

function CaseDetail({ item, onStatus, schoolName, riskPath }) {
  const student = useQuery({ queryKey: ['students', item.studentId], queryFn: () => studentsApi.get(item.studentId) })
  const guardian = student.data?.guardian_name
  const firstReason = item.reasons[0]?.message
  const draft = `Hello ${guardian ?? 'there'}, we would like to check in and see how ${item.student} is doing at school.${
    firstReason ? ` We noticed: ${firstReason}` : ''
  } Please let us know a convenient time to talk. ${schoolName}`.trim()

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink-muted">{item.classLabel}</p>
          <h2 className="mt-0.5 text-2xl font-semibold text-brand-900">{item.student}</h2>
          <p className="text-sm text-ink-muted">
            {guardian ? `Guardian: ${guardian}` : student.isPending ? 'Loading guardian…' : 'No guardian on record'}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <PriorityBadge level={item.level} />
          <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
        </div>
      </div>

      <DetailSection icon={CircleAlert} title="Why this student is flagged">
        {item.reasons.length ? <RiskExplanation factors={item.reasons} /> : <p className="text-ink-muted">No reasons recorded.</p>}
        <p className="mt-2 text-ink-muted">Risk signals are prompts for human review, not diagnoses or proof of future outcomes.</p>
      </DetailSection>

      <DetailSection icon={UserRound} title="Suggested next step">
        <p className="text-ink-muted">Have a private, supportive check-in with the student. Follow school safeguarding and family-contact policies.</p>
      </DetailSection>

      <DetailSection icon={Bell} title="Message draft for the guardian">
        <p className="border-l-2 border-paper-edge pl-3 text-ink-muted">{draft}</p>
        <p className="mt-2 font-semibold text-saffron-700">Draft only. Review it and send through your approved channel.</p>
      </DetailSection>

      <div className="flex flex-wrap items-center gap-2 border-t border-paper-edge pt-4">
        {item.status === 'Open' && <Button size="sm" icon={Check} onClick={() => onStatus(item, 'Acknowledged')}>Acknowledge</Button>}
        {isActive(item.status) && <Button size="sm" variant="secondary" icon={CheckCheck} onClick={() => onStatus(item, 'Resolved')}>Mark resolved</Button>}
        {item.status === 'Open' && <Button size="sm" variant="ghost" icon={X} onClick={() => onStatus(item, 'Dismissed')}>Dismiss</Button>}
        {!isActive(item.status) && <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => onStatus(item, 'Open')}>Reopen</Button>}
        <Link to={`/students/${item.studentId}`} className="ml-auto text-sm font-semibold text-brand-700 underline underline-offset-4">
          Open profile
        </Link>
      </div>
      <p className="text-sm text-ink-muted">
        See every flagged student on the <Link to={riskPath} className="underline underline-offset-4">Dropout risk</Link> page.
      </p>
    </div>
  )
}

export default function InterventionsPage() {
  const { profile } = useAuth()
  const riskPath = profile?.role === 'teacher' ? '/teacher/risk' : '/admin/risk'
  // The API caps pages at 100; the most urgent 100 of each level is the working queue.
  const high = useRiskStudents({ risk_level: 'high', student_status: 'active', page: 1, page_size: 100 })
  const medium = useRiskStudents({ risk_level: 'medium', student_status: 'active', page: 1, page_size: 100 })
  const [statuses, setStatus] = useCaseStatuses(profile?.school?.id ?? 'school')
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [selectedKey, setSelectedKey] = useState(null)

  const cases = useMemo(
    () => buildCases([...(high.data?.items ?? []), ...(medium.data?.items ?? [])], statuses),
    [high.data, medium.data, statuses],
  )
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return cases.filter(
      (item) =>
        (filter === 'All' || item.status === filter) &&
        `${item.student} ${item.classLabel}`.toLowerCase().includes(needle),
    )
  }, [cases, filter, search])
  const selected = cases.find((item) => item.key === selectedKey) ?? null
  const truncated = (high.data?.total ?? 0) > 100 || (medium.data?.total ?? 0) > 100

  const counts = {
    open: cases.filter((c) => c.status === 'Open').length,
    high: cases.filter((c) => c.level === 'High' && isActive(c.status)).length,
    acknowledged: cases.filter((c) => c.status === 'Acknowledged').length,
    resolved: cases.filter((c) => c.status === 'Resolved').length,
  }

  let body
  if (high.isPending || medium.isPending) {
    body = <PageLoader label="Loading students who need follow-up…" />
  } else if (high.isError || medium.isError) {
    const error = high.error ?? medium.error
    body = (
      <Alert tone="error" title="We could not load the follow-up queue">
        {error instanceof ApiError ? error.message : 'Please try again.'}
      </Alert>
    )
  } else if (cases.length === 0) {
    body = (
      <EmptyState
        icon={ShieldAlert}
        title="No students need follow-up right now"
        action={<Link to={riskPath} className="font-semibold text-brand-700 underline underline-offset-4">Go to Dropout risk</Link>}
      >
        Students flagged as high or medium risk appear here. If risk has not been calculated yet, run it on the Dropout risk page.
      </EmptyState>
    )
  } else {
    body = (
      <>
        <section aria-label="Case counts" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <CountCard label="Open cases" value={counts.open} tone="text-brand-900" />
          <CountCard label="High risk, active" value={counts.high} tone="text-risk-high" />
          <CountCard label="Acknowledged" value={counts.acknowledged} tone="text-saffron-700" />
          <CountCard label="Resolved" value={counts.resolved} tone="text-risk-low" />
        </section>
        {truncated && (
          <Alert tone="warning" className="mt-4">Showing the 100 most urgent students at each level. Use Dropout risk for the full list.</Alert>
        )}

        <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <Card className="!p-0">
            <div className="flex flex-wrap items-end justify-between gap-3 p-4">
              <div>
                <h2 className="text-xl font-semibold text-brand-900">Follow-up queue</h2>
                <p className="text-sm text-ink-muted">High risk first, then by score.</p>
              </div>
              <label className="relative w-full sm:w-60">
                <span className="sr-only">Search cases</span>
                <Search aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search students"
                  className="min-h-11 w-full border border-brand-300 bg-white pr-3 pl-9 text-sm"
                />
              </label>
            </div>

            <fieldset className="border-y border-paper-edge px-4 py-3">
              <legend className="sr-only">Filter by status</legend>
              <div className="flex overflow-x-auto">
                {STATUSES.map((status, index) => (
                  <label key={status} className="shrink-0">
                    <input
                      type="radio"
                      name="case-status"
                      value={status}
                      checked={filter === status}
                      onChange={() => setFilter(status)}
                      className="peer sr-only"
                    />
                    <span className={`flex min-h-10 cursor-pointer items-center border border-brand-300 bg-white px-3 text-sm font-semibold text-ink-muted transition-colors hover:bg-paper peer-checked:relative peer-checked:z-10 peer-checked:border-brand-800 peer-checked:bg-brand-800 peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-saffron-500 ${index > 0 ? '-ml-px' : ''}`}>
                      {status}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <ul>
              {visible.map((item) => (
                <li key={item.key} className="border-b border-paper-edge last:border-0">
                  <button
                    type="button"
                    onClick={() => setSelectedKey(item.key)}
                    aria-pressed={selectedKey === item.key}
                    className={`grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-l-3 p-4 text-left transition-colors hover:bg-paper/70 ${selectedKey === item.key ? 'border-l-saffron-500 bg-paper' : 'border-l-transparent'}`}
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-semibold text-brand-900">{item.student}</span>
                      <PriorityBadge level={item.level} />
                    </span>
                    <span className="justify-self-end">
                      <Badge tone={STATUS_TONE[item.status]}>{item.status}</Badge>
                    </span>
                    <span className="text-sm text-ink-muted">{item.classLabel}</span>
                    <span className="flex items-center justify-end gap-1 text-sm text-ink-muted">
                      <Clock3 aria-hidden="true" className="size-3.5" />
                      {item.updated ? dateTime.format(new Date(item.updated)) : ''}
                    </span>
                    <span className="col-span-2 line-clamp-2 text-sm">{item.reasons[0]?.message ?? 'No reason recorded.'}</span>
                  </button>
                </li>
              ))}
              {visible.length === 0 && <li className="p-8 text-center text-sm text-ink-muted">No cases match these filters.</li>}
            </ul>
          </Card>

          <Card aria-live="polite" className="xl:sticky xl:top-6">
            {selected ? (
              <CaseDetail
                key={selected.key}
                item={selected}
                onStatus={(item, status) => setStatus(item.key, status)}
                schoolName={profile?.school?.name ?? ''}
                riskPath={riskPath}
              />
            ) : (
              <div className="py-12 text-center">
                <ShieldAlert aria-hidden="true" className="mx-auto size-10 text-brand-500" />
                <h2 className="mt-3 text-lg font-semibold text-brand-900">Select a student</h2>
                <p className="mt-1 text-sm text-ink-muted">Choose someone in the queue to see why they are flagged and what to do next.</p>
              </div>
            )}
          </Card>
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Intervention center"
        description="Students flagged as high or medium risk, with the reasons and a suggested next step."
      />
      <p className="mb-5 text-sm text-ink-muted">
        Case statuses are saved on this device only for now. Other staff will not see them.
      </p>
      {body}
    </>
  )
}
