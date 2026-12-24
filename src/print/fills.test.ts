import { describe, expect, it } from 'vitest'
import '../elements/shapes'
import '../elements/text'
import '../elements/group'
import type { DocElement } from '../core/types'
import type { Hatch } from '../elements/shapes'
import { loadStoredDoc } from '../store/persistence/schema'
import { DEFAULT_FILL, restyleFills } from './fills'

// What the print helper writes: black is 0.6 mm between lines, the lightest grey 3 mm.
const shape = (id: string, hatch: Partial<Hatch>): DocElement => {
  const doc = loadStoredDoc({ elements: [{ id, type: 'path', params: { contours: [], hatch } }] })
  if (doc.status !== 'ok') throw new Error('fixture failed to load')
  return doc.value.elements[0]
}
const black = () => shape('black', { pattern: 'lines', angle: 45, spacing: 0.6, stroke: false })
const grey = () => shape('grey', { pattern: 'lines', angle: 45, spacing: 1.8, stroke: true })
const line = () => shape('line', { pattern: 'none', stroke: true })
const hatch = (el: DocElement) => (el.params as { hatch: Hatch }).hatch

describe('restyleFills', () => {
  it('leaves a print as it came with the default style', () => {
    const [b, g] = restyleFills([black(), grey()], DEFAULT_FILL)
    expect(hatch(b)).toMatchObject({ pattern: 'lines', spacing: 0.6, angle: 45, stroke: false })
    expect(hatch(g)).toMatchObject({ pattern: 'lines', spacing: 1.8, angle: 45, stroke: true })
  })

  it('changes pattern and angle, and keeps dark areas denser than light ones', () => {
    const [b, g] = restyleFills([black(), grey()], { ...DEFAULT_FILL, pattern: 'cross', angle: 30, darkness: 50 })
    expect(hatch(b)).toMatchObject({ pattern: 'cross', angle: 30, spacing: 1.2 })
    expect(hatch(g)).toMatchObject({ pattern: 'cross', angle: 30, spacing: 3.6 })
  })

  it('never touches lines and text strokes, which have no fill', () => {
    const el = line()
    expect(restyleFills([el], { ...DEFAULT_FILL, pattern: 'cross' })[0]).toBe(el)
  })

  it('draws only the outline with no pattern, and brings the fill back afterwards', () => {
    const empty = restyleFills([black()], { ...DEFAULT_FILL, pattern: 'none' })
    expect(hatch(empty[0])).toMatchObject({ pattern: 'none', stroke: true })
    expect(hatch(restyleFills(empty, DEFAULT_FILL)[0])).toMatchObject({ pattern: 'lines', spacing: 0.6, stroke: false })
  })

  it('returns to the original after reaching the densest spacing', () => {
    const dense = restyleFills([black(), grey()], { ...DEFAULT_FILL, darkness: 200 })
    expect(hatch(dense[0]).spacing).toBe(0.3)
    expect(restyleFills(dense, DEFAULT_FILL).map((e) => hatch(e).spacing)).toEqual([0.6, 1.8])
  })

  it('spaces out patterns made of countless small marks, still darker where the print was', () => {
    const at = (darkness: number) =>
      restyleFills([black(), grey()], { ...DEFAULT_FILL, pattern: 'voronoi', darkness }).map((e) => hatch(e).spacing)
    expect(at(100)).toEqual([1.5, 4.5])
    expect(at(300)[0]).toBe(0.75)
  })

  it('can outline every fill, and drop the outlines it added', () => {
    const outlined = restyleFills([black()], { ...DEFAULT_FILL, outline: true })
    expect(hatch(outlined[0]).stroke).toBe(true)
    expect(hatch(restyleFills(outlined, DEFAULT_FILL)[0]).stroke).toBe(false)
  })

  it('still knows the original after saving and reopening', () => {
    const [el] = restyleFills([black()], { ...DEFAULT_FILL, pattern: 'none' })
    const reopened = loadStoredDoc(JSON.parse(JSON.stringify({ elements: [el] })))
    if (reopened.status !== 'ok') throw new Error('did not reopen')
    expect(hatch(restyleFills(reopened.value.elements, DEFAULT_FILL)[0])).toMatchObject({ pattern: 'lines', spacing: 0.6 })
  })

  it('leaves an area whose fill was set on its own, also after reopening', () => {
    const own = shape('own', { pattern: 'grid', spacing: 2, own: true, original: { spacing: 0.6, stroke: false } })
    expect(restyleFills([own], { ...DEFAULT_FILL, pattern: 'cross' })[0]).toBe(own)
    expect(hatch(own)).toMatchObject({ pattern: 'grid', spacing: 2 })
  })
})
