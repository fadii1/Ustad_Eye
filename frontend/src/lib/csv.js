const FORMULA_PREFIX = /^[\u0000-\u0020]*[=+@-]/

function csvValue(value) {
  const text = String(value ?? '')
  // Prefix potentially executable spreadsheet formulas so exported values remain data.
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

/** Serialize rows to RFC-4180-style CSV with spreadsheet formula injection mitigation. */
export function toCsv(rows) {
  return rows.map((row) => row.map(csvValue).join(',')).join('\r\n')
}
