import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { planGrblTape } from '../core/pipeline/grblTape'
import { useAutoPlot } from '../store/autoPlot'
import { AX4 } from '../store/profiles'
import { estimateGrblMs, runAutoPlot, type AutoPlotMachine, type PrintedJob } from './autoPlot'
import { answerPortRequests, askForPort } from './portHandoff'

const job = (over: Partial<PrintedJob> = {}): PrintedJob => ({ name: 'Doc', docIds: ['a'], problems: [], ...over })

function machine(over: Partial<AutoPlotMachine> = {}) {
  const log: string[] = []
  const m: AutoPlotMachine = {
    open: (id) => void log.push(`open ${id}`),
    ready: async () => null,
    connect: async () => null,
    estimateMs: async () => 60_000,
    countdown: async () => (log.push('countdown'), true),
    nextSheet: async (n, of) => (log.push(`sheet ${n}/${of}`), true),
    plot: async () => (log.push('plot'), 'done'),
    explain: (why) => void log.push(`explain ${why}`),
    ...over,
  }
  return { m, log }
}

describe('runAutoPlot', () => {
  it('counts down, then plots', async () => {
    const { m, log } = machine()
    await runAutoPlot(job(), m)
    expect(log).toEqual(['open a', 'countdown', 'plot'])
  })

  it('does not plot when the countdown is cancelled', async () => {
    const { m, log } = machine({ countdown: async () => false })
    await runAutoPlot(job(), m)
    expect(log).toEqual(['open a'])
  })

  it('leaves it to the user when something is wrong with the page', async () => {
    const { m, log } = machine()
    await runAutoPlot(job({ problems: ['the page is larger than the bed'] }), m)
    expect(log).toEqual(['explain the page is larger than the bed'])
  })

  it.each(['connect', 'ready'] as const)('leaves it to the user when %s fails', async (step) => {
    const { m, log } = machine({ [step]: async () => 'no luck' })
    await runAutoPlot(job(), m)
    expect(log).toEqual(['open a', 'explain no luck'])
  })

  it('waits for a new sheet before each further page, without another countdown', async () => {
    const { m, log } = machine()
    await runAutoPlot(job({ docIds: ['a', 'b', 'c'] }), m)
    expect(log).toEqual(['open a', 'countdown', 'plot', 'sheet 2/3', 'open b', 'plot', 'sheet 3/3', 'open c', 'plot'])
  })

  it.each(['cancelled', null] as const)('stops the remaining pages when a plot ends as %s', async (result) => {
    const { m, log } = machine({ plot: async () => result })
    await runAutoPlot(job({ docIds: ['a', 'b'] }), m)
    expect(log).toEqual(['open a', 'countdown'])
  })

  it('stops when the user declines the next sheet', async () => {
    const { m, log } = machine({ nextSheet: async () => false })
    await runAutoPlot(job({ docIds: ['a', 'b'] }), m)
    expect(log).toEqual(['open a', 'countdown', 'plot'])
  })
})

describe('countdown', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())
  const outcome = (p: Promise<boolean>) => {
    const seen: boolean[] = []
    void p.then((v) => seen.push(v))
    return seen
  }
  const s = () => useAutoPlot.getState()

  it('is off until switched on, and starts at 10 seconds', () => {
    expect([s().enabled, s().seconds]).toEqual([false, 10])
  })

  it('starts by itself when the time is up', async () => {
    s().setSeconds(3)
    const seen = outcome(s().countDown('Doc', 1000))
    expect(s().pending).toMatchObject({ name: 'Doc', secondsLeft: 3, estimateMs: 1000 })
    await vi.advanceTimersByTimeAsync(2900)
    expect(seen).toEqual([])
    expect(s().pending!.secondsLeft).toBe(1)
    await vi.advanceTimersByTimeAsync(200)
    expect(seen).toEqual([true])
    expect(s().pending).toBeNull()
  })

  it('starts at once with Now', async () => {
    s().setSeconds(60)
    const seen = outcome(s().countDown('Doc', null))
    s().decide(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(seen).toEqual([true])
  })

  it('never starts after Cancel', async () => {
    s().setSeconds(3)
    const seen = outcome(s().countDown('Doc', null))
    s().decide(false)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(seen).toEqual([false])
  })

  it('zero seconds means no wait and no dialog', async () => {
    s().setSeconds(0)
    const seen = outcome(s().countDown('Doc', null))
    expect(s().pending).toBeNull()
    await vi.advanceTimersByTimeAsync(0)
    expect(seen).toEqual([true])
  })

  it('keeps the wait a whole number from 0 to 600', () => {
    for (const [given, kept] of [[-5, 0], [2.6, 3], [9999, 600]]) {
      s().setSeconds(given)
      expect(s().seconds).toBe(kept)
    }
    s().setSeconds(7)
    s().setSeconds(NaN)
    expect(s().seconds).toBe(7) // an emptied field must not turn into 0 = start at once
  })
})

describe('port hand-off between tabs', () => {
  it('asks the tab that holds the plotter to let go, unless it is plotting', async () => {
    const release = vi.fn(async () => {})
    let busy = false
    const stop = answerPortRequests({ isBusy: () => busy, release })
    expect(await askForPort(100)).toBe('free')
    expect(release).toHaveBeenCalledTimes(1)
    busy = true
    expect(await askForPort(100)).toBe('busy')
    expect(release).toHaveBeenCalledTimes(1)
    stop()
    expect(await askForPort(50)).toBe('free') // no other tab
  })
})

it('estimates from distances, speeds and pen lifts', () => {
  const tape = planGrblTape([{ points: [{ x: 0, y: 210 }, { x: 75, y: 210 }], pen: 0, reversible: true }], AX4)
  // 75 mm at 750 mm/min = 6 s, 75 mm home at 3000 = 1.5 s, three pen moves of 0.3 s
  expect(estimateGrblMs(tape, AX4)).toBeCloseTo(8400, 0)
})
