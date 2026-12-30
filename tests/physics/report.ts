import { mkdirSync, writeFileSync } from 'node:fs'
import { displayReport } from './display'
import { skyfield, vallado } from './reference'

const directory = new URL('../../docs/results/', import.meta.url)
mkdirSync(directory, { recursive: true })
const valladoResults = vallado()
const iss = skyfield()
const data = { engine: 'satellite.js 7.2.0', node: process.version, vallado: valladoResults, iss }
writeFileSync(new URL('physics.json', directory), `${JSON.stringify(data)}\n`)
console.log(valladoResults.maximum, iss.residuals)
const display = displayReport()
writeFileSync(new URL('physics-display.json', directory), `${JSON.stringify(display, null, 2)}\n`)
console.log(display.leo, display.deep)
