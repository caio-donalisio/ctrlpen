import { expect, it } from 'vitest'
import { cleanOptions } from './magnets'

it('keeps magnet settings within what makes sense', () => {
  const usual = { radius: 5, room: 15, count: 4 }
  expect(cleanOptions(null)).toEqual(usual)
  expect(cleanOptions({ radius: 'big', room: NaN })).toEqual(usual)
  expect(cleanOptions({ radius: 0, room: -3, count: 99 })).toEqual({ radius: 1, room: 0, count: 14 })
  expect(cleanOptions({ radius: 7.5, count: 2.6 })).toEqual({ radius: 7.5, room: 15, count: 3 })
})
