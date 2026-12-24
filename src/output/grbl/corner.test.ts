import { describe, expect, it, vi } from 'vitest'
import { outlineTape } from '../../print/outline'
import { AX4 } from '../../store/profiles'
import { MockGrbl } from './mock'
import { Grbl } from './protocol'
import { GrblRun } from './session'

const board = () => {
  const t = new MockGrbl({ dialect: '0.9' })
  return { t, grbl: new Grbl(t) }
}
const job = (grbl: Grbl, fromCorner: boolean) =>
  new GrblRun(outlineTape({ width: 50, height: 40 }, AX4), grbl, AX4, {
    onProgress() {}, onDist() {}, onPaused() {}, onResumed() {}, prompt: async () => true,
  }, { fromCorner })
const settle = () => new Promise((r) => setTimeout(r, 5))

describe('a corner the user has set', () => {
  it('makes the pen position zero, without moving', async () => {
    const { t, grbl } = board()
    expect(grbl.cornerSet).toBe(false)
    await grbl.setCorner()
    expect(grbl.cornerSet).toBe(true)
    expect(t.sent).toEqual(['G21', 'G90', 'G54', 'G10 L20 P1 X0 Y0 Z0'])
  })

  it('is where a job goes first, slowly and with the pen up, and is not set anew', async () => {
    const { t, grbl } = board()
    await grbl.setCorner()
    await grbl.send('G0 X80 Y60') // left on the page
    t.sent.length = 0
    await job(grbl, true).run()
    expect(t.sent.some((l) => l.startsWith('G10'))).toBe(false)
    const back = t.sent.indexOf('G1 X0 Y0 F1500')
    expect(t.sent.slice(0, back)).toEqual(['G21', 'G90', 'G54', 'M3 S0', 'G4 P0.300'])
  })

  it('is kept after a stop', async () => {
    const t = new MockGrbl({ dialect: '0.9', ackDelayMs: (l) => (/^G[01]/.test(l) ? 10 : 0) })
    const grbl = new Grbl(t)
    await grbl.setCorner()
    const run = job(grbl, true)
    const done = run.run()
    await vi.waitFor(() => expect(t.sent.filter((l) => /X/.test(l)).length).toBeGreaterThan(5))
    run.requestCancel()
    expect(await done).toBe('cancelled')
    expect(grbl.cornerSet).toBe(true)
  })

  it('is forgotten when the board restarts or raises an alarm', async () => {
    for (const upset of [(t: MockGrbl) => t.boot(), (t: MockGrbl) => t.injectAlarm(1)]) {
      const { t, grbl } = board()
      const changes: boolean[] = []
      grbl.onCorner((set) => changes.push(set))
      await grbl.setCorner()
      upset(t)
      await settle()
      expect(grbl.cornerSet).toBe(false)
      expect(changes).toEqual([true, false])
    }
  })

  it('stops a job that counted on it from moving once it is lost', async () => {
    const { t, grbl } = board()
    await grbl.setCorner()
    t.boot()
    await settle()
    t.sent.length = 0
    await expect(job(grbl, true).run()).rejects.toThrow(/corner/)
    expect(t.sent).toEqual([])
  })

  it('leaves other jobs starting from where the pen is', async () => {
    const { t, grbl } = board()
    await job(grbl, false).run()
    expect(t.sent).toContain('G10 L20 P1 X0 Y0 Z0')
    expect(t.sent).not.toContain('G1 X0 Y0 F1500')
  })
})
