// Iterate one record at a time. An unterminated quote can consume unrelated
// records, so ambiguous quoting rejects the file instead of guessing a row.
function* rows(input: string): Generator<string[]> {
  let fields: string[] = []
  let start = 0
  let quoted = false
  let closed = false
  let escaped = false
  for (let i = 0; i <= input.length; i++) {
    const code = input.charCodeAt(i)
    if (i - start > 4096) throw new Error('CSV field too long')
    if (quoted) {
      if (i === input.length) throw new Error('Unterminated CSV quote')
      if (code !== 34) continue
      if (input.charCodeAt(i + 1) === 34) {
        escaped = true
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (code === 44 || code === 10 || code === 13 || i === input.length) {
      const field = input.slice(start, closed ? i - 1 : i)
      fields.push(escaped ? field.replaceAll('""', '"') : field)
      if (fields.length > 128) throw new Error('Too many CSV columns')
      if (code !== 44) {
        if (fields.length !== 1 || fields[0].trim()) yield fields
        fields = []
        if (code === 13 && input.charCodeAt(i + 1) === 10) i++
      }
      escaped = false
      closed = false
      start = i + 1
    } else if (closed || (code === 34 && i !== start)) {
      throw new Error('Malformed CSV quote')
    } else if (code === 34) {
      quoted = true
      start++
    }
  }
}

// Each call continues the same table, including a field that spans input blocks.
// Reuse a row only when the caller consumes its fields before advancing.
export class CsvReader {
  private tail = ''
  private quoted = false
  private keys?: string[]
  private scratch?: Record<string, string>

  constructor({ reuseRow = false } = {}) {
    if (reuseRow) this.scratch = Object.create(null)
  }

  private completeRows(text: string) {
    // Quoted newlines are data. Escaped quotes toggle twice, even if the
    // pair spans blocks. The row parser still checks the full quote syntax.
    let end = 0
    const markers = /["\r\n]/g
    for (let m = markers.exec(text); m; m = markers.exec(text)) {
      if (m[0] === '"') this.quoted = !this.quoted
      else if (!this.quoted) end = markers.lastIndex
    }
    const block = end ? this.tail + text.slice(0, end) : ''
    this.tail = end ? text.slice(end) : this.tail + text
    // Even a quoted field adds at most one opening quote and one comma
    // to the parser's 4,096-character field budget.
    if (this.tail.length > 128 * 4098) throw new Error('CSV record too long')
    return block
  }

  *read(text: string, final: boolean): Generator<Record<string, string> | null> {
    const block = final ? this.tail + text : this.completeRows(text)
    for (const cells of rows(block)) {
      if (!this.keys) {
        const keys = cells.map((key) => key.trim())
        if (
          !keys.includes('NORAD_CAT_ID') ||
          keys.some((key) => !key) ||
          new Set(keys).size !== keys.length
        ) {
          throw new Error('Expected a GP CSV header with unique fields and NORAD_CAT_ID')
        }
        this.keys = keys
        continue
      }
      if (cells.length !== this.keys.length) {
        yield null
        continue
      }
      // A valid row overwrites every key. Invalid rows never expose partial data.
      const result: Record<string, string> = this.scratch ?? Object.create(null)
      for (let i = 0; i < this.keys.length; i++) result[this.keys[i]] = cells[i]
      yield result
    }
    if (final && !this.keys) throw new Error('Missing CSV header')
  }
}

export function csvObjects(input: string) {
  return new CsvReader().read(input.replace(/^\uFEFF/, ''), true)
}
