import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { feesApi } from '../../api/records'
import { riskApi } from '../../api/risk'
import { Alert } from '../../components/ui/Alert'
import { Button } from '../../components/ui/Button'
import { Card, PageHeader } from '../../components/ui/Layout'
import { PageLoader } from '../../components/ui/Spinner'
import { ApiError } from '../../lib/apiClient'
import { toCsv } from '../../lib/csv'
import { classOverview, feeCollection, studentSupport } from '../../lib/reports'

const REPORTS = {
  classes: { title: 'Class overview', description: 'Students, attendance, scores and risk per class, from the latest risk calculation.' },
  support: { title: 'Student support', description: 'Every active student, highest risk first, with the figures behind the flag.' },
  fees: { title: 'Fee collection', description: 'Due, collected and outstanding fees per class for one month.' },
}

/** Fetch every page of a list endpoint (the API caps pages at 100). */
async function allPages(fetchPage) {
  const items = []
  for (let page = 1; ; page += 1) {
    const res = await fetchPage(page)
    items.push(...(res.items ?? []))
    if (items.length >= res.total || (res.items ?? []).length === 0) return items
  }
}

const thisMonth = () => new Date().toISOString().slice(0, 7)

export default function ReportsPage() {
  const [reportId, setReportId] = useState('classes')
  const [month, setMonth] = useState(thisMonth)
  const [query, setQuery] = useState('')

  const risk = useQuery({
    queryKey: ['reports', 'risk'],
    queryFn: () => allPages((page) => riskApi.students({ student_status: 'active', page, page_size: 100 })),
    enabled: reportId !== 'fees',
  })
  const fees = useQuery({
    queryKey: ['reports', 'fees', month],
    queryFn: () => allPages((page) => feesApi.list({ fee_month: `${month}-01`, page, page_size: 100 })),
    enabled: reportId === 'fees' && Boolean(month),
  })
  const source = reportId === 'fees' ? fees : risk

  const report = useMemo(() => {
    if (!source.data) return null
    if (reportId === 'classes') return classOverview(source.data)
    if (reportId === 'support') return studentSupport(source.data)
    return feeCollection(source.data)
  }, [reportId, source.data])

  const visibleRows = useMemo(() => {
    if (!report) return []
    const needle = query.trim().toLocaleLowerCase()
    if (!needle) return report.rows
    return report.rows.filter((row) => row.some((value) => String(value).toLocaleLowerCase().includes(needle)))
  }, [query, report])

  function downloadCsv() {
    const content = toCsv([report.headers, ...visibleRows])
    const file = new Blob(['﻿', content], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = `early-bell-${reportId}${reportId === 'fees' ? `-${month}` : ''}.csv`
    link.hidden = true
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  const meta = REPORTS[reportId]

  return (
    <>
      <PageHeader
        title="Reports"
        description="Class, student and fee summaries from your school's records."
        actions={<Button icon={Download} onClick={downloadCsv} disabled={!report || visibleRows.length === 0}>Export CSV</Button>}
      />

      <Card>
        <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
          <div>
            <label htmlFor="report-select" className="mb-1 block text-sm font-semibold text-brand-900">Report</label>
            <select
              id="report-select"
              value={reportId}
              onChange={(event) => { setReportId(event.target.value); setQuery('') }}
              className="min-h-11 w-full border border-brand-300 bg-white px-3"
            >
              {Object.entries(REPORTS).map(([id, r]) => <option key={id} value={id}>{r.title}</option>)}
            </select>
          </div>
          {reportId === 'fees' && (
            <div>
              <label htmlFor="report-month" className="mb-1 block text-sm font-semibold text-brand-900">Month</label>
              <input
                id="report-month"
                type="month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
                className="min-h-11 w-full border border-brand-300 bg-white px-3"
              />
            </div>
          )}
          <div className={reportId === 'fees' ? '' : 'sm:col-span-2'}>
            <label htmlFor="report-search" className="mb-1 block text-sm font-semibold text-brand-900">Filter rows</label>
            <input
              id="report-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search this report"
              className="min-h-11 w-full border border-brand-300 bg-white px-3"
            />
          </div>
        </div>
      </Card>

      <Card className="mt-5 overflow-hidden !p-0">
        <div className="border-b border-paper-edge p-5">
          <h2 className="text-lg font-semibold text-brand-900">{meta.title}</h2>
          <p className="text-sm text-ink-muted">{meta.description}</p>
        </div>

        {source.isPending ? (
          <PageLoader label="Building the report…" />
        ) : source.isError ? (
          <div className="p-5">
            <Alert tone="error" title="We could not build this report">
              {source.error instanceof ApiError ? source.error.message : 'Please try again.'}
            </Alert>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <caption className="sr-only">{meta.title}</caption>
              <thead>
                <tr>
                  {report.headers.map((header, i) => (
                    <th key={header} scope="col" className={`px-4 py-3 font-semibold ${i > 0 && reportId !== 'support' ? 'text-right' : ''}`}>{header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-edge">
                {visibleRows.map((row, index) => (
                  <tr key={`${reportId}-${index}`} className="hover:bg-paper/70">
                    {row.map((cell, column) => (
                      <td
                        key={column}
                        className={`px-4 py-3 ${column === 0 ? 'font-semibold text-brand-900' : ''} ${column > 0 && reportId !== 'support' ? 'text-right font-mono' : ''}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={report.headers.length} className="px-4 py-10 text-center text-ink-muted">
                      {query ? 'No rows match this filter.' : reportId === 'fees' ? 'No fee records for this month.' : 'No active students yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-paper-edge p-4 text-sm text-ink-muted">
          Share student-level information only with authorised staff. Risk levels are prompts for human review, not diagnoses.
        </div>
      </Card>
    </>
  )
}
