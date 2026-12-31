import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MAX_IMPORT_BYTES, parseGP, parseGPStream } from '../../src/catalog'
import { csvObjects } from '../../src/catalog/csv'
import { insertGP } from '../../src/catalog/gp'
import { validateTLE } from '../../src/catalog/tle'
import { createOrbit, stateAt } from '../../src/physics/orbit'
import type { GPRecord } from '../../src/shared'

const file = readFileSync('tests/fixtures/tiny.csv', 'utf8').trimEnd()
const [header, row] = file.split(/\r?\n/)
const example = {
  OBJECT_NAME: 'LEO to GEO, TEST',
  OBJECT_ID: '2026-001A',
  NORAD_CAT_ID: 900000001,
  EPOCH: '2026-01-03T00:00:00.123456',
  MEAN_MOTION: '15.06',
  MEAN_MOTION_DOT: '2.0e-7',
  MEAN_MOTION_DDOT: 0,
  ECCENTRICITY: 0.001,
  INCLINATION: 53.1,
  RA_OF_ASC_NODE: 45.2,
  ARG_OF_PERICENTER: 4.2,
  MEAN_ANOMALY: 72,
  EPHEMERIS_TYPE: 0,
  CLASSIFICATION_TYPE: 'U',
  ELEMENT_SET_NO: 11,
  REV_AT_EPOCH: 21,
  BSTAR: '1e-5',
}
function parseRows(...overrides: Record<string, unknown>[]) {
  return parseGP(JSON.stringify(overrides.map((fields) => ({ ...example, ...fields }))), 'import')
}

function chunks(text: string, size: number) {
  const bytes = new TextEncoder().encode(text)
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.subarray(i, i + size))
      controller.close()
    },
  })
}

describe('streamed GP inputs', () => {
  it.each([1, 2, 7, 47, 211, 64_000])('matches complete parsing in %i-byte blocks', async (size) => {
    const quoted = row.replace('"LEO to GEO, TEST"', '"Diego, ""Lúnă"" 🛰\r\nB"')
    const later = quoted.replace('123456', '223456')
    const csv = [
      `\uFEFF  \r\n${header}`,
      quoted,
      'bad,row',
      row.replace('900000001', '2'),
      later,
      row.replace('900000001', '3').replace('15.06', 'NaN'),
    ].join('\r\n')
    const json = ` \n${JSON.stringify([example, { ...example, NORAD_CAT_ID: '2', OBJECT_NAME: 'Lūna' }])}`
    for (const input of [csv, csv.replaceAll('\r\n', '\r'), json, JSON.stringify(example)]) {
      const parsed = await parseGPStream(chunks(input, size), 'import')
      expect(parsed).toEqual({ ...parseGP(input, 'import'), bytes: Buffer.byteLength(input) })
    }
  })

  it.each([
    [`${file}\n"broken`, 'Unterminated CSV quote'],
    [`${file}\n"unexpected"suffix`, 'Malformed CSV quote'],
    [`${file}\n${'x'.repeat(4097)}`, 'CSV field too long'],
    ['[{', 'Invalid GP JSON'],
    ['  \t\n', 'Empty GP file'],
  ])('rejects a broken final block without accepting a partial file (%#)', async (text, reason) => {
    await expect(parseGPStream(chunks(text, 19), 'import')).rejects.toThrow(reason)
  })

  it('stops an oversized stream and releases its reader', async () => {
    let canceled = false
    const block = new Uint8Array(1024 * 1024).fill(32)
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(block)
      },
      cancel() {
        canceled = true
      },
    })
    await expect(parseGPStream(stream, 'import')).rejects.toThrow('GP file exceeds 32 MiB')
    expect(canceled).toBe(true)
    expect(stream.locked).toBe(false)
  })

  it('releases a failed read before the producer finishes canceling', async () => {
    let finish!: () => void
    const closing = new Promise<void>((resolve) => {
      finish = resolve
    })
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('BAD HEADER\n'))
      },
      cancel: () => closing,
    })
    try {
      await expect(parseGPStream(stream, 'import')).rejects.toThrow('Expected a GP CSV header')
      expect(stream.locked).toBe(false)
    } finally {
      finish()
    }
  })

  it('rejects a truncated UTF-8 sequence even after a complete GP row', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`${file}\n`))
        controller.enqueue(new Uint8Array([0xe2, 0x82]))
        controller.close()
      },
    })
    await expect(parseGPStream(stream, 'import')).rejects.toThrow()
  })
})

