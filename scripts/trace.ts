import type { Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

interface Event {
  ts: number
  tid: number
  pid: number
  ph: string
  name: string
  args?: { data?: Record<string, unknown> }
}

export async function presentationTrace<T>(page: Page, work: () => Promise<T>, phase: string) {
  const cdp = await page.context().newCDPSession(page)
  const complete = new Promise<string>((resolve) => {
    cdp.on('Tracing.tracingComplete', (e) => resolve(e.stream ?? ''))
  })
  const categories =
    'benchmark,viz,cc,devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing'
  await cdp.send('Tracing.start', {
    categories,
    transferMode: 'ReturnAsStream',
    streamFormat: 'json',
    options: 'record-continuously',
  })
  const workload = await work()
  await cdp.send('Tracing.end')
  const handle = await complete
  const chunks: Buffer[] = []
  for (;;) {
    const block = await cdp.send('IO.read', { handle, size: 1024 * 1024 })
    chunks.push(Buffer.from(block.data, block.base64Encoded ? 'base64' : 'utf8'))
    if (block.eof) break
  }
  await cdp.send('IO.close', { handle })
  const raw = Buffer.concat(chunks)
  // Retain the complete browser trace locally, never publish process metadata.
  await mkdir('.cache/traces', { recursive: true })
  await writeFile(`.cache/traces/${phase}.json.gz`, gzipSync(raw))
  const events: Event[] = JSON.parse(raw.toString()).traceEvents
  const groups = new Map<string, number[]>()
  const flags: Record<string, number> = {}
  for (const e of events) {
    const name = e.name
    if (
      !/present|FrameDisplayed|DrawFrame|DroppedFrame|FrameSequence|Display::DrawAndSwap$|SubmitCompositorFrame$|FrameReporter|PipelineReporter|FrameSkipped|SwapBuffers$|FrameDisplay/i.test(
        name,
      )
    )
      continue
    const key = `${name} [${e.ph}]`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)?.push(e.ts)
    if (/DroppedFrame/.test(name)) {
      const flag = JSON.stringify(e.args?.data ?? {}).slice(0, 180)
      flags[flag] = (flags[flag] ?? 0) + 1
    }
  }
  const counts = Object.fromEntries([...groups].map(([name, list]) => [name, list.length]))
  const candidates = [...groups].filter(
    ([key, events]) =>
      events.length > 20 &&
      /PresentedFrame|FramePresented|FrameDisplayed|DidPresentCompositorFrame|Display::DidReceivePresentationFeedback|PresentationFeedback|DrawFrame \[I\]|DroppedFrame/.test(
        key,
      ),
  )
  const timing = candidates.map(([key, ts]) => {
    const list = [...new Set(ts)].sort((a, b) => a - b)
    const elapsed = (list[list.length - 1] - list[0]) / 1000
    const ms = list.map((t) => (t - list[0]) / 1000)
    const gaps = ms
      .slice(1)
      .map((v, i) => v - ms[i])
      .sort((a, b) => a - b)
    return {
      key,
      n: list.length,
      elapsed,
      fps: ((list.length - 1) * 1000) / elapsed,
      p50: gaps[Math.ceil(0.5 * gaps.length) - 1],
      p95: gaps[Math.ceil(0.95 * gaps.length) - 1],
      p99: gaps[Math.ceil(0.99 * gaps.length) - 1],
      ms,
    }
  })
  const presentation = timing.map(({ ms, ...summary }) => summary)
  return { categories, workload, events: events.length, counts, presentation, timing, flags }
}
