// Pure viewport math: fitting the bed, and clamping pan/zoom so the bed can't be lost.
// The rule the user asked for: if the (scaled) bed fits the viewport on an axis, that axis is
// locked centered — no panning; if it's larger, panning is allowed but clamped to the edges.

export const MIN_SCALE = 0.5 // px/mm
export const MAX_SCALE = 60

export interface Viewport {
  scale: number
  x: number
  y: number
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** Scale at which the bed fits the viewport with a margin. */
export function fitScale(
  vw: number,
  vh: number,
  bedW: number,
  bedH: number,
  margin = 24,
): number {
  if (vw <= 0 || vh <= 0) return 1
  return Math.max(
    MIN_SCALE,
    Math.min((vw - 2 * margin) / bedW, (vh - 2 * margin) / bedH),
  )
}

/** Clamp scale to limits, then center-or-clamp each axis per the fits-in-viewport rule. */
export function clampViewport(
  vp: Viewport,
  vw: number,
  vh: number,
  bedW: number,
  bedH: number,
): Viewport {
  const scale = clamp(vp.scale, MIN_SCALE, MAX_SCALE)
  const cw = bedW * scale
  const ch = bedH * scale
  const x = cw <= vw ? (vw - cw) / 2 : clamp(vp.x, vw - cw, 0)
  const y = ch <= vh ? (vh - ch) / 2 : clamp(vp.y, vh - ch, 0)
  return { scale, x, y }
}

// A turned view. The viewport's x/y and all pan and zoom maths are in "view mm": the bed as seen,
// from its top left. Only what comes from or goes to the page is converted.

/** Quarter turns of the view, clockwise in degrees. */
export const TURNS = [0, 90, 180, 270] as const
export type Turn = (typeof TURNS)[number]

interface Point {
  x: number
  y: number
}
interface Size {
  width: number
  height: number
}

/** The bed's size as seen. */
export const turnedSize = ({ width, height }: Size, turn: Turn): Size =>
  turn % 180 === 0 ? { width, height } : { width: height, height: width }

/** Page mm → view mm. */
export function toView({ x, y }: Point, { width, height }: Size, turn: Turn): Point {
  if (turn === 90) return { x: height - y, y: x }
  if (turn === 180) return { x: width - x, y: height - y }
  if (turn === 270) return { x: y, y: width - x }
  return { x, y }
}

/** View mm → page mm. */
export function fromView({ x, y }: Point, { width, height }: Size, turn: Turn): Point {
  if (turn === 90) return { x: y, y: height - x }
  if (turn === 180) return { x: width - x, y: height - y }
  if (turn === 270) return { x: width - y, y: x }
  return { x, y }
}

/** Where the page's own top left corner lies, in view mm: the point the drawing is turned around. */
export const layerOffset = (bed: Size, turn: Turn): Point => toView({ x: 0, y: 0 }, bed, turn)
