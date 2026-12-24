import { expect, it } from 'vitest'
import { duration, printDuration } from './duration'

it('gives plotting times in words short enough for a button row', () => {
  expect([20_000, 60_000, 29.6 * 60_000, 59.7 * 60_000, 95 * 60_000].map(duration)).toEqual([
    'less than a minute',
    'about 1 min',
    'about 30 min',
    'about 1 h',
    'about 1 h 35 min',
  ])
})

it('adds the time for the whole print when there is more than this page', () => {
  const min = 60_000
  expect(printDuration(22 * min, null)).toBe('about 22 min')
  expect(printDuration(22 * min, 22 * min)).toBe('about 22 min')
  expect(printDuration(22 * min, 58 * min)).toBe('about 22 min (all: 58 min)')
  expect(printDuration(22 * min, 88 * min)).toBe('about 22 min (all: 1 h 28 min)')
  expect(printDuration(20_000, 40_000)).toBe('less than a minute (all: 1 min)')
})
