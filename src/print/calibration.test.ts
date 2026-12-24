import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emitGrbl } from '../core/pipeline/emitGrbl'
import { planGrblTape } from '../core/pipeline/grblTape'
import type { GrblProfile } from '../core/types'
import { MockGrbl } from '../output/grbl/mock'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { AX4 } from '../store/profiles'
import { CALIBRATION_FITS, correctedStretch, safeSpeed, sizeTest, speedTest, STRIP_SPEEDS } from './calibration'

const topLeft: GrblProfile = { ...structuredClone(AX4), origin: 'top-left' }
const moves = (gcode: string) =>
  [...gcode.matchAll(/^G[01] X(\S+) Y(\S+)/gm)].map((m) => [Number(m[1]), Number(m[2])])

describe('the calibration drawings', () => {
  it('draw each strip at its own speed, slowest first', () => {
    const feeds = speedTest(AX4).flatMap((s) => (s.feed ? [s.feed] : []))
    expect([...new Set(feeds)]).toEqual(STRIP_SPEEDS)
    const gcode = emitGrbl(planGrblTape(speedTest(AX4), AX4), AX4)
    for (const speed of STRIP_SPEEDS) expect(gcode).toContain(`F${speed}.000`)
  })

  for (const profile of [AX4, topLeft])
    it(`stay close to the starting corner (${profile.origin})`, () => {
      for (const drawing of [speedTest(profile), sizeTest(profile)])
        for (const [x, y] of moves(emitGrbl(planGrblTape(drawing, profile), profile))) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(CALIBRATION_FITS.width)
          expect(y).toBeLessThanOrEqual(CALIBRATION_FITS.height)
        }
    })

  it('draw the same 100 mm square first and last', () => {
    const drawing = sizeTest(AX4)
    const first = drawing[0].points
    expect(drawing.at(-1)!.points).toEqual(first)
    const size = (k: 'x' | 'y') => Math.max(...first.map((p) => p[k])) - Math.min(...first.map((p) => p[k]))
    expect([size('x'), size('y')]).toEqual([100, 100])
  })
})

describe('what is worked out from them', () => {
  it('leaves a margin below the fastest good strip', () => {
    expect(safeSpeed(1500)).toBe(1200)
    expect(safeSpeed(3000)).toBe(2400)
  })

  it('stretches a side that came out short, on top of an earlier correction', () => {
    expect(correctedStretch(undefined, { a: 98, b: 100 })).toEqual({ x: 100 / 98, y: 1 })
    expect(correctedStretch({ x: 1.02, y: 1 }, { a: 101, b: 100 })!.x).toBeCloseTo(1.0099, 4)
  })

  it('refuses a size too far off to be a small error', () => {
    expect(correctedStretch(undefined, { a: 50, b: 100 })).toBeNull()
    expect(correctedStretch(undefined, { a: NaN, b: 100 })).toBeNull()
  })
})

describe('a size correction', () => {
  const profile: GrblProfile = { ...topLeft, stretch: { x: 1.02, y: 0.99 } }
  const line = [{ points: [{ x: 0, y: 0 }, { x: 40, y: 20 }], pen: 0, reversible: false }]

  it('is applied to what is sent', () => {
    expect(moves(emitGrbl(planGrblTape(line, profile), profile))).toContainEqual([40.8, 19.8])
  })

  it('does not disturb following the pen', async () => {
    const tape = planGrblTape(line, profile)
    let reached = 0
    const grbl = new Grbl(new MockGrbl({ dialect: '0.9', ackDelayMs: (l) => (/^G[01]/.test(l) ? 250 : 0) }))
    await new GrblRun(tape, grbl, profile, {
      onProgress() {}, onPaused() {}, onResumed() {}, prompt: async () => true, onDist: (mm) => (reached = mm),
    }).run()
    expect(reached).toBeCloseTo(tape.totalDist, 1)
  })
})

describe('saving the result', () => {
  beforeEach(() => {
    vi.resetModules()
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
  })

  it('is found by the next print to the same plotter, also when saved twice', async () => {
    const { saveCalibration, rememberPlotter } = await import('./saveCalibration')
    const { useDoc } = await import('../store/document')
    const { useLibrary } = await import('../store/library')
    const { choosePrintProfile } = await import('./inbox')
    useDoc.setState({ profile: structuredClone(AX4) })
    rememberPlotter('My Plotter')
    saveCalibration({ feeds: { ...AX4.feeds, draw: 1200 } })
    saveCalibration({ stretch: { x: 1.01, y: 1 } })
    const { customProfiles } = useLibrary.getState()
    expect(customProfiles).toHaveLength(1)
    const next = choosePrintProfile(customProfiles, { name: 'My Plotter', preset: 'ax4' }) as GrblProfile
    expect(next.feeds.draw).toBe(1200)
    expect(next.stretch).toEqual({ x: 1.01, y: 1 })
    expect(useDoc.getState().profile).toMatchObject({ id: next.id, stretch: next.stretch })
  })

  it('does not overwrite other settings of a saved profile', async () => {
    const { saveCalibration, rememberPlotter } = await import('./saveCalibration')
    const { useDoc } = await import('../store/document')
    const { useLibrary } = await import('../store/library')
    useLibrary.getState().addProfile({ ...structuredClone(AX4), pen: { mode: 'servo', upS: 10, downS: 200, raiseMs: 500, lowerMs: 400 } }, 'My Plotter')
    rememberPlotter('My Plotter')
    useDoc.setState({ profile: structuredClone(AX4) }) // a page from before it was saved
    saveCalibration({ stretch: { x: 1.01, y: 1 } })
    const [saved] = useLibrary.getState().customProfiles as GrblProfile[]
    expect(saved.pen).toMatchObject({ raiseMs: 500 })
    expect(saved.stretch).toEqual({ x: 1.01, y: 1 })
  })

  it('survives being stored', async () => {
    const { sanitizeProfile } = await import('../store/persistence/schema')
    expect(sanitizeProfile({ ...AX4, stretch: { x: 1.01, y: 1 } })).toMatchObject({ stretch: { x: 1.01, y: 1 } })
    expect(sanitizeProfile({ ...AX4, stretch: { x: 7, y: 'no' } })).toMatchObject({ stretch: { x: 1.1, y: 1 } })
    expect(sanitizeProfile(AX4)).not.toHaveProperty('stretch')
  })
})
