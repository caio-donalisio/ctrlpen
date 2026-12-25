import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { offerToOpenTab, printQueue, takePrints } from './tabHandoff'

const JOB = '20261224-101500-abc123'

describe('handing a print to a tab that is already open', () => {
  const stops: (() => void)[] = []
  const tab = (onJob: (id: string) => void) => void stops.push(takePrints(onJob))
  afterEach(() => stops.splice(0).forEach((stop) => stop()))

  it('gives it to the open tab', async () => {
    const got: string[] = []
    tab((id) => got.push(id))
    expect(await offerToOpenTab(JOB, 2000)).toBe(true)
    expect(got).toEqual([JOB])
  })

  it('gives it to only one of several', async () => {
    const got: string[] = []
    tab((id) => got.push(`1 ${id}`))
    tab((id) => got.push(`2 ${id}`))
    expect(await offerToOpenTab(JOB, 2000)).toBe(true)
    await new Promise((r) => setTimeout(r, 50))
    expect(got).toHaveLength(1)
  })

  it('keeps it when no tab is open', async () => {
    expect(await offerToOpenTab(JOB, 50)).toBe(false)
  })
})

describe('printQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    const data = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function queue(busy: { now: boolean }) {
    const log: string[] = []
    const q = printQueue({
      isBusy: () => busy.now,
      open: async (id) => {
        log.push(`open ${id}`)
        await new Promise((r) => setTimeout(r, 1000))
        log.push(`done ${id}`)
      },
      onWait: () => log.push('wait'),
    })
    return { q, log }
  }

  it('opens a print at once when idle', async () => {
    const { q, log } = queue({ now: false })
    q.add('a')
    await vi.advanceTimersByTimeAsync(0)
    expect(log).toEqual(['open a'])
  })

  it('still has a print after a reload while it was being opened', async () => {
    queue({ now: false }).q.add('a')
    await vi.advanceTimersByTimeAsync(500)
    const { q, log } = queue({ now: false })
    q.resume()
    await vi.advanceTimersByTimeAsync(1500)
    expect(log).toEqual(['open a', 'done a'])
  })

  it('waits for the plotter, then opens prints one by one in order', async () => {
    const busy = { now: true }
    const { q, log } = queue(busy)
    q.add('a')
    q.add('b')
    await vi.advanceTimersByTimeAsync(5000)
    expect(log).toEqual(['wait', 'wait'])
    busy.now = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(log).toEqual(['wait', 'wait', 'open a', 'done a', 'open b', 'done b'])
  })

  it('still has waiting prints after a reload', async () => {
    queue({ now: true }).q.add('a')
    const { q, log } = queue({ now: false })
    q.resume()
    await vi.advanceTimersByTimeAsync(5000)
    expect(log).toEqual(['open a', 'done a'])
  })
})
