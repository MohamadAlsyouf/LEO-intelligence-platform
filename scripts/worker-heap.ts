import type { Browser } from '@playwright/test'

type Heap = {
  usedSize: number
  totalSize: number
  backingStorageSize: number
  embedderHeapUsedSize?: number
}

// A page's Runtime.getHeapUsage omits its dedicated workers. Attach only to
// the one population worker owned by this local benchmark, never the browser
// the user is working in. The short-lived analysis workers are counted separately.
export async function populationHeap(browser: Browser, origin: string) {
  const session = await browser.newBrowserCDPSession()
  const targets = await session.send('Target.getTargets')
  const catalog = targets.targetInfos.find(
    (t) => t.type === 'worker' && t.url.startsWith(`${origin}/assets/population.worker-`),
  )
  if (!catalog) {
    await session.detach()
    throw Error('Population worker not visible to the measurement session')
  }
  const { sessionId } = await session.send('Target.attachToTarget', {
    targetId: catalog.targetId,
    flatten: false,
  })
  let id = 0
  type Result = { id?: number; error?: { message: string }; result?: unknown }
  type Event = { sessionId: string; message: string }
  function request(method: string) {
    const ticket = ++id
    return new Promise<unknown>((resolve, reject) => {
      const incoming = (event: Event) => {
        if (event.sessionId !== sessionId) return
        const answer = JSON.parse(event.message) as Result
        if (answer.id !== ticket) return
        cleanup()
        if (answer.error) reject(Error(answer.error.message))
        else resolve(answer.result)
      }
      const timeout = setTimeout(() => {
        cleanup()
        reject(Error('No worker measurement response'))
      }, 4000)
      function cleanup() {
        clearTimeout(timeout)
        session.off('Target.receivedMessageFromTarget', incoming)
      }
      session.on('Target.receivedMessageFromTarget', incoming)
      session
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({ id: ticket, method }),
        })
        .catch((e) => {
          cleanup()
          reject(e)
        })
    })
  }
  return {
    read: async () => (await request('Runtime.getHeapUsage')) as Heap,
    gc: () => request('HeapProfiler.collectGarbage'),
    close: async () => {
      await session.send('Target.detachFromTarget', { sessionId })
      await session.detach()
    },
  }
}
