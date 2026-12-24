import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import { MockGrbl } from '../output/grbl/mock'
import { AX4 } from '../store/profiles'
import { outlineNotice, outlineTape } from './outline'
import { isPenAway, setPenAway } from './penAway'

const start = (t: MockGrbl) =>
  new GrblRun(outlineTape({ width: 297, height: 210 }, AX4), new Grbl(t), AX4, {
    onProgress() {}, onDist() {}, onPaused() {}, onResumed() {}, prompt: async () => true,
  })

describe('atStart', () => {
  it('says the pen is back only once the job has returned it', async () => {
    const run = start(new MockGrbl({ dialect: '0.9' }))
    expect(run.atStart).toBe(false)
    await run.run()
    expect(run.atStart).toBe(true)
  })

  it('also after a stop', async () => {
    const t = new MockGrbl({ dialect: '0.9', ackDelayMs: (l) => (/^G[01]/.test(l) ? 10 : 0) })
    const run = start(t)
    const done = run.run()
    await vi.waitFor(() => expect(t.sent.filter((l) => /X/.test(l)).length).toBeGreaterThan(3))
    run.requestCancel()
    await done
    expect(run.atStart).toBe(true)
  })
})

describe('remembering a pen left on the page', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    })
  })
  it('lasts until it is cleared', () => {
    expect(isPenAway()).toBe(false)
    setPenAway(true)
    expect(isPenAway()).toBe(true)
    setPenAway(false)
    expect(isPenAway()).toBe(false)
  })
})

describe('outlineNotice', () => {
  it('says how far it goes, from where, and that A4 needs the whole AX4', () => {
    const text = outlineNotice({ width: 297.02, height: 210 }, AX4, false)
    expect(text).toContain('297 mm to the right and 210 mm up')
    expect(text).toContain('from where the pen is now')
    expect(text).toContain('300 × 210 mm')
    expect(text).toContain('bottom-left')
  })
  it('leaves that out for a small sheet, and goes down from a top corner', () => {
    const text = outlineNotice({ width: 105, height: 148 }, { ...AX4, origin: 'top-left' }, false)
    expect(text).toContain('105 mm to the right and 148 mm down')
    expect(text).not.toContain('300 × 210')
  })
  it('names the directions as the turned view shows them', () => {
    const says = (turn: 0 | 90 | 180 | 270) => outlineNotice({ width: 105, height: 148 }, AX4, false, false, turn)
    expect(says(270)).toContain('105 mm up and 148 mm to the left')
    expect(says(180)).toContain('105 mm to the left and 148 mm down')
    expect(says(90)).toContain('105 mm down and 148 mm to the right')
  })
  it('counts from the corner that was set, wherever the pen was left', () => {
    const text = outlineNotice({ width: 105, height: 148 }, AX4, true, true)
    expect(text).toContain('first goes back to the corner you set')
    expect(text).not.toMatch(/where the pen is now|cut off/)
  })
  it('warns when the last job was cut off', () => {
    expect(outlineNotice({ width: 105, height: 148 }, AX4, true)).toMatch(/last job was cut off/)
  })
})
