import { expect, it } from 'vitest'
import { duration } from './duration'

it('gives plotting times in words short enough for a button row', () => {
  expect([20_000, 60_000, 29.6 * 60_000, 59.7 * 60_000, 95 * 60_000].map(duration)).toEqual([
    'less than a minute',
    'about 1 min',
    'about 30 min',
    'about 1 h',
    'about 1 h 35 min',
  ])
})
