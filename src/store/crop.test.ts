import { beforeAll, describe, expect, it } from 'vitest'
import { buildPageGeometry } from '../core/pipeline'
import { initWasmForTests } from '../core/wasm/nodeTestInit'
import type { DocElement, Transform } from '../core/types'
import { useDoc } from './document'

const node = (x: number, y: number) => ({ x, y, hinX: 0, hinY: 0, houtX: 0, houtY: 0 })
const at = (t: Partial<Transform>): Transform => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, ...t })
/** A horizontal line, 100 mm long. */
const line = (id: string, y: number, extra: Partial<DocElement> = {}): DocElement => ({
  id, type: 'path', pen: 0, transform: at({}),
  params: { contours: [{ closed: false, nodes: [node(0, y), node(100, y)] }], hatch: { pattern: 'none', spacing: 1, angle: 0, stroke: true } },
  ...extra,
})
const open = (elements: DocElement[], selectedIds: string[] = []) => useDoc.setState({ elements, selectedIds })
const crop = (x0: number, y0: number, x1: number, y1: number) => useDoc.getState().crop({ x0, y0, x1, y1 })
/** Every drawn line as [left, top, right, bottom] on the page. */
const drawn = () =>
  buildPageGeometry(useDoc.getState().elements)
    .map(({ points: p }) => {
      const xs = p.map((q) => Math.round(q.x))
      const ys = p.map((q) => Math.round(q.y))
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])

beforeAll(() => initWasmForTests())

describe('crop', () => {
  it('keeps only what is inside, on the whole page when nothing is selected', () => {
    open([line('a', 10), line('b', 50)])
    expect(crop(20, 0, 60, 30)).toBe(true)
    expect(drawn()).toEqual([[20, 10, 60, 10]])
  })

  it('leaves the rest alone when something is selected', () => {
    open([line('a', 10), line('b', 50)], ['a'])
    crop(20, 0, 60, 30)
    expect(drawn()).toEqual([[20, 10, 60, 10], [0, 50, 100, 50]])
  })

  it('cuts where it was drawn for a part of a page that was turned', () => {
    const page: DocElement = { id: 'page', type: 'group', pen: 0, params: {}, transform: at({ x: 200, rotation: 90 }) }
    open([line('a', 10, { parent: 'page' }), line('b', 50, { parent: 'page' }), page], ['a'])
    expect(drawn()).toEqual([[150, 0, 150, 100], [190, 0, 190, 100]])
    crop(180, 20, 200, 60)
    expect(drawn()).toEqual([[150, 0, 150, 100], [190, 20, 190, 60]])
  })

  it('can be cropped again and removed, which brings everything back', () => {
    open([line('a', 10)])
    crop(20, 0, 60, 30)
    crop(30, 0, 90, 30)
    expect(drawn()).toEqual([[30, 10, 60, 10]])
    useDoc.getState().unclip(useDoc.getState().selectedIds[0])
    expect(drawn()).toEqual([[20, 10, 60, 10]])
    useDoc.getState().unclip(useDoc.getState().selectedIds[0])
    expect(drawn()).toEqual([[0, 10, 100, 10]])
    expect(useDoc.getState().elements.map((e) => e.id)).toEqual(['a'])
  })

  it('does nothing when the rectangle holds no drawing', () => {
    open([line('a', 10)])
    expect(crop(20, 30, 60, 60)).toBe(false)
    expect(useDoc.getState().elements).toHaveLength(1)
  })
})
