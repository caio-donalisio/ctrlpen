// GRBL 0.9 boards (still common on cheap plotters) word their replies differently from 1.1.
import { describe, expect, it, vi } from 'vitest'
import type { Geometry, GrblProfile } from '../../core/types'
import { planGrblTape } from '../../core/pipeline/grblTape'
import { GRBL_PLOTTER } from '../../store/profiles'
import type { LineTransport } from '../serial/transport'
import { MockGrbl, type MockGrblOptions } from './mock'
import { Grbl, type GrblStatus } from './protocol'
import { GrblRun } from './session'

/** A bare wire: the test plays the board and says exactly what arrives. */
function wire() {
  let onLine: (line: string) => void = () => {}
  const transport: LineTransport = {
    write: async () => {},
    onLine: (cb) => void (onLine = cb),
    onDisconnect: () => {},
    close: async () => {},
  }
  return { grbl: new Grbl(transport), receive: (line: string) => onLine(line) }
}

describe('Grbl protocol, 0.9 replies', () => {
  it('reads the comma-separated status', () => {
    const { grbl, receive } = wire()
    const seen: GrblStatus[] = []
    grbl.onStatus((s) => seen.push(s))
    receive('<Idle,MPos:1.000,2.000,0.000,WPos:3.000,4.000,0.000>')
    expect(seen).toEqual([{ state: 'Idle', sub: null, wpos: { x: 3, y: 4, z: 0 } }])
  })

  it('an error in words rejects only the oldest command', async () => {
    const { grbl, receive } = wire()
    const bad = grbl.send('nonsense')
    const good = grbl.send('G21')
    receive('error: Expected command letter')
    receive('ok')
    await expect(bad).rejects.toThrow('error: Expected command letter')
    await expect(good).resolves.toBeUndefined()
  })

  it('an alarm in words rejects everything and fires onAlarm', async () => {
    const { grbl, receive } = wire()
    const alarms: number[] = []
    grbl.onAlarm((code) => alarms.push(code))
    const pending = [grbl.send('G0 X1'), grbl.send('G0 X2')]
    receive('ALARM: Hard limit')
    for (const p of pending) await expect(p).rejects.toThrow('ALARM: Hard limit')
    expect(alarms).toEqual([0])
  })
})

describe('GrblRun on a 0.9 board', () => {
  const PEN_UP = `M3 S${(GRBL_PLOTTER.pen as { upS: number }).upS}`
  const profile = (): GrblProfile => ({ ...structuredClone(GRBL_PLOTTER), origin: 'top-left' })
  const row = (n: number): Geometry =>
    Array.from({ length: n }, (_, i) => ({
      points: [{ x: i * 5, y: 0 }, { x: i * 5 + 3, y: 0 }],
      pen: 0,
      reversible: true,
    }))

  function start(geom: Geometry, opts: MockGrblOptions = {}) {
    const t = new MockGrbl({ dialect: '0.9', ...opts })
    const events: string[] = []
    const p = profile()
    const run = new GrblRun(planGrblTape(geom, p), new Grbl(t), p, {
      onProgress: () => {},
      onDist: () => {},
      onPaused: () => events.push('paused'),
      onResumed: () => events.push('resumed'),
      prompt: async () => true,
    })
    return { t, run, events }
  }
  const slowMotion = (l: string) => (/^G[01]\b/.test(l) ? 10 : 0)

  it('finishes a job', async () => {
    const { t, run } = start(row(3))
    expect(await run.run()).toBe('done')
    expect(t.sent.at(-1)).toBe('M5')
  })

  it('pauses with the pen up and resumes', async () => {
    const { t, run, events } = start(row(20), { ackDelayMs: slowMotion })
    const done = run.run()
    setTimeout(() => run.requestPause(), 50)
    await vi.waitFor(() => expect(events).toContain('paused'))
    expect(t.sent.filter((l) => l.startsWith('M3')).at(-1)).toBe(PEN_UP)
    run.requestResume()
    expect(await done).toBe('done')
    expect(events).toEqual(['paused', 'resumed'])
  })

  it('cancel waits for standstill, then lifts the pen and walks home', async () => {
    const { t, run } = start(row(20), { ackDelayMs: slowMotion })
    const done = run.run()
    await vi.waitFor(() => expect(t.sent.some((l) => l.startsWith('G1'))).toBe(true))
    run.requestCancel()
    expect(await done).toBe('cancelled')
    expect(t.resetWhileMoving).toBe(false)
    expect(t.sent.slice(t.sent.lastIndexOf('G21'))).toEqual(['G21', 'G90', 'G54', PEN_UP, 'G4 P0.300', 'G0 X0 Y0', 'M5'])
  })
})
