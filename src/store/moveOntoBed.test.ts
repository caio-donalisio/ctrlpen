import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { effectiveTransform, localToPage } from '../core/pipeline/place'
import { initWasmForTests } from '../core/wasm/nodeTestInit'
import type { DocElement, Transform } from '../core/types'
import { AX4 } from './profiles'
import { useDoc } from './document'

const node = (x: number, y: number) => ({ x, y, hinX: 0, hinY: 0, houtX: 0, houtY: 0 })
const at = (t: Partial<Transform>): Transform => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, ...t })

/** A traced drawing: its own coordinates start far from zero. */
const drawing = (x0: number, y0: number, w: number, h: number, extra: Partial<DocElement> = {}): DocElement => ({
  id: 'd', type: 'path', pen: 0, transform: at({}),
  params: { contours: [{ closed: false, nodes: [node(x0, y0), node(x0 + w, y0 + h)] }], hatch: { pattern: 'none', spacing: 1, angle: 0, stroke: true } },
  ...extra,
})

/** Where the drawing's two corners are on the page. */
function corners() {
  const { elements } = useDoc.getState()
  const el = elements.find((e) => e.id === 'd')!
  const t = effectiveTransform(el, new Map(elements.map((e) => [e.id, e])))
  const [{ nodes }] = (el.params as { contours: { nodes: { x: number; y: number }[] }[] }).contours
  return nodes.map((n) => localToPage(t, n.x, n.y)).map((p) => [Math.round(p.x), Math.round(p.y)])
}
const open = (...elements: DocElement[]) => useDoc.setState({ elements, selectedIds: ['d'], profile: AX4 }) // 300 x 210

beforeAll(() => initWasmForTests())
beforeEach(() => open())

describe('moveOntoBed', () => {
  it('leaves something already on the bed where it is', () => {
    open(drawing(100, 80, 50, 40))
    useDoc.getState().moveOntoBed('d')
    expect(corners()).toEqual([[100, 80], [150, 120]])
  })

  it('moves something off the bed just far enough', () => {
    open(drawing(100, 80, 50, 40, { transform: at({ x: 500, y: -200 }) }))
    useDoc.getState().moveOntoBed('d')
    expect(corners()).toEqual([[250, 0], [300, 40]])
  })

  it('works for a part of a printed page that was turned to fit', () => {
    const page: DocElement = { id: 'page', type: 'group', pen: 0, params: {}, transform: at({ x: 297, rotation: 90 }) }
    open(drawing(20, 30, 50, 40, { parent: 'page', transform: at({ x: 900, y: 900 }) }), page)
    useDoc.getState().moveOntoBed('d')
    for (const [x, y] of corners()) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(300)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(210)
    }
  })

  it('centers something larger than the bed', () => {
    open(drawing(0, 0, 400, 100, { transform: at({ x: 900 }) }))
    useDoc.getState().moveOntoBed('d')
    expect(corners()).toEqual([[-50, 0], [350, 100]])
  })
})