describe('CelesTrak GP normalization', () => {
  it('parses equivalent CSV and OMM JSON and keeps sub-millisecond precision', () => {
    const csv = parseGP(file, 'import')
    const json = parseRows({})
    expect(csv).toEqual(json)
    expect(csv.records[0]).toMatchObject({
      id: '900000001',
      epoch: Date.UTC(2026, 0, 3) + 123.456,
      name: example.OBJECT_NAME,
      category: 'Unknown',
      designator: '2026-001A',
      owner: null,
      omm: {
        EPOCH: example.EPOCH,
        CENTER_NAME: 'EARTH',
        TIME_SYSTEM: 'UTC',
        REF_FRAME: 'TEME',
        MEAN_ELEMENT_THEORY: 'SGP4',
      },
    })
  })

  it('interprets ISO suffixless epochs as UTC in a non-UTC host, even across DST gaps', () => {
    const script = [
      "import { parseGP } from './src/catalog/index.ts'",
      "import { readFileSync } from 'node:fs'",
      "const csv = readFileSync('tests/fixtures/tiny.csv', 'utf8').replace('01-03T00:00', '03-08T02:30')",
      "console.log(JSON.stringify([new Date(2026, 2, 8).getTimezoneOffset(), parseGP(csv, 'active').records[0].epoch]))",
    ].join('\n')
    const output = execFileSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      {
        encoding: 'utf8',
        env: { ...process.env, TZ: 'America/New_York' },
      },
    )
    expect(JSON.parse(output)).toEqual([300, Date.UTC(2026, 2, 8, 2, 30) + 123.456])
  })

  it('preserves stale and future UTC epochs for separate freshness policy', () => {
    const parsed = parseRows(
      { EPOCH: '2014-01-23T00:00:00Z', NORAD_CAT_ID: 100000 },
      { EPOCH: '2040-02-29T12:00:00.2+00:00', NORAD_CAT_ID: '880000001' },
      { NORAD_CAT_ID: '000000007', OBJECT_NAME: null, OBJECT_ID: null },
    )
    expect(parsed.records.map((v) => v.id)).toEqual(['100000', '880000001', '7'])
    expect(parsed.records[0].epoch).toBe(Date.UTC(2014, 0, 23))
    expect(parsed.records[1].epoch).toBe(Date.UTC(2040, 1, 29, 12, 0, 0, 200))
    expect(parsed.records[2]).toMatchObject({ name: 'NORAD 7', designator: null })
  })

  it('handles a BOM, CRLF, commas, doubled quotes and line breaks inside quotes', () => {
    const quoted = row.replace('"LEO to GEO, TEST"', '"LEO to GEO, ""TEST""\r\nB"')
    const parsed = parseGP(
      [`\uFEFF${header}`, quoted, row.replace('900000001', '100000'), ''].join('\r\n'),
      'active',
    )
    expect(parsed.records.map((v) => v.name)).toEqual(['LEO to GEO, "TEST" B', 'LEO to GEO, TEST'])
    expect(parsed.rejected).toBe(0)
  })

  it('keeps CSV rows independent, including across a rejected or shorter row', () => {
    const input = [
      `${header},OBJECT_TYPE,OWNER,__proto__`,
      `${row},PAYLOAD,US,A`,
      'invalid,row',
      `${row.replace('900000001', '2')},DEB,,B`,
    ].join('\n')
    const [first, bad, last] = Array.from(csvObjects(input))
    expect(bad).toBeNull()
    expect(first).not.toBe(last)
    expect(first?.OWNER).toBe('US')
    expect(last?.OWNER).toBe('')
    expect(Object.getPrototypeOf(first)).toBeNull()
    const result = parseGP(input, 'test')
    expect(result.rejected).toBe(1)
    expect(result.records).toMatchObject([
      { id: '900000001', owner: 'US', category: 'Payload', omm: { NORAD_CAT_ID: '900000001' } },
      { id: '2', owner: null, category: 'Debris', omm: { NORAD_CAT_ID: '2' } },
    ])
  })

  it('applies the byte limit to multibyte GP inputs before parsing', () => {
    const wide = '€'.repeat(Math.floor(MAX_IMPORT_BYTES / 3) + 1)
    expect(() => parseGP(wide, 'import')).toThrow('GP file exceeds 32 MiB')
  })

  it('initializes all accepted classifications without mutating the source elements', () => {
    const states = ['U', 'C', 'S'].map((classification) => {
      const [record] = parseRows({ CLASSIFICATION_TYPE: classification }).records
      Object.freeze(record.omm)
      const state = stateAt(createOrbit(record), record.epoch)
      expect(state).not.toBeNull()
      expect(record.omm.CLASSIFICATION_TYPE).toBe(classification)
      return state
    })
    expect(states[1]).toEqual(states[0])
    expect(states[2]).toEqual(states[0])
  })

  it('retains the newest epoch and combines group membership on duplicate IDs', () => {
    const duplicate = parseRows({}, { EPOCH: '2026-01-03T00:00:00.123457', OBJECT_NAME: 'Later' }, {})
    expect(duplicate.reasons).toEqual({ 'Duplicate NORAD ID': 2 })
    expect(duplicate.records[0].name).toBe('Later')
    const index = new Map<string, GPRecord>()
    insertGP(index, parseGP(file, 'active').records[0])
    insertGP(index, duplicate.records[0])
    expect([...index.values()]).toMatchObject([{ groups: ['active', 'import'], name: 'Later' }])
  })

  it('keeps unknown ownership distinct from site, operator, country and category', () => {
    const parsed = parseRows(
      { OWNER: 'UNK', OBJECT_TYPE: 'R/B', LAUNCH_SITE: 'TEST', OPERATOR: 'Example' },
      { NORAD_CAT_ID: 2, OWNER: 'TBD', OBJECT_TYPE: 'UNK' },
      { NORAD_CAT_ID: 3, OBJECT_TYPE: 'DEB', COUNTRY_CODE: 'US' },
      { NORAD_CAT_ID: 4, OBJECT_TYPE: 'PAY', OWNER: 'ISS' },
    )
    expect(parsed.records.map(({ owner, category }) => [owner, category])).toEqual([
      [null, 'Rocket body'],
      [null, 'Unknown'],
      [null, 'Debris'],
      ['ISS', 'Payload'],
    ])
  })

  it('requires explicit source conventions on full OMM and rejects incompatible state models', () => {
    const results = parseRows(
      { CCSDS_OMM_VERS: '3.0' },
      { ORIGINATOR: 'Synthetic provider' },
      { REF_FRAME: 'GCRF' },
      { TIME_SYSTEM: 'TAI' },
      { MEAN_ELEMENT_THEORY: 'SGP4-XP' },
      { CENTER_NAME: 'MARS' },
      { EPHEMERIS_TYPE: 4 },
      {
        ORIGINATOR: 'Synthetic provider',
        REF_FRAME: 'TEME',
        TIME_SYSTEM: 'UTC',
        CENTER_NAME: 'EARTH',
        MEAN_ELEMENT_THEORY: 'SGP4',
      },
    )
    expect(results.rejected).toBe(7)
    expect(results.records).toHaveLength(1)
  })

  it('isolates bad numeric, ID and calendar values, never coercing blanks or booleans', () => {
    const invalid = [
      { NORAD_CAT_ID: '1000000000' },
      { NORAD_CAT_ID: '12A' },
      { NORAD_CAT_ID: 0 },
      { NORAD_CAT_ID: 2.5 },
      { EPOCH: '2026-02-29T01:00:00' },
      { EPOCH: '2026-08-01T24:00:00' },
      { EPOCH: '2026-06-01T04:00:00-04:00' },
      { EPOCH: '' },
      { MEAN_MOTION: 0 },
      { MEAN_MOTION: 100 },
      { MEAN_MOTION: '  ' },
      { BSTAR: 'NaN' },
      { ECCENTRICITY: 1 },
      { ECCENTRICITY: -0.1 },
      { INCLINATION: 181 },
      { RA_OF_ASC_NODE: 361 },
      { MEAN_MOTION_DOT: 'Infinity' },
      { MEAN_MOTION_DDOT: undefined },
      { INCLINATION: false },
      { MEAN_ANOMALY: '1.5x' },
      { ARG_OF_PERICENTER: null },
      { BSTAR: '1e999' },
    ]
    const parsed = parseRows(...invalid, {})
    expect(parsed.rejected).toBe(invalid.length)
    expect(parsed.records).toHaveLength(1)
    expect(Object.values(parsed.reasons).reduce((a, b) => a + b)).toBe(invalid.length)
  })

  it('rejects ambiguous, empty or oversized files without accepting a partial catalog', () => {
    for (const input of [
      '',
      '[]',
      '{"a":',
      '<html>error</html>',
      header,
      file.replace('"LEO to GEO, TEST"', '"LEO to GEO, TEST'),
      file.replace('"LEO to GEO, TEST"', 'L"EO to GEO'),
      file.replace('"LEO to GEO, TEST"', '"LEO to GEO"x'),
      file.replace('OBJECT_NAME', 'OBJECT_ID'),
      'x'.repeat(MAX_IMPORT_BYTES + 1),
      JSON.stringify(Array.from({ length: 125_001 }, () => null)),
    ]) {
      expect(() => parseGP(input, 'local')).toThrow()
    }
    expect(parseGP(`${file}\r\nbad,row`, 'local')).toMatchObject({
      rejected: 1,
      reasons: { 'Invalid GP row': 1 },
    })
  })
})

it('validates legacy TLE checksums, widths and identity without converting GP to TLE', () => {
  const [a, b] = JSON.parse(readFileSync('leo-to-geo-brief/iss-check.json', 'utf8')).tle
  expect(() => validateTLE(a, b)).not.toThrow()
  expect(() => validateTLE(a.slice(1), b)).toThrow('fixed-width')
  expect(() => validateTLE(a, `${b.slice(0, -1)}9`)).toThrow('checksum')
  expect(() => validateTLE(a, b.replace('25544', '24554'))).toThrow('identity')
  expect(
    parseRows({ NORAD_CAT_ID: 25544, TLE_LINE1: a, TLE_LINE2: `${b.slice(0, -1)}4` }).records,
  ).toHaveLength(0)
})
