// Which pens would draw a colour page. The print helper notes the colour each part had (`ink`); this
// suggests pens for them, one suggestion per number of pens, and gives every part its pen.
import type { DocElement, Pen } from '../core/types'
import type { Hatch, PathParams } from '../elements/shapes'
import type { TextParams } from '../elements/text'
import { restyleFills, type FillStyle } from './fills'

export interface SetPen {
  name: string
  color: string
}

/** The pen of a page that isn't split into colours. */
export const ONE_PEN: Pen[] = [{ id: 0, name: 'Pen 1', color: '#1a1a1a' }]
const MAX_PENS = 6
/** Colours compared with each other. A gradient has thousands; the rarer ones join their nearest. */
const MAX_COMPARED = 24
const BLACK = '#1a1a1a'
/** Below this Lab chroma a colour is a grey, which is black drawn lightly. */
const GREY_CHROMA = 12
/** Closer than this, two colours need no pens of their own. */
const SAME_COLOR = 20

const NAMED: SetPen[] = [
  { name: 'Black', color: BLACK },
  { name: 'Red', color: '#d01c1c' },
  { name: 'Orange', color: '#f58220' },
  { name: 'Yellow', color: '#f7d917' },
  { name: 'Green', color: '#158a35' },
  { name: 'Light green', color: '#7ac943' },
  { name: 'Turquoise', color: '#12a5a5' },
  { name: 'Light blue', color: '#33a1e0' },
  { name: 'Blue', color: '#1a45c0' },
  { name: 'Purple', color: '#7a2aa8' },
  { name: 'Pink', color: '#ec3f96' },
  { name: 'Brown', color: '#7b4a21' },
]

// ---- colour ------------------------------------------------------------------------------------

type Triple = [number, number, number]

const rgb = (hex: string): Triple => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Triple
const hex = (c: Triple) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')

