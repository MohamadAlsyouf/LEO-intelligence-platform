import { describe, expect, it } from 'vitest'
import { AutoResolution } from '../src/scene/quality'

function profile(mobile = false) {
  const control = new AutoResolution()
  let wall = 1500
  function frames(dt: number, count: number) {
    for (let i = 0; i < count; i++) {
      wall += dt
      control.frame(wall, dt, mobile)
    }
    return control.scale
  }
  const rest = () => {
    wall += 1200
  }
  return { frames, rest }
}

describe('Auto drawing resolution', () => {
  it('ignores isolated delays and a suspended tab, then responds to missed deadlines', () => {
    const { frames } = profile()
    frames(16.7, 85)
    frames(2000, 1)
    expect(frames(72, 5)).toBe(1)
    frames(16.7, 84)
    expect(frames(24, 6)).toBe(0.85)
  })
  it('makes one adjustment under severe load and takes two clean windows per recovery step', () => {
    const { frames, rest } = profile()
    expect(frames(38, 89)).toBe(1)
    expect(frames(38, 1)).toBe(0.7)
    expect(frames(8, 120)).toBe(0.7) // cooldown
    rest()
    expect(frames(16.6, 90)).toBe(0.7)
    expect(frames(23, 90)).toBe(0.7)
    expect(frames(16.6, 179)).toBe(0.7)
    expect(frames(16.6, 1)).toBe(0.85)
    rest()
    expect(frames(16.6, 180)).toBe(1)
  })
  it('keeps a stable 30 fps phone at native cap and avoids immediately upscaling near the limit', () => {
    const { frames, rest } = profile(true)
    expect(frames(33.33, 180)).toBe(1)
    expect(frames(44, 90)).toBe(0.7)
    rest()
    expect(frames(32, 270)).toBe(0.7)
    expect(frames(16.6, 180)).toBe(0.85)
  })
})
