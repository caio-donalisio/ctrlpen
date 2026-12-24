import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { repeatWhileHeld, stepped } from './spin'

describe('stepped', () => {
  it('goes one step up or down, without rounding noise', () => {
    expect(stepped(0.2, 1, 0.1)).toBe(0.3)
    expect(stepped(5, -1, 1)).toBe(4)
    expect(stepped(0.005, -1, 0.005)).toBe(0)
  })
  it('keeps to the limits there are', () => {
    expect(stepped(0.5, -1, 0.5, 0.5)).toBe(0.5)
    expect(stepped(99, 1, 5, 0, 100)).toBe(100)
  })
})

describe('repeatWhileHeld', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('steps once for a click', () => {
    const step = vi.fn()
    const release = repeatWhileHeld(step)
    vi.advanceTimersByTime(200)
    release()
    vi.advanceTimersByTime(5000)
    expect(step).toHaveBeenCalledTimes(1)
  })
  it('goes on while held, after a pause', () => {
    const step = vi.fn()
    const release = repeatWhileHeld(step)
    vi.advanceTimersByTime(400)
    expect(step).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(800)
    expect(step.mock.calls.length).toBeGreaterThan(6)
    release()
    const n = step.mock.calls.length
    vi.advanceTimersByTime(5000)
    expect(step).toHaveBeenCalledTimes(n)
  })
})
