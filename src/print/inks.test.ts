import { describe, expect, it } from 'vitest'
import '../elements/shapes'
import '../elements/text'
import '../elements/raster'
import type { DocElement, Pen } from '../core/types'
import type { Hatch } from '../elements/shapes'
import { loadStoredDoc } from '../store/persistence/schema'
import { DEFAULT_FILL, restyleFills } from './fills'
import { assignPens, penChoices } from './inks'

let n = 0
const load = (raw: object): DocElement => {
  const doc = loadStoredDoc({ elements: [{ id: `e${n++}`, ...raw }] })
  if (doc.status !== 'ok') throw new Error('fixture failed to load')
  return doc.value.elements[0]
}
const text = (ink: string | undefined, words = 'some words') =>
  load({ type: 'text', ink, params: { text: words, size: 5 } })
const area = (ink: string, spacing: number) => {
  const nodes = [[0, 0], [20, 0], [20, 20], [0, 20]].map(([x, y]) => ({ x, y, hinX: 0, hinY: 0, houtX: 0, houtY: 0 }))
  return load({ type: 'path', ink, params: { contours: [{ nodes, closed: true }], hatch: { pattern: 'lines', spacing, angle: 45, stroke: false } } })
}
const names = (pens: Pen[]) => pens.map((p) => p.name)
const RED = '#cc0000', BLUE = '#1040c0', GREEN = '#108030'

describe('penChoices', () => {
  it('offers nothing to choose on a black and grey page', () => {
    expect(penChoices([text('#000000'), text('#777777'), text(undefined)])).toHaveLength(1)
  })

  it('offers every number of pens up to the colours on the page, light pens first', () => {
    const choices = penChoices([text('#000000', 'a long black paragraph'), text(RED), text(BLUE)])
    expect(choices.map((c) => c.length)).toEqual([1, 2, 3])
    expect(names(choices[2])).toEqual(['Red', 'Blue', 'Black'])
  })

  it('counts a tint as its full colour drawn lightly', () => {
    expect(penChoices([text('#000000'), text(RED), text('#f0b3b3')])).toHaveLength(2)
  })

  it('groups similar colours first when there are fewer pens', () => {
    const page = [text('#000000', 'a long black paragraph'), text('#1040c0'), text('#1850d0'), text(RED)]
    expect(names(penChoices(page)[2])).toEqual(['Red', 'Blue', 'Black'])
  })

  it('does not ask for two pens for a red and its tint', () => {
    expect(names(penChoices([text('#000000'), text('#d91a1a'), text('#ffbfbf')]).at(-1)!)).toEqual(['Red', 'Black'])
  })

  it('keeps black text black however few pens there are', () => {
    const page = [text('#000000', 'short'), text('#1a40bf', 'a very long blue paragraph indeed'), text('#1a9940'), text(RED)]
    for (const pens of penChoices(page)) expect(pens.some((p) => p.color === '#1a1a1a')).toBe(true)
  })

  it('stops at six pens however colourful the page is', () => {
    const page = ['#ff0000', '#00aa00', '#0000ff', '#ff8800', '#ffee00', '#aa00aa', '#00cccc', '#884400', '#000000'].map((c) => text(c))
    expect(penChoices(page)).toHaveLength(6)
  })

  it('copes with a page of thousands of colours', () => {
    const page = Array.from({ length: 3000 }, (_, i) => text('#' + ((i * 5581) % 0xffffff).toString(16).padStart(6, '0')))
    const start = performance.now()
    expect(penChoices(page)).toHaveLength(6)
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it('gives two pens of the same name different names', () => {
    const all = penChoices([text('#ff0000'), text('#8b0000'), text('#000000')]).at(-1)!
    expect(new Set(names(all)).size).toBe(all.length)
  })
})

describe('assignPens', () => {
  const page = () => [text('#000000', 'a long black paragraph'), text(RED), text(GREEN), text('#888888')]
  const penName = (els: DocElement[], pens: Pen[]) => els.map((e) => pens.find((p) => p.id === e.pen)!.name)

  it('gives each part the closest pen, grey going to black', () => {
    const pens = penChoices(page())[2]
    expect(penName(assignPens(page(), pens, DEFAULT_FILL), pens)).toEqual(['Black', 'Red', 'Green', 'Black'])
  })

  it('draws photos and parts without a colour with the darkest pen', () => {
    const pens = penChoices(page())[2]
    expect(penName(assignPens([text(undefined)], pens, DEFAULT_FILL), pens)).toEqual(['Black'])
  })

  it('fills an area densely when the pen has its full colour, and lightly for a tint', () => {
    const els = restyleFills([area(RED, 1.9), area('#f5cccc', 2.7), text('#000000', 'a long black paragraph')], DEFAULT_FILL)
    const spacing = (list: DocElement[], i: number) => (list[i].params as { hatch: Hatch }).hatch.spacing
    const two = assignPens(els, penChoices(els)[1], DEFAULT_FILL)
    expect(spacing(two, 0)).toBeCloseTo(0.6, 1)
    expect(spacing(two, 1)).toBeGreaterThan(2)
    // Back on one black pen, red is as the print helper made it: a dark grey.
    const one = assignPens(two, penChoices(els)[0], DEFAULT_FILL)
    expect(spacing(one, 0)).toBeCloseTo(1.0, 1)
    expect(new Set(one.map((e) => e.pen)).size).toBe(1)
  })
})

describe('penChoices from a set of pens', () => {
  const set = [
    { name: 'Ink black', color: '#1a1a1a' },
    { name: 'Biro blue', color: '#1f3fae' },
    { name: 'Biro red', color: '#c8202f' },
    { name: 'Biro green', color: '#0f7a3d' },
  ]
  it('only ever suggests pens of the set, and only the useful ones', () => {
    const choices = penChoices([text('#000000', 'a long black paragraph'), text('#ff3020'), text('#3060ff')], set)
    expect(names(choices.at(-1)!)).toEqual(['Biro red', 'Biro blue', 'Ink black'])
  })

  it('draws colours the set lacks with its nearest pen', () => {
    const page = [text('#000000', 'a long black paragraph'), text('#ff3020'), text('#d01040')]
    const choices = penChoices(page, set)
    expect(choices).toHaveLength(2)
    const pens = choices[1]
    expect(assignPens(page, pens, DEFAULT_FILL).map((e) => pens.find((p) => p.id === e.pen)!.name)).toEqual(['Ink black', 'Biro red', 'Biro red'])
  })
})

it('does not take the edge of a crop for something black', () => {
  const red: DocElement = { id: 'r', type: 'path', pen: 0, ink: '#d00000', transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, params: { contours: [], hatch: { pattern: 'none', spacing: 1, angle: 0, stroke: true } } }
  const edge: DocElement = { ...red, id: 'm', ink: undefined, clipRole: 'mask' }
  expect(penChoices([red, edge])).toEqual(penChoices([red]))
})

it('gives an area with its own fill a pen, and leaves the fill', () => {
  const hatch = { pattern: 'grid', spacing: 2, angle: 0, stroke: true, own: true, original: { spacing: 0.6, stroke: false } }
  const el: DocElement = { id: 'r', type: 'path', pen: 0, ink: '#d00000', transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, params: { contours: [], hatch } }
  const pens = [{ id: 1, name: 'Black', color: '#1a1a1a' }, { id: 2, name: 'Red', color: '#d00000' }]
  const [out] = assignPens([el], pens, { pattern: 'lines', angle: 45, darkness: 100, outline: false })
  expect(out.pen).toBe(2)
  expect((out.params as { hatch: object }).hatch).toEqual(hatch)
})
