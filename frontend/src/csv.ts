export type CsvCell = string | number | null | undefined
export type CsvRows = readonly (readonly CsvCell[])[]

function cell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  // Titles/channel names are untrusted text. Numeric measurements remain numeric.
  let text = /^[\s\uFEFF]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`
  return text
}

export function serializeCsv(rows: CsvRows): string {
  return `\uFEFF${rows.map(row => row.map(cell).join(',')).join('\r\n')}\r\n`
}

export function downloadCsv(filename: string, rows: CsvRows): void {
  const url = URL.createObjectURL(new Blob([serializeCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Give the browser time to consume the blob before releasing it.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
