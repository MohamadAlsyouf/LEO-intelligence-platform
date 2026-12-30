import { createServer, get, type ServerResponse } from 'node:http'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { generated } from '../src/core/generate'

type Block = { body: Buffer; response: ServerResponse; offset: number; path: string }
type Transfer = { path: string; start: number; end: number; bytes: number }
type RecordChunk = { time: number; bytes: number; path: string }

// This listener exists only inside the benchmark process. Unlike page-level
// throttling, its single byte budget is shared by the document and all workers.
export async function measuredLink(upstream: string, wire = false, compression = 'br') {
  const port = 4196
  const url = `http://127.0.0.1:${port}`
  const rate = 2500 // body bytes per millisecond, decimal 20 Mbps
  const rtt = 40
  const queue: Block[] = []
  let chunks: RecordChunk[] = []
  let transfers: Transfer[] = []
  let timer: NodeJS.Timeout | undefined
  let due = 0
  function deliver() {
    timer = undefined
    while (queue.length) {
      const remaining = due - performance.now()
      if (remaining > 0) {
        timer = setTimeout(deliver, Math.max(1, Math.floor(remaining)))
        return
      }
      const next = queue.shift()
      if (!next || next.response.destroyed) continue
      const amount = next.body.subarray(next.offset, next.offset + 8192)
      next.response.write(amount)
      next.offset += amount.length
      chunks.push({
        time: performance.timeOrigin + performance.now(),
        bytes: amount.length,
        path: next.path,
      })
      if (next.offset === next.body.length) next.response.end()
      else queue.push(next)
      const upcoming = queue[0]
      if (upcoming) due += Math.min(8192, upcoming.body.length - upcoming.offset) / rate
    }
  }
  function schedule(body: Buffer, response: ServerResponse, path: string) {
    if (!body.length) {
      response.end()
      return
    }
    queue.push({ body, response, offset: 0, path })
    if (!timer) {
      due = performance.now() + Math.min(8192, body.length) / rate
      deliver()
    }
  }
  let fixture: Buffer | undefined
  if (wire) {
    const data = generated(30000, true, false).records
    const csv = `${[
      `${Object.keys(data[0].omm).join(',')},OBJECT_TYPE,OWNER`,
      ...data.map((r) => [...Object.values(r.omm), r.category, r.owner ?? ''].join(',')),
    ].join('\r\n')}\r\n`
    fixture =
      compression === 'br'
        ? brotliCompressSync(csv, { params: { [constants.BROTLI_PARAM_QUALITY]: 10 } })
        : gzipSync(csv, { level: 5 })
  }
  const server = createServer((req, res) => {
    if (
      req.method !== 'GET' ||
      req.headers.host !== `127.0.0.1:${port}` ||
      (req.headers.origin && req.headers.origin !== url)
    ) {
      res.writeHead(403)
      res.end()
      return
    }
    const path = req.url ?? '/'
    if (
      !/^\/(?:\?|assets\/|maps\/|api\/(?:manifest|snapshots\/ct-[a-f0-9]{32}|benchmark.csv)|leo-to-geo\.svg)/.test(
        path,
      )
    ) {
      res.writeHead(404)
      res.end()
      return
    }
    const start = performance.timeOrigin + performance.now()
    setTimeout(() => {
      if (res.destroyed) return
      function send(
        status: number,
        headers: Record<string, string | string[] | undefined>,
        body: Buffer,
      ) {
        const transfer = { path, start, end: 0, bytes: body.length }
        transfers.push(transfer)
        res.on('finish', () => {
          transfer.end = performance.timeOrigin + performance.now()
        })
        res.writeHead(status, headers)
        schedule(body, res, path)
      }
      if (path === '/api/benchmark.csv' && fixture) {
        send(
          200,
          {
            'content-type': 'text/csv',
            'content-encoding': compression,
            'content-length': String(fixture.length),
            'cache-control': 'private, max-age=7200, immutable',
          },
          fixture,
        )
        return
      }
      const headers: Record<string, string> = { 'accept-encoding': 'gzip' }
      if (req.headers['if-none-match']) headers['if-none-match'] = req.headers['if-none-match']
      const request = get(upstream + path, { headers }, (response) => {
        const parts: Buffer[] = []
        response.on('data', (bytes) => parts.push(bytes))
        response.on('end', () =>
          send(response.statusCode ?? 500, response.headers, Buffer.concat(parts)),
        )
      })
      request.on('error', () => {
        res.writeHead(502)
        res.end()
      })
    }, rtt)
  })
  await new Promise<void>((resolve, reject) => {
    server.on('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  return {
    url,
    reset() {
      chunks = []
      transfers = []
    },
    report(origin: number, pick: number, catalog: number) {
      return {
        bodyToPick: chunks.reduce((sum, c) => sum + (c.time <= origin + pick ? c.bytes : 0), 0),
        bodyToCatalog: chunks.reduce((sum, c) => sum + (c.time <= origin + catalog ? c.bytes : 0), 0),
        transfers: transfers.map((t) => ({
          path: t.path,
          bytes: t.bytes,
          start: t.start - origin,
          end: t.end - origin,
        })),
      }
    },
    close() {
      clearTimeout(timer)
      server.close()
      server.closeAllConnections()
    },
  }
}
