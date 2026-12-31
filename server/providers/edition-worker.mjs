import { parentPort, workerData } from 'node:worker_threads'
import { tsImport } from 'tsx/esm/api'

// Start with a clean loader, independent of CLI flags used by the parent.
const { indexEditions } = await tsImport('./editions.ts', import.meta.url)
parentPort.postMessage(await indexEditions(workerData.dir, workerData.files))
