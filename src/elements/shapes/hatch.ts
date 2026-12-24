// Hatch (fill) settings shared by all closed shapes, plus helpers that turn an outline + hatch
// into fill strokes via the Rust routines. `spacing` is the density (mm between lines/rings).
import { hatchGeometry, concentricGeometry } from '../../core/wasm/shapes'
import type { Geometry, Point } from '../../core/types'

export type HatchPattern =
  | 'none'
  | 'lines'
  | 'cross'
  | 'grid'
  | 'concentric'
  | 'fermat'
  | 'hilbert'
  | 'stipple'
  | 'scribble'
  | 'gradient'
  | 'voronoi'
  | 'truchet'
  | 'spiral'
  | 'maze'

export interface Hatch {
  pattern: HatchPattern
  /** Line / ring spacing in mm — smaller is denser. */
  spacing: number
  /** Hatch angle in degrees (used by lines + cross). */
  angle: number
  /** Draw the outline. The invariant (enforced by {@link sanitizeHatch} + the inspector) is that a
   *  shape is never both strokeless and fill-less: `stroke=false` requires `pattern !== 'none'`. */
  stroke: boolean
  /** How the area came from the print, kept while a page-wide fill style is applied to it
   *  (print/fills.ts). */
  original?: { spacing: number; stroke: boolean }
  /** Set for this one area, so the page's fill style leaves it alone. */
  own?: true
}

/** Closest spacing allowed, so an absurd density can't blow up generate(). */
export const MIN_SPACING_MM = 0.3

/** Stroke part tags for the outline-vs-fill split every hatch-fillable shape shares. The outline
 *  and the fill are the natural layers of such a shape on export (the fill's individual hatch
 *  directions stay one layer - that would be a second axis). */
export const PART_OUTLINE = 1
export const PART_FILL = 2

/** A hatch-fillable shape's geometry: its outline (if stroked) then its fill, each tagged as a part. */
export function outlineAndFill(outline: Geometry, fill: Geometry, stroke: boolean): Geometry {
  return [
    ...(stroke ? outline.map((s) => ({ ...s, part: PART_OUTLINE })) : []),
    ...fill.map((s) => ({ ...s, part: PART_FILL })),
  ]
}

/** Registry `partLabel` for the outline/fill split. */
export const outlineFillLabel = (_p: unknown, part: number): string =>
  part === PART_OUTLINE ? 'Outline' : part === PART_FILL ? 'Fill' : `Part ${part}`

export const defaultHatch = (): Hatch => ({ pattern: 'none', spacing: 3, angle: 45, stroke: true })

/** WASM pattern codes for the polygon-based fills. Rect/ellipse use the exact parametric
 *  `concentric` instead; arbitrary polygons (paths) fall through to the marching-squares one here. */
const CODE: Record<Exclude<HatchPattern, 'none'>, number> = {
  lines: 0,
  cross: 1,
  grid: 2,
  hilbert: 3,
  concentric: 4,
  stipple: 5,
  scribble: 6,
  gradient: 7,
  voronoi: 8,
  truchet: 9,
  spiral: 10,
  maze: 11,
  fermat: 12,
}

export const HATCH_PATTERNS: HatchPattern[] = [
  'none',
  'lines',
  'cross',
  'grid',
  'concentric',
  'fermat',
  'hilbert',
  'stipple',
  'scribble',
  'gradient',
  'voronoi',
  'truchet',
  'spiral',
  'maze',
]
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)

export function sanitizeHatch(raw: unknown): Hatch {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pattern = HATCH_PATTERNS.includes(o.pattern as HatchPattern) ? (o.pattern as HatchPattern) : 'none'
  // A shape with no fill must keep its outline, else it makes no marks at all.
  const stroke = pattern === 'none' ? true : typeof o.stroke === 'boolean' ? o.stroke : true
  const spacing = Math.max(MIN_SPACING_MM, num(o.spacing, 3))
  const hatch: Hatch = { pattern, spacing, angle: num(o.angle, 45), stroke }
  if (o.own === true) hatch.own = true
  const from = o.original as Hatch['original'] | undefined
  if (from && typeof from === 'object')
    hatch.original = { spacing: Math.max(MIN_SPACING_MM, num(from.spacing, 3)), stroke: from.stroke === true }
  return hatch
}

/** Flatten rings to one xy buffer + a CSR ring-starts array (point units), dropping degenerate rings. */
function ringsToFlat(rings: Point[][]): { xy: Float32Array; starts: Uint32Array } | null {
  const valid = rings.filter((r) => r.length >= 3)
  if (!valid.length) return null
  const total = valid.reduce((a, r) => a + r.length, 0)
  const xy = new Float32Array(total * 2)
  const starts = new Uint32Array(valid.length + 1)
  let o = 0
  for (let i = 0; i < valid.length; i++) {
    starts[i] = o
    for (const p of valid[i]) {
      xy[o * 2] = p.x
      xy[o * 2 + 1] = p.y
      o++
    }
  }
  starts[valid.length] = o
  return { xy, starts }
}

/** Any polygon fill (lines/cross/grid/concentric/hilbert) over one or more rings, even-odd → holes. */
function polygonFill(rings: Point[][], hatch: Hatch): Geometry {
  const flat = ringsToFlat(rings)
  if (!flat) return []
  return hatchGeometry(flat.xy, flat.starts, CODE[hatch.pattern as keyof typeof CODE], hatch.spacing, hatch.angle)
}

export function rectFill(w: number, h: number, outline: Point[], hatch: Hatch): Geometry {
  if (hatch.pattern === 'none') return []
  if (hatch.pattern === 'concentric') return concentricGeometry(0, w, h, hatch.spacing)
  return polygonFill([outline], hatch)
}

export function ellipseFill(rx: number, ry: number, outline: Point[], hatch: Hatch): Geometry {
  if (hatch.pattern === 'none') return []
  if (hatch.pattern === 'concentric') return concentricGeometry(1, rx, ry, hatch.spacing)
  return polygonFill([outline], hatch)
}

/** Closed paths: all closed contours fill together (even-odd → holes); polygon concentric included. */
export function pathFill(rings: Point[][], hatch: Hatch): Geometry {
  if (hatch.pattern === 'none') return []
  return polygonFill(rings, hatch)
}
