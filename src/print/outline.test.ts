import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planGrblTape } from '../core/pipeline/grblTape'
import type { GrblProfile } from '../core/types'
import { MockGrbl, type MockGrblOptions } from '../output/grbl/mock'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { AX4 } from '../store/profiles'
import { outlineProfile, outlineTape, OUTLINE_SPEED } from './outline'
import { nextPageOf, paperOf, placePaper, rememberPaper } from './paper'

const SIDEWAYS = { width: 297, height: 210 }
const zPen: GrblProfile = { ...structuredClone(AX4), pen: { mode: 'z', up: 5, down: -1 } as GrblProfile['pen'] }

function trace(paper = SIDEWAYS, profile: GrblProfile = AX4, opts: MockGrblOptions = {}) {
  const t = new MockGrbl({ dialect: '0.9', ...opts })
  const p = outlineProfile(profile)
  const events: string[] = []
  const hooks = {
    onProgress() {},
    onDist() {},
    onPaused: () => events.push('paused'),
    onResumed: () => events.push('resumed'),
    prompt: async () => true,
  }
  const run = new GrblRun(outlineTape(paper, p), new Grbl(t), p, hooks, { slowTravel: OUTLINE_SPEED, holdToPause: true })
  return { t, run, events }
}
const xy = (lines: string[]) =>
  lines.flatMap((l) => {
    const m = l.match(/^G[01] X(\S+) Y(\S+)/)
    return m ? [[+m[1], +m[2]]] : []
  })

describe('paper outline', () => {
  it('never lowers the pen', async () => {
    // Even when the profile's own start and end commands would.
    const servo = { ...structuredClone(AX4), preamble: 'M3 S255', postamble: 'M3 S255' }
    const a = trace(SIDEWAYS, servo)
    await a.run.run()
    expect(a.t.sent.filter((l) => /^M[34]\b/.test(l))).toEqual(['M3 S0'])

    const b = trace(SIDEWAYS, zPen)
    await b.run.run()
    expect(b.t.sent.filter((l) => /^G[01] .*Z/.test(l))).toEqual(['G0 Z5.000'])
  })

  it('lifts the pen before the first move', async () => {
    const { t, run } = trace()
    await run.run()
    expect(t.sent.indexOf('M3 S0')).toBeLessThan(t.sent.findIndex((l) => /^G[01] X/.test(l)))
  })

  it('visits the four corners and returns to the start', async () => {
    const { t, run } = trace()
    expect(await run.run()).toBe('done')
    const corners = xy(t.sent).filter(([x, y]) => (x === 0 || x === 297) && (y === 0 || y === 210))
    expect(corners).toEqual([[297, 0], [297, 210], [0, 210], [0, 0]])
  })

  it('moves slowly', async () => {
    const { t, run } = trace()
    await run.run()
    const moves = t.sent.filter((l) => /X/.test(l) && /^G[01]\b/.test(l))
    expect(moves.length).toBeGreaterThan(4)
    for (const m of moves) expect(m).toMatch(/^G1 X\S+ Y\S+ F1500$/)
  })

  it('stays on the bed', () => {
    const tape = outlineTape({ width: 420, height: 297 }, AX4)
    expect([Math.max(...tape.x), Math.max(...tape.y)]).toEqual([300, 210])
  })

  it('can be stopped', async () => {
    const { t, run } = trace(SIDEWAYS, AX4, { ackDelayMs: (l) => (/^G1/.test(l) ? 10 : 0) })
    const done = run.run()
    await vi.waitFor(() => expect(xy(t.sent).length).toBeGreaterThan(3))
    run.requestCancel()
    expect(await done).toBe('cancelled')
    expect(t.resetWhileMoving).toBe(false)
    expect(t.sent.slice(-4)).toEqual(['M3 S0', 'G4 P0.300', 'G0 X0 Y0', 'M5'])
  })

  describe.each(['0.9', '1.1'] as const)('on a %s board that buffers the whole outline', (dialect) => {
    const slow = { dialect, bufferedMoveMs: 40 }
    const allSent = (t: MockGrbl) => vi.waitFor(() => expect(xy(t.sent)).toHaveLength(22))

    it('pauses at once and resumes', async () => {
      const { t, run, events } = trace(SIDEWAYS, AX4, slow)
      const done = run.run()
      await allSent(t)
      run.requestPause()
      await vi.waitFor(() => expect(events).toEqual(['paused']), { timeout: 600 })
      expect(await Promise.race([done, new Promise((r) => setTimeout(() => r('still held'), 1000))])).toBe('still held')
      run.requestResume()
      expect(await done).toBe('done')
      expect(events).toEqual(['paused', 'resumed'])
    })

    it('can be stopped after everything was sent', async () => {
      const { t, run } = trace(SIDEWAYS, AX4, slow)
      const done = run.run()
      await allSent(t)
      run.requestCancel()
      expect(await done).toBe('cancelled')
      expect(t.sent.slice(-4)).toEqual(['M3 S0', 'G4 P0.300', 'G0 X0 Y0', 'M5'])
    })

    it('can be stopped while paused', async () => {
      const { t, run, events } = trace(SIDEWAYS, AX4, slow)
      const done = run.run()
      await allSent(t)
      run.requestPause()
      await vi.waitFor(() => expect(events).toEqual(['paused']))
      run.requestCancel()
      expect(await done).toBe('cancelled')
      expect(t.sent.slice(-4)).toEqual(['M3 S0', 'G4 P0.300', 'G0 X0 Y0', 'M5'])
    })
  })

  it('leaves the travels of a normal plot as rapids', async () => {
    const t = new MockGrbl({ dialect: '0.9' })
    const tape = planGrblTape([{ points: [{ x: 5, y: 5 }, { x: 9, y: 5 }], pen: 0, reversible: true }], AX4)
    const hooks = { onProgress() {}, onDist() {}, onPaused() {}, onResumed() {}, prompt: async () => true }
    await new GrblRun(tape, new Grbl(t), AX4, hooks).run()
    const moves = t.sent.filter((l) => /^G[01] X/.test(l))
    expect(moves).toContain('G1 X9.000 Y205.000 F750.000')
    const travels = moves.filter((l) => l !== 'G1 X9.000 Y205.000 F750.000')
    expect(travels).toContain('G0 X5.000 Y205.000')
    for (const l of travels) expect(l).toMatch(/^G0 X\S+ Y\S+$/)
  })
})

