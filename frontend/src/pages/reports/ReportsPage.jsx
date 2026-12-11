import { useMemo, useState } from 'react'
import { Download, FileBarChart2, Info } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card, PageHeader } from '../../components/ui/Layout'
import { toCsv } from '../../lib/csv'

const reports = {
  attendance: {
    title: 'Attendance summary',
    description: 'Weekly attendance by grade. All figures below are illustrative demo values.',
    headers: ['Grade', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekly average'],
    rows: [
      ['Grade 6', '94%', '92%', '95%', '93%', '96%', '94%'],
      ['Grade 7', '91%', '89%', '93%', '92%', '94%', '92%'],
      ['Grade 8', '88%', '90%', '91%', '87%', '93%', '90%'],
      ['Grade 9', '95%', '94%', '96%', '92%', '95%', '94%'],
    ],
  },
  academic: {
    title: 'Academic progress',
    description: 'Illustrative assessment averages by grade and subject.',
    headers: ['Grade', 'Mathematics', 'English', 'Science', 'Assessments recorded'],
    rows: [
      ['Grade 6', '76%', '81%', '79%', '18'],
      ['Grade 7', '72%', '78%', '75%', '21'],
      ['Grade 8', '69%', '82%', '74%', '20'],
      ['Grade 9', '80%', '84%', '81%', '17'],
    ],
  },
  support: {
    title: 'Student support overview',
    description: 'Example baseline categories for staff review—not validated predictions.',
    headers: ['Student', 'Grade', 'Attendance', 'Recent score', 'Fee status', 'Baseline level'],
    rows: [
      ['Amina Yusuf', 'Grade 8', '62%', '48%', 'Current', 'High'],
      ['Bilal Ahmed', 'Grade 7', '71%', '53%', 'Current', 'High'],
      ['Maryam Noor', 'Grade 9', '86%', '68%', 'Overdue', 'Medium'],
      ['Hassan Ali', 'Grade 6', '90%', '74%', 'Current', 'Low'],
    ],
  },
  fees: {
    title: 'Fee collection summary',
    description: 'Example monthly collection and outstanding balances (PKR).',
    headers: ['Grade', 'Due (PKR)', 'Collected (PKR)', 'Outstanding (PKR)', 'Collection rate'],
    rows: [
      ['Grade 6', '520000', '430000', '90000', '83%'],
      ['Grade 7', '610000', '490000', '120000', '80%'],
      ['Grade 8', '570000', '455000', '115000', '80%'],
      ['Grade 9', '640000', '520000', '120000', '81%'],
    ],
  },
}

export default function ReportsPage() {
  const [reportId, setReportId] = useState('attendance')
  const [query, setQuery] = useState('')
  const report = reports[reportId]
  const visibleRows = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    if (!normalized) return report.rows
    return report.rows.filter((row) => row.some((value) => String(value).toLocaleLowerCase().includes(normalized)))
  }, [query, report])

  function downloadCsv() {
    const content = toCsv([report.headers, ...visibleRows])
    const file = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = `early-bell-${reportId}-demo.csv`
    link.hidden = true
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return (
    <>
      <PageHeader
        title="Reports"
        description="Explore attendance, academic progress, student support and fee summaries."
        actions={<Button icon={Download} onClick={downloadCsv}>Export CSV</Button>}
      />
      <div className="mb-5 flex items-center gap-2 rounded-lg border border-paper-edge bg-white px-4 py-2.5 text-xs text-ink-muted" role="note">
        <Info aria-hidden="true" className="size-4 shrink-0 text-brand-700" />
        <span>Every row is fictional sample data. Do not use these examples for student or school decisions.</span>
      </div>
      <Card>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
          <div>
            <label htmlFor="report-select" className="mb-1 block text-sm font-bold text-brand-900">Report type</label>
            <select id="report-select" value={reportId} onChange={(event) => { setReportId(event.target.value); setQuery('') }} className="min-h-11 w-full rounded-lg border border-paper-edge bg-white px-3">
              <option value="attendance">Attendance summary</option>
              <option value="academic">Academic progress</option>
              <option value="support">Student support overview</option>
              <option value="fees">Fee collection summary</option>
            </select>
          </div>
          <div>
            <label htmlFor="report-search" className="mb-1 block text-sm font-bold text-brand-900">Filter visible rows</label>
            <input id="report-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search this report" className="min-h-11 w-full rounded-lg border border-paper-edge bg-white px-3" />
          </div>
        </div>
        <p className="mt-3 text-sm text-ink-muted">Academic year 2025–2026 · Sample data</p>
      </Card>
      <Card className="mt-5 overflow-hidden !p-0">
        <div className="flex items-center gap-3 border-b border-paper-edge p-5">
          <span className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-800"><FileBarChart2 aria-hidden="true" className="size-5" /></span>
          <div><h2 className="text-lg font-bold text-brand-900">{report.title}</h2><p className="text-sm text-ink-muted">{report.description}</p></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <caption className="sr-only">{report.title} — fictional demo data for academic year 2025–2026</caption>
            <thead className="bg-paper text-sm text-ink-muted"><tr>{report.headers.map((header) => <th key={header} scope="col" className="px-4 py-3 font-bold">{header}</th>)}</tr></thead>
            <tbody className="divide-y divide-paper-edge">
              {visibleRows.map((row, index) => <tr key={`${reportId}-${index}`} className="hover:bg-brand-50/50">{row.map((cell, column) => <td key={`${column}-${cell}`} className={`px-4 py-3 ${column === 0 ? 'font-semibold text-brand-900' : ''}`}>{cell}</td>)}</tr>)}
              {visibleRows.length === 0 && <tr><td colSpan={report.headers.length} className="px-4 py-10 text-center text-ink-muted">No rows match “{query}”. Clear the filter to see this report.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="border-t border-paper-edge p-4 text-xs text-ink-muted">Only share student-level information with authorized staff. Baseline risk categories are prompts for human review, not diagnoses or proof of future outcomes.</div>
      </Card>
    </>
  )
}