/** 0 = black, 1 = white; the same measure the print helper uses. */
export function luminance(color: string): number {
  const [r, g, b] = rgb(color)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const labs = new Map<string, Triple>()
/** CIE Lab, where distance is close to how different two colours look. */
function lab(color: string): Triple {
  let known = labs.get(color)
  if (!known) {
    if (labs.size > 5000) labs.clear()
    labs.set(color, (known = toLab(color)))
  }
  return known
}

function toLab(color: string): Triple {
  const [r, g, b] = rgb(color).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

const distance = (a: string, b: string) => {
  const [p, q] = [lab(a), lab(b)]
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

const nearest = <T extends { color: string }>(color: string, among: T[]): T =>
  among.reduce((best, p) => (distance(color, p.color) < distance(color, best.color) ? p : best))

const isGrey = (color: string) => Math.hypot(lab(color)[1], lab(color)[2]) < GREY_CHROMA

/** The ink a colour is made of, without the paper showing through: pink is red, grey is black. */
function fullInk(color: string): string {
  if (isGrey(color)) return BLACK
  const absorbed = rgb(color).map((v) => 1 - v)
  const most = Math.max(...absorbed)
  return hex(absorbed.map((v) => 1 - v / most) as Triple)
}

// ---- suggestions -------------------------------------------------------------------------------

/** Roughly how much there is to draw. */
function amount(el: DocElement): number {
  if (el.type === 'text') {
    const { text, size } = el.params as TextParams
    return text.length * size
  }
  if (el.type !== 'path') return 1
  const { contours, hatch } = el.params as PathParams
  let length = 0
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { nodes } of contours) {
    nodes.forEach((n, i) => {
      if (i) length += Math.hypot(n.x - nodes[i - 1].x, n.y - nodes[i - 1].y)
      x0 = Math.min(x0, n.x)
      y0 = Math.min(y0, n.y)
      x1 = Math.max(x1, n.x)
      y1 = Math.max(y1, n.y)
    })
  }
  return length + (hatch.pattern === 'none' || !contours.length ? 0 : ((x1 - x0) * (y1 - y0)) / hatch.spacing)
}

interface Ink {
  color: string
  weight: number
}

function inksOf(elements: DocElement[]): Ink[] {
  const weights = new Map<string, number>()
  for (const el of elements) {
    if (el.type === 'group' || el.type === 'clip' || el.clipRole === 'mask') continue
    const color = el.ink ? fullInk(el.ink) : BLACK // photos are drawn in black
    weights.set(color, (weights.get(color) ?? 0) + amount(el))
  }
  const inks = [...weights].map(([color, weight]) => ({ color, weight })).sort((a, b) => b.weight - a.weight)
  const main = inks.slice(0, MAX_COMPARED)
  for (const rare of inks.slice(MAX_COMPARED)) nearest(rare.color, main).weight += rare.weight
  return main
}

/** Lightest first, so that a dark pen's ink is never smeared into a light one's. */
function toPens(inks: { color: string }[], set?: SetPen[]): Pen[] {
  const used = new Map<string, number>()
  return [...inks]
    .sort((a, b) => lab(b.color)[0] - lab(a.color)[0])
    .map(({ color }, id) => {
      const name = nearest(color, set ?? NAMED).name
      const count = (used.get(name) ?? 0) + 1
      used.set(name, count)
      return { id, name: count > 1 ? `${name} ${count}` : name, color, fromPage: true }
    })
}

/** One suggestion for each number of pens, from a single one up. With `set`, only its pens are
 *  used. A page without colours gets just the first. */
export function penChoices(elements: DocElement[], set?: SetPen[]): Pen[][] {
  let inks = inksOf(elements)
  if (set?.length) {
    const byPen = new Map<string, number>()
    for (const { color, weight } of inks) {
      const pen = nearest(color, set).color
      byPen.set(pen, (byPen.get(pen) ?? 0) + weight)
    }
    inks = [...byPen].map(([color, weight]) => ({ color, weight }))
  }
  const choices: Pen[][] = []
  while (inks.length > 1) {
    const distinct = inks.every((a, i) => inks.every((b, j) => i >= j || distance(a.color, b.color) > SAME_COLOR))
    if (distinct && inks.length <= MAX_PENS) choices.unshift(toPens(inks, set))
    // Join the two whose joining is noticed least: alike, or with little drawn in one of them.
    let best = { cost: Infinity, i: 0, j: 0 }
    for (let i = 0; i < inks.length; i++)
      for (let j = i + 1; j < inks.length; j++) {
        const [a, b] = [Math.sqrt(inks[i].weight), Math.sqrt(inks[j].weight)]
        const cost = ((a * b) / (a + b || 1)) * distance(inks[i].color, inks[j].color) ** 2
        if (cost < best.cost) best = { cost, i, j }
      }
    const [a, b] = [inks[best.i], inks[best.j]]
    // Black text stays black: colour is what gets lost.
    const first = isGrey(a.color) || (a.weight >= b.weight && !isGrey(b.color))
    const joined = { color: first ? a.color : b.color, weight: a.weight + b.weight }
    inks = [...inks.filter((k) => k !== a && k !== b), joined]
  }
  return [ONE_PEN, ...choices]
}

// ---- giving out the pens -----------------------------------------------------------------------

/** Spacing the print helper gives black (0) to white (1). */
const spacingFor = (tone: number) => 0.6 + 2.4 * Math.min(1, Math.max(0, tone))

/** Every part with the pen closest to its colour. A filled area is spaced by how much of that pen's
 *  ink its colour needs: a red area is dense in red, but a mid grey in black. */
export function assignPens(elements: DocElement[], pens: Pen[], style: FillStyle): DocElement[] {
  const darkest = pens.reduce((a, b) => (luminance(b.color) < luminance(a.color) ? b : a))
  const respaced = elements.map((el) => {
    if (el.type === 'group' || el.type === 'clip') return el
    const pen = el.ink && pens.length > 1 ? nearest(fullInk(el.ink), pens) : darkest
    const hatch = (el.params as { hatch?: Hatch } | null)?.hatch
    if (!el.ink || !hatch?.original || hatch.own) return { ...el, pen: pen.id }
    const paper = pen.color === BLACK ? 0 : luminance(pen.color)
    const spacing = spacingFor(1 - (1 - luminance(el.ink)) / (1 - paper || 1))
    return { ...el, pen: pen.id, params: { ...(el.params as object), hatch: { ...hatch, original: { ...hatch.original, spacing } } } }
  })
  // Areas without an `original` did not come from a print and keep their look.
  return respaced.map((el) =>
    (el.params as { hatch?: Hatch } | null)?.hatch?.original ? restyleFills([el], style)[0] : el,
  )
}
