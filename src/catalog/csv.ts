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

export function* csvObjects(input: string): Generator<Record<string, string> | null> {
  const data = rows(input.replace(/^\uFEFF/, ''))
  const first = data.next()
  if (first.done) throw new Error('Missing CSV header')
  const keys = first.value.map((key) => key.trim())
  if (!keys.includes('NORAD_CAT_ID') || keys.some((key) => !key) || new Set(keys).size !== keys.length) {
    throw new Error('Expected a GP CSV header with unique fields and NORAD_CAT_ID')
  }
  for (const cells of data) {
    if (cells.length !== keys.length) {
      yield null
      continue
    }
    const result: Record<string, string> = Object.create(null)
    for (let i = 0; i < keys.length; i++) result[keys[i]] = cells[i]
    yield result
  }
}
