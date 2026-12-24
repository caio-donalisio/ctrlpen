// One fill style for a whole page. A print arrives with every filled area hatched in lines whose
// spacing says how dark it was; this swaps the pattern, angle and density of them all at once.
import type { DocElement } from '../core/types'
import { MIN_SPACING_MM, type Hatch, type HatchPattern } from '../elements/shapes'

export interface FillStyle {
  /** 'none' draws only the outline. */
  pattern: HatchPattern
  angle: number
  /** Percent: 200 puts the lines twice as close as they came, 50 twice as far apart. */
  darkness: number
  /** Outline areas that came without one. */
  outline: boolean
  /** How wide the pen draws. Lines closer than this only cost time and ink. */
  lineMm?: number
}

export const DEFAULT_FILL: FillStyle = { pattern: 'lines', angle: 45, darkness: 100, outline: false }

/** Patterns that lift the pen for every small mark. At the spacing of plain lines a dark page would
 *  be millions of them. */
const SPREAD: Partial<Record<HatchPattern, number>> = { stipple: 2, truchet: 2, maze: 2, voronoi: 2.5 }

export function restyle(hatch: Hatch, style: FillStyle): Hatch {
  const original = hatch.original ?? { spacing: hatch.spacing, stroke: hatch.stroke }
  return {
    pattern: style.pattern,
    angle: style.angle,
    spacing: Math.max(MIN_SPACING_MM, style.lineMm ?? 0, (original.spacing * 100) / style.darkness) * (SPREAD[style.pattern] ?? 1),
    stroke: style.pattern === 'none' || style.outline || original.stroke,
    original,
  }
}

/** The elements with every filled area in `style`. Lines and text strokes are returned untouched. */
export function restyleFills(elements: DocElement[], style: FillStyle): DocElement[] {
  return elements.map((el) => {
    const hatch = (el.params as { hatch?: Hatch } | null)?.hatch
    if (!hatch || hatch.own || (hatch.pattern === 'none' && !hatch.original)) return el
    return { ...el, params: { ...(el.params as object), hatch: restyle(hatch, style) } }
  })
}
