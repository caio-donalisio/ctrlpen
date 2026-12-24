// The two calibration drawings, and what is worked out from what the user sees on the paper. They are
// plain strokes in page mm near the pen's starting corner, so any sheet of about A5 will do.
import type { Geometry, GrblProfile, Point } from '../core/types'

export type CalibrationTest = 'speed' | 'size'

/** mm/min, one strip each. A board that can't go faster than some speed draws the rest at that one. */
export const STRIP_SPEEDS = [500, 750, 1000, 1500, 2000, 3000]
/** The part of the fastest good speed to use: a full page is less kind than a short strip. */
const SAFETY = 0.8

/** The square's side, in mm. */
export const SIDE_MM = 100
/** A size this far off is a wrong setting or a wrong measurement, not a small error to correct. */
export const MAX_STRETCH = 0.1

const MARGIN_MM = 10
/** The room either drawing needs, counted from the starting corner. */
export const CALIBRATION_FITS = { width: 135, height: 120 }

type Line = [number, number][]

/** Signs drawn in single strokes, 3 x 5 mm. */
const SIGNS: Record<string, Line[]> = {
  1: [[[1.5, 0], [1.5, 5]]],
  2: [[[0, 0], [3, 0], [3, 2.5], [0, 2.5], [0, 5], [3, 5]]],
  3: [[[0, 0], [3, 0], [3, 5], [0, 5]], [[0, 2.5], [3, 2.5]]],
  4: [[[0, 0], [0, 2.5], [3, 2.5]], [[3, 0], [3, 5]]],
  5: [[[3, 0], [0, 0], [0, 2.5], [3, 2.5], [3, 5], [0, 5]]],
  6: [[[3, 0], [0, 0], [0, 5], [3, 5], [3, 2.5], [0, 2.5]]],
  A: [[[0, 5], [1.5, 0], [3, 5]], [[0.75, 2.5], [2.25, 2.5]]],
  B: [[[0, 2.5], [2.5, 2.5], [2.5, 0], [0, 0], [0, 5], [3, 5], [3, 2.5], [2.5, 2.5]]],
}

const at = (x: number, y: number, line: Line): Line => line.map(([u, v]) => [x + u, y + v])
const rect = (x: number, y: number, w: number, h: number): Line =>
  at(x, y, [[0, 0], [w, 0], [w, h], [0, h], [0, 0]])
const circle = (x: number, y: number, r: number): Line =>
  Array.from({ length: 49 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)])

/** From a drawing's own coordinates (+Y down, `height` tall) to the page, beside the starting corner. */
function place(lines: { line: Line; feed?: number }[], height: number, profile: GrblProfile): Geometry {
  const top = profile.origin === 'bottom-left' ? profile.bed.height - MARGIN_MM - height : MARGIN_MM
  const pen = profile.pens[0]?.id ?? 0
  return lines.map(({ line, feed }) => ({
    points: line.map(([u, v]): Point => ({ x: MARGIN_MM + u, y: top + v })),
    pen,
    reversible: false,
    ...(feed ? { feed } : {}),
  }))
}

const PITCH_MM = 18
const STRIP_MM = 14

/** Numbered strips of sharp corners, a circle, a square and long lines. */
export function speedTest(profile: GrblProfile): Geometry {
  const lines = STRIP_SPEEDS.flatMap((feed, n) => {
    const y = n * PITCH_MM
    const zigzag: Line = Array.from({ length: 16 }, (_, i) => [8 + i * 3, y + (i % 2 ? 1 : 13)])
    const long = [2, 7, 12].map((v): Line => [[85, y + v], [125, y + v]])
    return [
      ...SIGNS[n + 1].map((line) => ({ line: at(0, y + 4, line) })),
      ...[zigzag, circle(62, y + 7, 5), rect(71, y + 2, 10, 10), ...long].map((line) => ({ line, feed })),
    ]
  })
  return place(lines, (STRIP_SPEEDS.length - 1) * PITCH_MM + STRIP_MM, profile)
}

/** A square, quick moves from corner to corner, and the same square again: a second line beside the
 *  first shows that something slipped. A is the side along the bed's width, B the other. */
export function sizeTest(profile: GrblProfile): Geometry {
  const square = rect(8, 0, SIDE_MM, SIDE_MM)
  const near = 20
  const far = SIDE_MM - 20
  const ticks = [[near, near], [far, far], [far, near], [near, far], [near, near + 5], [far, far + 5], [far, near + 5], [near, far + 5]]
    .map(([x, y]): Line => [[8 + x, y], [11 + x, y]])
  const lines = [square, ...SIGNS.A.map((l) => at(56, 104, l)), ...SIGNS.B.map((l) => at(0, 47, l)), ...ticks, square]
  return place(lines.map((line) => ({ line })), 110, profile)
}

export const testDrawing = (test: CalibrationTest, profile: GrblProfile): Geometry =>
  test === 'speed' ? speedTest(profile) : sizeTest(profile)

/** The speed to draw with, when this is the fastest strip that came out well. */
export const safeSpeed = (fastestGood: number): number => Math.round((fastestGood * SAFETY) / 50) * 50

/** The size correction after measuring the square's sides, which were drawn with `current`. Null when
 *  it would be too large to be right. */
export function correctedStretch(
  current: GrblProfile['stretch'],
  { a, b }: { a: number; b: number },
): { x: number; y: number } | null {
  const x = ((current?.x ?? 1) * SIDE_MM) / a
  const y = ((current?.y ?? 1) * SIDE_MM) / b
  return [x, y].every((v) => Math.abs(v - 1) <= MAX_STRETCH) ? { x, y } : null
}
