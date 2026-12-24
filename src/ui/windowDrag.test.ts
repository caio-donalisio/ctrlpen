import { expect, it } from 'vitest'
import { keepReachable } from './windowDrag'

const screen = { width: 1000, height: 700 }
const at = (left: number, top: number) => keepReachable({ left, top, width: 300 }, screen)

it('lets a window go anywhere its title bar can still be grabbed', () => {
  expect(at(200, 100)).toEqual({ left: 200, top: 100 })
  expect(at(-100, 600)).toEqual({ left: -100, top: 600 })
})

it('stops it before the title bar leaves the screen', () => {
  expect(at(-900, -50)).toEqual({ left: -220, top: 0 })
  expect(at(5000, 5000)).toEqual({ left: 920, top: 670 })
})
