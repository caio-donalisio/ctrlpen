import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildPageGeometry } from '../core/pipeline'
import { initWasmForTests } from '../core/wasm/nodeTestInit'
import type { DocElement, MachineProfile, Pen, Transform } from '../core/types'
import '../elements/clip'
import { sanitizeElements } from '../store/persistence/schema'
import { AX4 } from '../store/profiles'
import { asLayers, asSinglePage, layersOn, sheetsLeft, withLayer, withoutLayer } from './pages'
import { pagesOf, rememberPaper } from './paper'

const node = (x: number, y: number) => ({ x, y, hinX: 0, hinY: 0, houtX: 0, houtY: 0 })
const at = (t: Partial<Transform> = {}): Transform => ({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, ...t })
/** A printed page, turned to fit, with one 50 mm line at `x`. */
const page = (id: string, x: number, pen = 0): DocElement[] => [
  {
    id: `${id}-line`, type: 'path', pen, transform: at(), parent: id,
    params: { contours: [{ closed: false, nodes: [node(x, 0), node(x, 50)] }], hatch: { pattern: 'none', spacing: 1, angle: 0, stroke: true } },
  },
  { id, type: 'group', name: 'Page', pen: 0, params: {}, transform: at({ x: 297, rotation: 90 }) },
]
const withPens = (...pens: Pen[]): MachineProfile => ({ ...AX4, pens })
const black: Pen = { id: 0, name: 'Black', color: '#1a1a1a' }
const red: Pen = { id: 0, name: 'Red', color: '#d00000', fromPage: true }
/** Where lines are drawn, with the colour of their pen. */
const drawn = (elements: DocElement[], profile: MachineProfile) =>
  buildPageGeometry(elements).map((s) => [
    s.points.map((p) => [Math.round(p.x), Math.round(p.y)]),
    profile.pens.find((p) => p.id === s.pen)?.color,
  ])

beforeAll(() => initWasmForTests())

describe('withLayer', () => {
  it('draws the other page exactly where it is on its own sheet', () => {
    const out = withLayer(page('one', 10), withPens(black), { id: 'doc2', elements: page('two', 90), profile: withPens(black) }, 'Page 2')
    expect(drawn(out.elements, out.profile)).toEqual([
      ...drawn(page('one', 10), withPens(black)),
      ...drawn(page('two', 90), withPens(black)),
    ])
    expect(layersOn(out.elements)).toEqual(new Set(['doc2']))
  })

  it('brings the pens it needs, and keeps those already there', () => {
    const out = withLayer(page('one', 10), withPens(black), { id: 'doc2', elements: page('two', 90), profile: withPens(red) }, 'Page 2')
    expect(drawn(out.elements, out.profile).map(([, color]) => color)).toEqual(['#1a1a1a', '#d00000'])
    expect(new Set(out.profile.pens.map((p) => p.id)).size).toBe(2)
  })

  it('does not bring along what was laid over the other page', () => {
    const two = withLayer(page('two', 90), withPens(black), { id: 'doc1', elements: page('one', 10), profile: withPens(black) }, 'Page 1')
    const out = withLayer(page('one', 10), withPens(black), { id: 'doc2', elements: two.elements, profile: two.profile }, 'Page 2')
    expect(drawn(out.elements, out.profile)).toHaveLength(2)
  })

  it('is still known as a layer after reopening, and leaves without a trace', () => {
    const one = page('one', 10)
    const out = withLayer(one, withPens(black), { id: 'doc2', elements: page('two', 90), profile: withPens(black) }, 'Page 2')
    const reopened = sanitizeElements(JSON.parse(JSON.stringify(out.elements)))
    expect(layersOn(reopened)).toEqual(new Set(['doc2']))
    expect(withoutLayer(reopened, 'doc2').map((e) => e.id)).toEqual(one.map((e) => e.id))
  })
})

describe('all pages as layers', () => {
  const doc = (id: string, x: number) => ({ id, elements: page(id, x), profile: withPens(black) })
  const pages = [doc('one', 10), doc('two', 50), doc('three', 90)]
  const names = (elements: DocElement[]) => elements.filter((e) => !e.parent).map((e) => e.name)

  it('lists every page by its number, in order, each drawn in its place', () => {
    const out = asLayers(pages, 1)
    expect(names(out.elements)).toEqual(['Page 1', 'Page 2', 'Page 3'])
    expect(drawn(out.elements, out.profile)).toEqual(pages.flatMap((p) => drawn(p.elements, p.profile)))
    expect(layersOn(out.elements)).toEqual(new Set(['one', 'three']))
  })

  it('goes back to the page as it was', () => {
    expect(asSinglePage(asLayers(pages, 1).elements, 1)).toEqual(pages[1].elements)
  })

  it('leaves a name the user gave alone', () => {
    const mine = { ...pages[0], elements: pages[0].elements.map((e) => (e.type === 'group' ? { ...e, name: 'Cover' } : e)) }
    const out = asLayers([mine, pages[1]], 0)
    expect(names(out.elements)).toEqual(['Cover', 'Page 2'])
    expect(names(asSinglePage(out.elements, 0))).toEqual(['Cover'])
  })

  it('counts a page drawn on this sheet once, and a hidden one as its own sheet', () => {
    const ids = ['one', 'two', 'three']
    expect(sheetsLeft(pages[0].elements, ids, 'one')).toEqual(['two', 'three'])
    const { elements } = asLayers(pages, 0)
    expect(sheetsLeft(elements, ids, 'one')).toEqual([])
    const hidden = elements.map((e) => (e.name === 'Page 3' ? { ...e, hidden: true } : e))
    expect(sheetsLeft(hidden, ids, 'one')).toEqual(['three'])
  })
})

describe('pagesOf', () => {
  beforeEach(() => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) })
    const a4 = { widthMm: 210, heightMm: 297 }
    rememberPaper('c', a4)
    rememberPaper('b', a4, { docId: 'c', page: 3, of: 3 })
    rememberPaper('a', a4, { docId: 'b', page: 2, of: 3 })
    rememberPaper('other', a4)
  })

  it('finds all pages of a print from any of them, in order', () => {
    for (const id of ['a', 'b', 'c']) expect(pagesOf(id)).toEqual(['a', 'b', 'c'])
  })

  it('takes anything else for a single page', () => {
    expect(pagesOf('other')).toEqual(['other'])
    expect(pagesOf('drawn by hand')).toEqual(['drawn by hand'])
  })
})
