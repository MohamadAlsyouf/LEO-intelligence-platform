import { createOrbit, trajectory, passCoverage, eclipses, type SatRec } from '../physics'
import type { Request, Answer } from './analysis'
import { DAY } from './policy'
const port = self as unknown as DedicatedWorkerGlobalScope
let sat: SatRec
const send = (answer: Answer) => port.postMessage(answer)
port.onmessage = ({ data }: MessageEvent<Request>) => {
  const { type, generation } = data
  try {
    switch (data.type) {
      case 'select':
        sat = createOrbit(data.entry)
        break
      case 'track':
        send({ generation, type: 'track', samples: trajectory(sat, data.start, data.end) })
        break
      case 'eclipses':
        send({ generation, type: 'eclipses', intervals: eclipses(sat, data.start, data.end) })
        break
      case 'passes':
        send({
          generation,
          type: 'passes',
          ...passCoverage(sat, data.observer, data.start, data.start + DAY, data.threshold),
        })
        break
    }
  } catch {
    send({ generation, type: 'error', error: `Unable to calculate ${type} for this orbit.` })
  }
}
