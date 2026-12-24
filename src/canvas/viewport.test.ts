import { describe, expect, it } from 'vitest'
import { fromView, layerOffset, toView, turnedSize, TURNS } from './viewport'

const bed = { width: 300, height: 210 }

describe('a turned view', () => {
  it('stands a page that was turned to fit the plotter upright', () => {
    // Its top edge lies along the right side of the bed, its left edge along the top.
    expect(turnedSize(bed, 270)).toEqual({ width: 210, height: 300 })
    expect(toView({ x: 300, y: 0 }, bed, 270)).toEqual({ x: 0, y: 0 })
    expect(toView({ x: 300, y: 210 }, bed, 270)).toEqual({ x: 210, y: 0 })
    expect(toView({ x: 0, y: 0 }, bed, 270)).toEqual({ x: 0, y: 300 })
  })

  it('leads back to the same point, and stays inside its frame, whichever way it is turned', () => {
    for (const turn of TURNS) {
      const v = toView({ x: 40, y: 25 }, bed, turn)
      expect(fromView(v, bed, turn)).toEqual({ x: 40, y: 25 })
      const { width, height } = turnedSize(bed, turn)
      expect(v.x > 0 && v.y > 0 && v.x < width && v.y < height).toBe(true)
    }
  })

  it('places the turned layer so that it draws where toView says', () => {
    const p = { x: 40, y: 25 }
    for (const turn of TURNS) {
      const at = layerOffset(bed, turn)
      const a = (turn * Math.PI) / 180
      const drawn = { x: at.x + p.x * Math.cos(a) - p.y * Math.sin(a), y: at.y + p.x * Math.sin(a) + p.y * Math.cos(a) }
      const v = toView(p, bed, turn)
      expect(drawn.x).toBeCloseTo(v.x)
      expect(drawn.y).toBeCloseTo(v.y)
    }
  })
})