describe('placePaper', () => {
  it('turns the sheet like the printed page, and says when it is cut', () => {
    const bed = { width: 300, height: 210 }
    expect(placePaper({ widthMm: 210, heightMm: 297 }, bed)).toEqual({ width: 297, height: 210, cut: false })
    expect(placePaper({ widthMm: 210.02, heightMm: 297.02 }, bed)).toEqual({ width: 297.02, height: 210, cut: false })
    expect(placePaper({ widthMm: 420, heightMm: 297 }, bed)).toEqual({ width: 300, height: 210, cut: true })
  })
})

describe('remembered paper', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    })
  })

  it('uses the printed size for a printed document, else A4', () => {
    rememberPaper('doc', { widthMm: 148, heightMm: 210 })
    expect(paperOf('doc')).toEqual({ widthMm: 148, heightMm: 210 })
    expect(paperOf('other')).toEqual({ widthMm: 210, heightMm: 297 })
  })

  it('knows the page that follows', () => {
    rememberPaper('p1', { widthMm: 210, heightMm: 297 }, { docId: 'p2', page: 2, of: 2 })
    rememberPaper('p2', { widthMm: 210, heightMm: 297 })
    expect(nextPageOf('p1')).toEqual({ docId: 'p2', page: 2, of: 2 })
    expect(nextPageOf('p2')).toBeNull()
    expect(nextPageOf('unknown')).toBeNull()
  })

  it('falls back to A4 when the stored value is broken', () => {
    localStorage.setItem('pp-paper', '{"doc":{"widthMm":"x"}')
    expect(paperOf('doc')).toEqual({ widthMm: 210, heightMm: 297 })
  })
})
