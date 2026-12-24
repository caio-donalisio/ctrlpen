import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emitGrbl } from '../core/pipeline/emitGrbl'
import { planGrblTape } from '../core/pipeline/grblTape'
import type { Geometry, GrblProfile } from '../core/types'
import { MockGrbl } from '../output/grbl/mock'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { AX4 } from '../store/profiles'
import { calibrationTape, correctedStretch, liftTest, LIFT_WAITS, lineTest, PAIR_GAPS, safeSpeed, safeWait, sheetFor, sizeTest, speedTest, STRIP_SPEEDS } from './calibration'
import { DEFAULT_FILL, restyle } from './fills'

const topLeft: GrblProfile = { ...structuredClone(AX4), origin: 'top-left' }
const moves = (gcode: string) =>
  [...gcode.matchAll(/^G[01] X(\S+) Y(\S+)/gm)].map((m) => [Number(m[1]), Number(m[2])])

const all = (p: GrblProfile) => [speedTest(p), sizeTest(p), lineTest(p), liftTest(p)]

type Box = [number, number, number, number]
/** The part of the bed a drawing covers, in machine mm from the starting corner. */
function box(drawing: Geometry, profile: GrblProfile): Box {
  const tape = planGrblTape(drawing, profile)
  const at = [...tape.x.keys()].filter((i) => tape.penDown[i])
  const [xs, ys] = [at.map((i) => tape.x[i]), at.map((i) => tape.y[i])]
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
/** No box touches another or the edge of the sheet. */
function apart(boxes: Box[], width: number, height: number) {
  boxes.forEach(([x0, y0, x1, y1], i) => {
    expect(Math.min(x0, y0, width - x1, height - y1)).toBeGreaterThanOrEqual(9.9)
    for (const [u0, v0, u1, v1] of boxes.slice(i + 1))
      expect(Math.max(u0 - x1, x0 - u1, v0 - y1, y0 - v1)).toBeGreaterThanOrEqual(5)
  })
}

describe('the calibration drawings', () => {
  it('draw each strip at its own speed, slowest first', () => {
    const feeds = speedTest(AX4).flatMap((s) => (s.feed ? [s.feed] : []))
    expect([...new Set(feeds)]).toEqual(STRIP_SPEEDS)
    const gcode = emitGrbl(planGrblTape(speedTest(AX4), AX4), AX4)
    for (const speed of STRIP_SPEEDS) expect(gcode).toContain(`F${speed}.000`)
  })

  for (const profile of [AX4, topLeft])
    it(`each have their own place on one sheet (${profile.origin})`, () => {
      expect(sheetFor(profile.bed)).toBe('sideways')
      apart(all(profile).map((d) => box(d, profile)), 297, 210)
    })

  it('use an upright sheet on a narrow bed', () => {
    const narrow = { ...AX4, bed: { width: 210, height: 297 } }
    expect(sheetFor(narrow.bed)).toBe('upright')
    apart(all(narrow).map((d) => box(d, narrow)), 210, 297)
  })

  it('need a sheet each on a small bed, and are refused on a tiny one', () => {
    const small = { ...AX4, bed: { width: 200, height: 150 } }
    expect(sheetFor(small.bed)).toBe('each')
    for (const d of all(small)) apart([box(d, small)], 200, 150)
    expect(sheetFor({ width: 100, height: 100 })).toBeNull()
  })

  it('fit a kit with a 280 x 200 mm bed on one sheet', () => {
    expect(sheetFor({ width: 280, height: 200 })).toBe('sideways')
  })

  it('shorten one wait of the pen at a time', () => {
    const lines = emitGrbl(calibrationTape('lift', AX4), AX4).split('\n')
    const waits = (s: number) =>
      lines.flatMap((l, i) => (l === `M3 S${s}` ? [Math.round(Number(lines[i + 1].slice(4)) * 1000)] : []))
    const [lower, raise] = [waits(255), waits(0).slice(1)] // the first is the pen going up before anything
    for (const w of LIFT_WAITS) {
      const [low, high] = [lower, raise].map((all) => [...all.keys()].filter((i) => all[i] === w))
      expect(low.filter((i) => raise[i] === 500)).toHaveLength(6)
      expect(high.filter((i) => lower[i] === 500)).toHaveLength(6)
    }
  })

  it('leave the waits of other drawings as set', () => {
    expect(emitGrbl(calibrationTape('size', AX4), AX4)).not.toMatch(/G4 P(?!0\.300)/)
  })

  it('draw pairs of lines at the distances asked about', () => {
    const pairs = lineTest(AX4).filter((s) => s.points.length === 2 && Math.abs(s.points[0].y - s.points[1].y) === 12)
    const gaps = PAIR_GAPS.map((_, i) => pairs[2 * i + 1].points[0].x - pairs[2 * i].points[0].x)
    gaps.forEach((g, i) => expect(g).toBeCloseTo(PAIR_GAPS[i], 6))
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

  it('waits a little longer than the shortest good wait', () => {
    expect(safeWait(100)).toBe(130)
    expect(safeWait(400)).toBe(500)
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

describe('the thickness of the pen', () => {
  const dark = { pattern: 'lines', angle: 45, spacing: 0.6, stroke: false } as const
  it('is the closest that fill lines get', () => {
    const style = { ...DEFAULT_FILL, darkness: 200 }
    expect(restyle(dark, style).spacing).toBe(0.3)
    expect(restyle(dark, { ...style, lineMm: 0.5 }).spacing).toBe(0.5)
    expect(restyle(dark, { ...DEFAULT_FILL, lineMm: 0.5 }).spacing).toBe(0.6)
  })

  it('is how wide lines are shown', async () => {
    const { displayPenWidthMm, lineWidthOf } = await import('../canvas/penWidth')
    expect(lineWidthOf(AX4)).toBe(0.4)
    expect(displayPenWidthMm(1, false, lineWidthOf({ ...AX4, lineMm: 0.7 }))).toBe(0.7)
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
    saveCalibration({ waits: { raiseMs: 130, lowerMs: 190 } })
    const [saved] = useLibrary.getState().customProfiles as GrblProfile[]
    expect(saved.pen).toEqual({ mode: 'servo', upS: 10, downS: 200, raiseMs: 130, lowerMs: 190 })
    expect(saved.stretch).toEqual({ x: 1.01, y: 1 })
  })

  it('survives being stored', async () => {
    const { sanitizeProfile } = await import('../store/persistence/schema')
    expect(sanitizeProfile({ ...AX4, stretch: { x: 1.01, y: 1 } })).toMatchObject({ stretch: { x: 1.01, y: 1 } })
    expect(sanitizeProfile({ ...AX4, stretch: { x: 7, y: 'no' } })).toMatchObject({ stretch: { x: 1.1, y: 1 } })
    expect(sanitizeProfile(AX4)).not.toHaveProperty('stretch')
    expect(sanitizeProfile({ ...AX4, lineMm: 0.5 })).toMatchObject({ lineMm: 0.5 })
    expect(sanitizeProfile({ ...AX4, lineMm: 'x' })).not.toHaveProperty('lineMm')
  })
})
