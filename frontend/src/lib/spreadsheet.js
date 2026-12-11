import * as XLSX from 'xlsx'
import { toCsv } from './csv'

function normalizeHeader(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function formatCell(value) {
  if (value === null || value === undefined) return ''
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear()
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  return String(value).trim()
}

/** Parse a .csv, .xlsx or .xls File into { headers, rows } with normalized snake_case keys. */
export async function parseSpreadsheetFile(file, templateHeaders = []) {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true })
  const firstSheetName = workbook.SheetNames[0]
  if (!firstSheetName) {
    return { headers: [], rows: [] }
  }
  const sheet = workbook.Sheets[firstSheetName]
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false })
  if (matrix.length === 0) {
    return { headers: [], rows: [] }
  }

  const rawHeaders = matrix[0]
  const headers = rawHeaders.map((h) => canonicalHeader(normalizeHeader(h), templateHeaders))
  const rows = matrix
    .slice(1)
    .map((cells, index) => {
      const record = { _rowNumber: index + 2 }
      let hasValue = false
      headers.forEach((key, colIndex) => {
        if (!key) return
        const formatted = formatCell(cells[colIndex])
        if (formatted !== '') hasValue = true
        record[key] = formatted
      })
      return hasValue ? record : null
    })
    .filter(Boolean)

  return { headers: headers.filter(Boolean), rows }
}

/** Download a ready-to-fill CSV template for a bulk import category. */
export function downloadTemplateCsv(filename, headers, sampleRows) {
  const content = toCsv([headers, ...sampleRows])
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

// Common header spellings people type, mapped to the template's column names.
const HEADER_ALIASES = {
  roll_no: 'roll_number',
  rollno: 'roll_number',
  roll: 'roll_number',
  student: 'student_name',
  name_of_student: 'student_name',
  dob: 'date_of_birth',
  date: 'assessed_on',
  class: 'class_name',
  class_id: 'class_name',
  sex: 'gender',
}

/** The template column a header maps to (aliases included). */
export function canonicalHeader(header, templateHeaders) {
  if (templateHeaders.includes(header)) return header
  const alias = HEADER_ALIASES[header]
  return alias && templateHeaders.includes(alias) ? alias : header
}

/**
 * Required columns that are absent. An entry like 'roll_number|student_name' means one of them is enough.
 * Returns readable labels, e.g. ['subject', 'roll_number or student_name'].
 */
export function missingColumns(headers, required = []) {
  return required
    .filter((entry) => !entry.split('|').some((column) => headers.includes(column)))
    .map((entry) => entry.split('|').join(' or '))
}

/**
 * A date cell as YYYY-MM-DD. Accepts YYYY-MM-DD, YYYY/MM/DD and day-first DD/MM/YYYY or DD-MM-YYYY
 * (the order schools in Pakistan write). Returns '' for blank and null when it cannot be read.
 */
export function normalizeDate(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  let y, m, d
  let match = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (match) [, y, m, d] = match
  else if ((match = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) [, d, m, y] = match
  else return null
  const date = new Date(Number(y), Number(m) - 1, Number(d))
  if (date.getFullYear() !== Number(y) || date.getMonth() !== Number(m) - 1 || date.getDate() !== Number(d)) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** A fee month as YYYY-MM-01. Accepts YYYY-MM, MM/YYYY, MM-YYYY or a full date. Null when unreadable. */
export function normalizeMonth(value) {
  const raw = String(value ?? '').trim()
  let match = raw.match(/^(\d{4})[-/.](\d{1,2})$/)
  if (match) return Number(match[2]) >= 1 && Number(match[2]) <= 12 ? `${match[1]}-${match[2].padStart(2, '0')}-01` : null
  match = raw.match(/^(\d{1,2})[-/.](\d{4})$/)
  if (match) return Number(match[1]) >= 1 && Number(match[1]) <= 12 ? `${match[2]}-${match[1].padStart(2, '0')}-01` : null
  const full = normalizeDate(raw)
  return full ? `${full.slice(0, 7)}-01` : null
}

/**
 * A server error as one readable line: "Some fields are invalid. date_of_birth: Input should be a valid date".
 * A bulk path such as 'records.3.' is dropped so only the column name shows.
 */
export function describeImportError(error, fallback = 'Could not save this row.') {
  if (!error?.message) return fallback
  if (!Array.isArray(error.details) || error.details.length === 0) return error.message
  const parts = error.details.map(({ field, message }) => {
    const column = String(field ?? '').replace(/^records\.\d+\./, '')
    return column ? `${column}: ${message}` : message
  })
  return `${error.message} ${parts.join('; ')}`
}

/**
 * Run `worker` over `items` with at most `limit` in flight, keeping results in order.
 * Lets a 1,000-row import finish in seconds instead of one request at a time.
 */
export async function mapWithLimit(items, limit, worker, onProgress) {
  const results = new Array(items.length)
  let next = 0
  let done = 0
  async function lane() {
    while (next < items.length) {
      const index = next++
      results[index] = await worker(items[index], index)
      done += 1
      onProgress?.(done, items.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane))
  return results
}
