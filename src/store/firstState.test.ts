import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { effectiveTransform } from '../core/pipeline/place'
import { initWasmForTests } from '../core/wasm/nodeTestInit'
import type { DocElement, Transform } from '../core/types'
import { useDoc } from './document'
import { sanitizeElements } from './persistence/schema'
import { AX4 } from './profiles'

const node = (x: number, y: number) => ({ x, y, hinX: 0, hinY: 0, houtX: 0, houtY: 0 })
const at = (t: Partial<Transform> = {}): Transform => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, ...t })
const hatch = { pattern: 'lines', spacing: 0.6, angle: 45, stroke: false }
const area = (extra: Partial<DocElement> = {}): DocElement => ({
  id: 'a', type: 'path', pen: 0, transform: at({ x: 10 }),
  params: { contours: [{ closed: true, nodes: [node(0, 0), node(10, 0), node(10, 10)] }], hatch },
  ...extra,
})
const doc = () => useDoc.getState()
const get = (id = 'a') => doc().elements.find((e) => e.id === id)!
const params = (id = 'a') => get(id).params as { contours: unknown; hatch: object }

beforeAll(() => initWasmForTests())
beforeEach(() => useDoc.setState({ elements: [area()], selectedIds: ['a'], profile: AX4 }))

describe('restoreFirst', () => {
  it('has nothing to restore on an element as it came', () => {
    doc().select('a')
    expect(get().first).toBeUndefined()
  })

  it('takes back every change, however many there were', () => {
    const before = get()
    doc().setElementName('a', 'Bar')
    doc().setTransform('a', { x: 50 })
    doc().setTransform('a', { x: 90, rotation: 30 })
    doc().setParams('a', { ...params(), hatch: { ...hatch, pattern: 'grid', own: true } })
    doc().setParams('a', { ...params(), hatch: { ...hatch, pattern: 'maze', own: true } })
    doc().setPressure('a', 0.5)
    doc().setDash('a', { dash: 2, gap: 1 })
    doc().restoreFirst('a')
    expect(get()).toEqual(before)
  })

  it('remembers only what changed, so a traced page is not stored twice', () => {
    doc().setParams('a', { ...params(), hatch: { ...hatch, pattern: 'grid' } })
    expect(get().first).toEqual({ params: { hatch } })
  })

  it('still works after saving and reopening', () => {
    doc().setTransform('a', { x: 50 })
    doc().setParams('a', { ...params(), hatch: { ...hatch, pattern: 'grid' } })
    doc().loadDocument({ elements: sanitizeElements(JSON.parse(JSON.stringify(doc().elements))), profile: AX4, selectedIds: [], fiducial: null })
    doc().restoreFirst('a')
    expect(get().transform.x).toBe(10)
    expect(params().hatch).toEqual(hatch)
  })

  it('puts it back in the same place on the page after it was grouped and the group ungrouped', () => {
    doc().setTransform('a', { x: 50 })
    const group = doc().createGroup(['a'])
    doc().setTransform(group, { y: 100 })
    doc().ungroup(group)
    doc().restoreFirst('a')
    const t = effectiveTransform(get(), new Map())
    expect([Math.round(t.x), Math.round(t.y)]).toEqual([10, 100])
  })

  it('does not take opening another version of the page for an edit', () => {
    doc().loadDocument({ elements: [area({ transform: at({ x: 77 }) })], profile: AX4, selectedIds: [], fiducial: null })
    expect(get().first).toBeUndefined()
  })

  it('starts afresh for a copy', () => {
    doc().setTransform('a', { x: 50 })
    doc().duplicateSelected()
    expect(get(doc().selectedIds[0]).first).toBeUndefined()
  })

  it('keeps the pen when the first one is no longer there', () => {
    useDoc.setState({ elements: [area({ pen: 7 })] })
    doc().setPen('a', 0)
    doc().restoreFirst('a')
    expect(get().pen).toBe(0)
  })
})
