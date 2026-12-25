import { describe, expect, it } from 'vitest'
import { planGrblTape } from '../core/pipeline/grblTape'
import { MockGrbl } from '../output/grbl/mock'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { AX4 } from '../store/profiles'
import { inTheWay, magnetPlaces, pointTape } from './magnets'
import { outlineProfile } from './outline'

const PAPER = { width: 297, height: 210 }
const line = (...points: [number, number][]) => ({ points: points.map(([x, y]) => ({ x, y })), pen: 0, reversible: true })
// In page space, where the bed's height is 210: y counts from the far side.
const tapeOf = (...strokes: ReturnType<typeof line>[]) => planGrblTape(strokes, AX4)

const toSegment = (p: { x: number; y: number }, ax: number, ay: number, bx: number, by: number) => {
  const [dx, dy] = [bx - ax, by - ay]
  const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - ax - dx * t, p.y - ay - dy * t)
}

const ROOM = 10
const at = (tape: ReturnType<typeof tapeOf>, radius = 5, count = 4, room = ROOM, paper = PAPER) => magnetPlaces([tape], paper, { radius, room, count })

describe('magnet places', () => {
  it('uses the corners of an empty page, but never the one the pen starts from', () => {
    const places = at(tapeOf())
    expect(places).toContainEqual({ x: 292, y: 5 })
    expect(places).toContainEqual({ x: 292, y: 205 })
    expect(places).toContainEqual({ x: 5, y: 205 })
    for (const p of places) expect(Math.hypot(p.x, p.y)).toBeGreaterThanOrEqual(5 + ROOM)
  })

  it('keeps the pen holder clear of them on every move, raised ones and the way home too', () => {
    const tape = tapeOf(line([60, 40], [240, 42], [240, 150]), line([70, 60], [90, 160], [150, 100]))
    const places = at(tape, 6, 8)
    expect(places.length).toBeGreaterThanOrEqual(3)
    for (const p of places) {
      let [x, y, nearest] = [0, 0, Infinity]
      for (let i = 0; i < tape.length; i++) {
        nearest = Math.min(nearest, toSegment(p, x, y, tape.x[i], tape.y[i]))
        ;[x, y] = [tape.x[i], tape.y[i]]
      }
      expect(nearest).toBeGreaterThanOrEqual(6 + ROOM)
    }
  })

  it('stays clear of the straight way home from anywhere, which Stop and Resume take', () => {
    // An arc around the corner: the drawing itself never comes near the middle of the sheet.
    const arc: [number, number][] = []
    for (let a = 0; a <= 90; a += 3) arc.push([180 * Math.cos((a * Math.PI) / 180), 210 - 180 * Math.sin((a * Math.PI) / 180)])
    const tape = tapeOf(line(...arc))
    const places = at(tape, 5, 8)
    expect(places.length).toBeGreaterThan(0)
    for (const p of places)
      for (const [x, y] of arc) expect(toSegment(p, 0, 0, x, 210 - y)).toBeGreaterThanOrEqual(5 + ROOM - 0.01)
  })

  it('lets one hang over the edge of the paper, by half at most, when the margin is narrow', () => {
    const frame = line([14, 14], [283, 14], [283, 196], [14, 196], [14, 14])
    const places = at(tapeOf(frame), 5, 4)
    expect(places.length).toBeGreaterThan(0)
    for (const p of places) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(297)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(210)
    }
  })

  it('has to suit every page of the print', () => {
    const first = tapeOf(line([20, 40], [100, 40]))
    const second = tapeOf(line([280, 8], [292, 8]))
    const nearest = (places: { x: number; y: number }[]) => Math.min(...places.map((p) => toSegment(p, 280, 202, 292, 202)))
    expect(nearest(at(first))).toBeLessThan(5 + ROOM)
    expect(nearest(magnetPlaces([first, second], PAPER, { radius: 5, room: ROOM, count: 4 }))).toBeGreaterThanOrEqual(5 + ROOM)
  })

  it('finds none on a full page', () => {
    const rows = []
    for (let y = 0; y <= 210; y += 4) rows.push(line([0, y], [297, y]))
    expect(at(tapeOf(...rows))).toEqual([])
  })

  it('finds up to fourteen, and adding one leaves the others where they are', () => {
    const text = tapeOf(line([40, 40], [250, 40], [250, 170], [40, 170], [40, 40]))
    const all = at(text, 5, 14)
    expect(all).toHaveLength(14)
    for (let n = 1; n < 14; n++) expect(at(text, 5, n)).toEqual(all.slice(0, n))
    // Near an edge, where they hold the paper and not the middle of it.
    for (const p of all) expect(Math.min(p.x, p.y, 297 - p.x, 210 - p.y)).toBeLessThanOrEqual(20)
  })

  it('does not let them overlap', () => {
    const places = at(tapeOf(), 10, 14, 5, { width: 80, height: 80 })
    expect(places.length).toBeGreaterThan(1)
    for (const a of places) for (const b of places) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(20)
  })
})

describe('showing a place with the pen', () => {
  it('says which other magnets are in the way of the pen', () => {
    const places = [{ x: 292, y: 205 }, { x: 146, y: 102 }, { x: 292, y: 5 }]
    expect(inTheWay(places, 0, 15)).toEqual([1])
    expect(inTheWay(places, 2, 15)).toEqual([])
  })

  const show = (go: boolean) => {
    const t = new MockGrbl({ dialect: '0.9' })
    const waits: string[] = []
    const moves = () => t.sent.filter((l) => /^G[01] X/.test(l))
    const run = new GrblRun(pointTape({ x: 40, y: 30 }), new Grbl(t), outlineProfile(AX4), {
      onProgress() {}, onDist() {}, onPaused() {}, onResumed() {},
      prompt: async () => {
        waits.push(moves().at(-1)!)
        return go
      },
    }, { slowTravel: 3000 })
    return { t, run, waits, moves }
  }

  it('waits above it with the pen up, then goes back to the corner', async () => {
    const { t, run, waits, moves } = show(true)
    expect(await run.run()).toBe('done')
    expect(waits).toEqual(['G1 X40.000 Y30.000 F3000'])
    expect(t.sent.filter((l) => /^M[34]\b/.test(l))).not.toContain('M3 S255')
    expect(moves().at(-1)).toBe('G1 X0.000 Y0.000 F3000')
    expect(run.atStart).toBe(true)
  })

  it('goes back when stopped there', async () => {
    const { run } = show(false)
    expect(await run.run()).toBe('cancelled')
    expect(run.atStart).toBe(true)
  })
})
