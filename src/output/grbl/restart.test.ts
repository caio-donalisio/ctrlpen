import { describe, expect, it } from 'vitest'
import { planGrblTape } from '../../core/pipeline/grblTape'
import type { Geometry } from '../../core/types'
import { AX4 } from '../../store/profiles'
import { MockGrbl } from './mock'
import { Grbl } from './protocol'
import { GrblRun } from './session'

const lines: Geometry = Array.from({ length: 12 }, (_, n) => ({
  points: [0, 10, 20, 30, 40].map((x) => ({ x, y: n * 5 })),
  pen: 0,
  reversible: false,
}))

/** Run a job, let something go wrong part of the way, and say how it ended. */
async function plot(trouble: (mock: MockGrbl, run: GrblRun) => void, waitMs = 1500) {
  const mock = new MockGrbl({ dialect: '0.9' })
  const grbl = new Grbl(mock)
  let sentBefore = -1
  const run: GrblRun = new GrblRun(planGrblTape(lines, AX4), grbl, AX4, {
    onProgress: (i) => {
      if (i < 40 || sentBefore >= 0) return
      sentBefore = mock.sent.length
      trouble(mock, run)
    },
    onDist() {}, onPaused() {}, onResumed() {}, prompt: async () => true,
  })
  const end = await Promise.race([
    run.run().catch((e: Error) => e.message),
    new Promise<string>((r) => setTimeout(() => r('still waiting'), waitMs)),
  ])
  return { end, run, grbl, after: mock.sent.slice(sentBefore) }
}

describe('a board that restarts by itself in the middle of a job', () => {
  for (const [what, noise] of [['', ''], [' after some noise', '\u0000\u00ff<Run,MPos:1']])
    it(`ends the job and moves no further${what}`, async () => {
      const { end, run, after } = await plot((mock) => mock.restart(noise))
      expect(end).toMatch(/restarted/)
      expect(run.atStart).toBe(false)
      // Only what was already on its way, then the pen is raised: no trip "home" from a lost position.
      expect(after.slice(-2)).toEqual(['M3 S0', 'G4 P0.300'])
      expect(after).not.toContain('G0 X0 Y0')
    })

  it('does not go home either when Stop is pressed just then', async () => {
    const { run, after } = await plot((mock, r) => {
      mock.restart()
      r.requestCancel()
    }, 3000)
    expect(after).not.toContain('G0 X0 Y0')
    expect(run.atStart).toBe(false)
  })
})

it('gives up when a reply got lost and the board has nothing left to do', async () => {
  const { end } = await plot((mock) => void (mock.loseAck = true), 9000)
  expect(end).toMatch(/lost/)
}, 10000)
