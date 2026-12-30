import { describe, it, expect } from 'vitest'
import { Vector3 } from 'three'
import { createOrbit, fixed, gmst, historicalISS, surface, trajectory } from '../src/physics'
import { world } from '../src/scene/spatial'
import { Track } from '../src/scene/traffic'

const t = Date.UTC(2014, 0, 23)
const samples = trajectory(createOrbit(historicalISS()), t - 2800000, t + 2800000)

describe('projected orbit and ground line strips', () => {
  it.each([false, true])(
    'uses physical centers and relative times across midnight (ground %s)',
    (ground) => {
      const track = new Track(ground)
      expect(samples.length).toBeGreaterThan(100)
      track.set(true, samples, t, gmst(t), 1440, 900)
      const g = track.line.geometry
      const uniforms = track.line.material.uniforms
      expect(g.drawRange.count).toBe(6 * (samples.length - 1))
      expect(track.line.visible).toBe(true)
      expect(track.line.material.depthTest).toBe(true)
      expect(track.line.material.depthWrite).toBe(false)
      const point = new Vector3()
      let metres = 0,
        timeError = 0,
        badTangents = 0
      for (const [width, height, at] of [
        [1440, 900, t],
        [390, 844, t + 1000000],
      ]) {
        // Same samples reused while resizing and advancing the common rotation.
        track.set(true, samples, at, gmst(at), width, height)
        track.line.updateMatrixWorld()
        expect(uniforms.viewport.value.toArray()).toEqual([width, height])
        expect(uniforms.now.value).toBe((at - samples[0].t) / 1000)
        for (const [i, s] of samples.entries()) {
          const anchor = ground
            ? world(surface({ ...s, height: 0 })).multiplyScalar(1.00065)
            : world(fixed(s.position, at))
          for (const idx of [2 * i, 2 * i + 1]) {
            point.fromBufferAttribute(g.attributes.position, idx).applyMatrix4(track.line.matrixWorld)
            metres = Math.max(metres, anchor.distanceTo(point) * 6378137)
            const sec = g.attributes.seconds.getX(idx)
            timeError = Math.max(timeError, Math.abs(sec * 1000 + samples[0].t - s.t))
            if (!(point.fromBufferAttribute(g.attributes.direction, idx).length() > 0)) badTangents++
          }
        }
      }
      expect(metres).toBeLessThan(1)
      expect(timeError).toBeLessThan(0.5)
      expect(badTangents).toBe(0)
      track.set(true, samples, t + 3000000, gmst(t), 390, 844)
      expect(track.line.visible).toBe(false)
      track.set(true, [], t, gmst(t), 390, 844)
      expect(track.line.visible).toBe(false)
      track.set(false, samples, t, gmst(t), 390, 844)
      expect(track.line.visible).toBe(false)
      track.dispose()
    },
  )
})
