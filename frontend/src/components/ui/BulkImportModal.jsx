import { useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react'
import { Alert } from './Alert'
import { Button } from './Button'
import { Modal } from './Modal'
import { describeImportError, downloadTemplateCsv, missingColumns, parseSpreadsheetFile } from '../../lib/spreadsheet'

/**
 * Reusable CSV / Excel bulk-import dialog.
 * `onImport(rows, onProgress)` should return `{ imported: number, failed: Array<{ row: number, message: string }> }`.
 * `requiredColumns` lists columns the file must have; 'a|b' means either one.
 */
export function BulkImportModal({
  open,
  onClose,
  title,
  description,
  templateFilename,
  templateHeaders,
  templateSampleRows,
  requiredColumns = [],
  onImport,
  children,
}) {
  const inputRef = useRef(null)
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState([])
  const [rows, setRows] = useState([])
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [extraColumns, setExtraColumns] = useState([])
  const [progress, setProgress] = useState(null)

  function reset() {
    setFileName('')
    setHeaders([])
    setRows([])
    setParseError('')
    setResult(null)
    setExtraColumns([])
    if (inputRef.current) inputRef.current.value = ''
  }

  function handleClose() {
    if (importing) return
    reset()
    onClose()
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    setParseError('')
    setResult(null)
    setExtraColumns([])
    if (!file) {
      setFileName('')
      setHeaders([])
      setRows([])
      return
    }
    try {
      const parsed = await parseSpreadsheetFile(file, templateHeaders)
      setExtraColumns(parsed.headers.filter((header) => !templateHeaders.includes(header)))
      const missing = missingColumns(parsed.headers, requiredColumns)
      if (missing.length > 0) {
        setParseError(
          `This file is missing ${missing.length === 1 ? 'a column' : 'columns'}: ${missing.join(', ')}. ` +
            'Row 1 must hold the column names exactly as in the template. Download the template to see them.',
        )
        setFileName(file.name)
        setHeaders(parsed.headers)
        setRows([])
        return
      }
      if (parsed.rows.length === 0) {
        setParseError('The file has no data rows. Check that row 1 has column headers and rows below have data.')
        setFileName(file.name)
        setHeaders(parsed.headers)
        setRows([])
        return
      }
      setFileName(file.name)
      setHeaders(parsed.headers)
      setRows(parsed.rows)
    } catch {
      setParseError('Could not read this file. Please upload a valid .csv, .xlsx, or .xls spreadsheet.')
      setFileName('')
      setHeaders([])
      setRows([])
    }
  }

  async function handleSubmit() {
    if (rows.length === 0 || importing) return
    setImporting(true)
    setParseError('')
    setResult(null)
    try {
      setProgress(null)
      const summary = await onImport(rows, (done, total) => setProgress({ done, total }))
      setResult(summary)
    } catch (error) {
      setParseError(describeImportError(error, 'Import failed. Please check your file and try again.'))
    } finally {
      setImporting(false)
      setProgress(null)
    }
  }

  const previewHeaders = headers.slice(0, 6)
  const previewRows = rows.slice(0, 5)

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      size="lg"
      dismissible={!importing}
      footer={
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={handleClose} disabled={importing}>
            {result ? 'Close' : 'Cancel'}
          </Button>
          <Button
            icon={Upload}
            onClick={handleSubmit}
            loading={importing}
            disabled={rows.length === 0}
          >
            {importing ? (progress ? `Importing ${progress.done} of ${progress.total}…` : 'Importing…') : `Import ${rows.length || ''} rows`}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {description && <p className="text-sm text-ink-muted">{description}</p>}

        {children}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-paper-edge bg-paper p-3">
          <div className="flex items-center gap-2.5 text-sm">
            <FileSpreadsheet aria-hidden="true" className="size-5 shrink-0 text-brand-700" />
            <div>
              <p className="font-semibold text-brand-900">Need the column format?</p>
              <p className="text-xs text-ink-muted">Columns: {templateHeaders.join(', ')}</p>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            icon={Download}
            onClick={() => downloadTemplateCsv(templateFilename, templateHeaders, templateSampleRows)}
          >
            Template (.csv)
          </Button>
        </div>

        <div>
          <label className="block cursor-pointer rounded-lg border-2 border-dashed border-paper-edge bg-white p-5 text-center transition hover:border-brand-400">
            <Upload aria-hidden="true" className="mx-auto size-6 text-brand-700" />
            <span className="mt-2 block text-sm font-semibold text-brand-900">
              {fileName ? fileName : 'Choose a CSV or Excel file (.csv, .xlsx, .xls)'}
            </span>
            <span className="mt-0.5 block text-xs text-ink-muted">
              {rows.length > 0 ? `${rows.length} rows detected` : 'Click to browse from your computer'}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        {parseError && <Alert tone="error">{parseError}</Alert>}
        {extraColumns.length > 0 && !parseError && (
          <Alert tone="warning">
            These columns are not used and will be ignored: {extraColumns.join(', ')}. Check the spelling if one should
            have been read.
          </Alert>
        )}

        {result && (
          <div className="space-y-2 rounded-lg border border-paper-edge bg-paper p-3 text-sm">
            <p className="flex items-center gap-2 font-semibold text-risk-low">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              Imported {result.imported} {result.imported === 1 ? 'record' : 'records'} successfully.
            </p>
            {result.failed.length > 0 && (
              <div className="space-y-1 pt-1 text-risk-high">
                <p className="flex items-center gap-2 font-semibold">
                  <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
                  {result.failed.length} {result.failed.length === 1 ? 'row' : 'rows'} could not be imported:
                </p>
                <ul className="max-h-32 list-disc space-y-0.5 overflow-y-auto pl-6 text-xs">
                  {result.failed.slice(0, 20).map((item, idx) => (
                    <li key={`${item.row}-${idx}`}>
                      Row {item.row}: {item.message}
                    </li>
                  ))}
                  {result.failed.length > 20 && <li>…and {result.failed.length - 20} more.</li>}
                </ul>
              </div>
            )}
          </div>
        )}

        {previewRows.length > 0 && !result && (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink-muted">
              Preview (first {previewRows.length} of {rows.length} rows)
            </p>
            <div className="overflow-x-auto rounded-lg border border-paper-edge">
              <table className="w-full text-left text-xs">
                <thead className="bg-paper text-ink-muted">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">Row</th>
                    {previewHeaders.map((header) => (
                      <th key={header} className="px-2.5 py-2 font-semibold">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-paper-edge bg-white">
                  {previewRows.map((row) => (
                    <tr key={row._rowNumber}>
                      <td className="px-2.5 py-1.5 text-ink-muted">{row._rowNumber}</td>
                      {previewHeaders.map((header) => (
                        <td key={header} className="max-w-36 truncate px-2.5 py-1.5">
                          {row[header] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
