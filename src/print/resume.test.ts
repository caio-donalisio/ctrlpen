import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planGrblTape, type GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { Geometry } from '../core/types'
import { MockGrbl } from '../output/grbl/mock'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { AX4 } from '../store/profiles'
import { clearProgress, progressOf, resumeTape, saveProgress, tapeSignature } from './resume'

const profile = { ...structuredClone(AX4), origin: 'top-left' as const }
/** Three 40 mm lines, drawn in 10 mm steps. */
const lines: Geometry = [0, 1, 2].map((n) => ({
  points: [0, 10, 20, 30, 40].map((x) => ({ x, y: n * 10 })),
  pen: 0,
  reversible: false,
}))
const tape = planGrblTape(lines, profile)

const inked = (t: GrblTape) =>
  Array.from({ length: t.length }, (_, i) => i)
    .filter((i) => t.kind[i] === SEG.motion && t.penDown[i])
    .map((i) => `${t.x[i - 1]},${t.y[i - 1]}>${t.x[i]},${t.y[i]}`)

describe('resumeTape', () => {
  // Second line: 40 drawn + about 41.2 back to its start; 25 mm into it.
  const secondLine = 40 + Math.hypot(40, 10)

  it('picks up a little before the point it reached, and draws all the rest', () => {
    const rest = resumeTape(tape, secondLine + 25)
    expect(inked(rest)[0]).toBe('20,10>30,10')
    expect(inked(rest)).toEqual(inked(tape).slice(6))
  })

  it('goes back a step when it had only just passed a corner', () => {
    expect(inked(resumeTape(tape, secondLine + 21))[0]).toBe('10,10>20,10')
  })

  it('travels there with the pen up, then lowers it', () => {
    const rest = resumeTape(tape, secondLine + 25)
    const down = rest.kind.indexOf(SEG.penDown)
    expect(rest.kind[0]).toBe(SEG.penUp)
    expect([rest.x[down], rest.y[down]]).toEqual([20, 10])
    expect([...rest.penDown.slice(0, down)].every((d) => d === 0)).toBe(true)
  })

  it('does not lower the pen when it stopped between lines', () => {
    const rest = resumeTape(tape, 40 + 20)
    expect(rest.kind.indexOf(SEG.penDown)).toBeGreaterThan(1)
    expect(inked(rest)).toEqual(inked(tape).slice(4))
  })

  it('keeps counting progress from where it was', () => {
    const rest = resumeTape(tape, secondLine + 25)
    expect(rest.totalDist).toBe(tape.totalDist)
    expect(rest.dist[0]).toBeCloseTo(secondLine + 20, 3)
    expect([...rest.dist].every((d, i) => i === 0 || d >= rest.dist[i - 1])).toBe(true)
  })

  it('together, a stopped plot and its continuation leave no gap', async () => {
    let reached = 0
    const hooks = {
      onProgress() {},
      onDist: (mm: number) => (reached = mm),
      onPaused() {},
      onResumed() {},
      prompt: async () => true,
    }
    const board = () => new MockGrbl({ dialect: '0.9', ackDelayMs: (l) => (/^G[01] /.test(l) ? 60 : 0) })
    const first = board()
    const run = new GrblRun(tape, new Grbl(first), profile, hooks)
    const ended = run.run()
    await vi.waitFor(() => expect(reached).toBeGreaterThan(50), { timeout: 4000 })
    run.requestCancel()
    expect(await ended).toBe('cancelled')

    const second = board()
    const rest = resumeTape(tape, reached)
    expect(await new GrblRun(rest, new Grbl(second), profile, hooks).run()).toBe('done')
    const covered = new Set([...inked(tape).filter((_, i) => i < inked(tape).length - inked(rest).length), ...inked(rest)])
    expect(covered.size).toBe(inked(tape).length)
    expect(reached).toBeCloseTo(tape.totalDist, 1)
  })
})

describe('tapeSignature', () => {
  it('changes with the drawing but not with speed or pen height', () => {
    const faster = { ...profile, feeds: { travel: 1, draw: 2 }, pen: { ...profile.pen, downS: 99 } as typeof profile.pen }
    expect(tapeSignature(planGrblTape(lines, faster))).toBe(tapeSignature(tape))
    const moved = structuredClone(lines)
    moved[2].points[4].x += 0.5
    expect(tapeSignature(planGrblTape(moved, profile))).not.toBe(tapeSignature(tape))
  })
})

describe('saved progress', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    })
  })
  const at = (dist: number) => ({ dist, total: 100, signature: 's' })

  it('is kept per document until cleared', () => {
    saveProgress('a', at(40))
    saveProgress('b', at(60))
    clearProgress('a')
    expect([progressOf('a'), progressOf('b')]).toEqual([null, at(60)])
  })

  it('is not offered when nothing or everything was drawn', () => {
    for (const d of [0, 0.5, 100]) {
      saveProgress('a', at(d))
      expect(progressOf('a')).toBeNull()
    }
  })

  it('ignores broken data', () => {
    localStorage.setItem('pp-progress', '{"a":{"dist":"x"}}')
    expect(progressOf('a')).toBeNull()
  })
})
