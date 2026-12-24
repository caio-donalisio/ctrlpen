// The calibration drawings, and what is worked out from what the user sees on the paper. They are plain
// strokes in page mm. Each has its own place, counted from the pen's starting corner, so that all of them fit on
// one A4 sheet that stays where it is.
import { planGrblTape, type GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { Geometry, GrblProfile, Point } from '../core/types'

export type CalibrationTest = 'speed' | 'size' | 'line' | 'lift'

/** mm/min, one strip each. A board that can't go faster than some speed draws the rest at that one. */
export const STRIP_SPEEDS = [500, 750, 1000, 1500, 2000, 3000]
/** The part of the fastest good speed to use: a full page is less kind than a short strip. */
const SAFETY = 0.8

/** The square's side, in mm. */
export const SIDE_MM = 100
/** A size this far off is a wrong setting or a wrong measurement, not a small error to correct. */
export const MAX_STRETCH = 0.1

/** Distances between the two lines of a pair, from middle to middle. */
export const PAIR_GAPS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
/** Wider than any pen. */
export const MAX_LINE_MM = 5
/** Distances between the lines of a filled block. */
export const FILL_GAPS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]

const MARGIN_MM = 10

/** How the A4 sheet lies: its long side along the bed's width, or along its height. 'each': the bed is too
 *  small for that, so every drawing goes in the same place on a sheet of its own. */
export type Sheet = 'sideways' | 'upright' | 'each'

/** Waits after moving the pen, in ms, one row of dashes each. */
export const LIFT_WAITS = [400, 300, 200, 150, 100, 50]
/** The wait that isn't being tested: long enough for any pen lift. */
const SURE_WAIT = 500

const room = (sheet: Sheet): Record<CalibrationTest, { width: number; height: number }> => ({
  speed: { width: 125, height: 104 },
  size: { width: 108, height: 110 },
  line: { width: 120, height: 41 },
  // Its two groups of rows: side by side, or one below the other.
  lift: sheet === 'upright' ? { width: 48, height: 88 } : { width: 104, height: 40 },
})

/** Distance of each drawing from the first one's place: along the bed's width, and its height. */
const PLACES: Record<Sheet, Record<CalibrationTest, [number, number]>> = {
  sideways: { speed: [0, 0], size: [135, 0], line: [0, 118], lift: [135, 118] },
  upright: { speed: [0, 0], size: [0, 112], line: [0, 230], lift: [135, 0] },
  each: { speed: [0, 0], size: [0, 0], line: [0, 0], lift: [0, 0] },
}

/** The first of these that the bed has room for, or null. */
export function sheetFor(bed: { width: number; height: number }): Sheet | null {
  const fits = (sheet: Sheet) => {
    const rooms = room(sheet)
    return (Object.keys(rooms) as CalibrationTest[]).every((t) => {
      const [across, along] = PLACES[sheet][t]
      return across + rooms[t].width + 2 * MARGIN_MM <= bed.width && along + rooms[t].height + 2 * MARGIN_MM <= bed.height
    })
  }
  return (['sideways', 'upright', 'each'] as const).find(fits) ?? null
}

type Line = [number, number][]

/** Signs drawn in single strokes, 3 x 5 mm. */
const SIGNS: Record<string, Line[]> = {
  1: [[[1.5, 0], [1.5, 5]]],
  2: [[[0, 0], [3, 0], [3, 2.5], [0, 2.5], [0, 5], [3, 5]]],
  3: [[[0, 0], [3, 0], [3, 5], [0, 5]], [[0, 2.5], [3, 2.5]]],
  4: [[[0, 0], [0, 2.5], [3, 2.5]], [[3, 0], [3, 5]]],
  5: [[[3, 0], [0, 0], [0, 2.5], [3, 2.5], [3, 5], [0, 5]]],
  6: [[[3, 0], [0, 0], [0, 5], [3, 5], [3, 2.5], [0, 2.5]]],
  7: [[[0, 0], [3, 0], [1, 5]]],
  8: [[[0, 0], [3, 0], [3, 5], [0, 5], [0, 0]], [[0, 2.5], [3, 2.5]]],
  9: [[[3, 2.5], [0, 2.5], [0, 0], [3, 0], [3, 5], [0, 5]]],
  A: [[[0, 5], [1.5, 0], [3, 5]], [[0.75, 2.5], [2.25, 2.5]]],
  B: [[[0, 2.5], [2.5, 2.5], [2.5, 0], [0, 0], [0, 5], [3, 5], [3, 2.5], [2.5, 2.5]]],
}

const at = (x: number, y: number, line: Line): Line => line.map(([u, v]) => [x + u, y + v])
const rect = (x: number, y: number, w: number, h: number): Line =>
  at(x, y, [[0, 0], [w, 0], [w, h], [0, h], [0, 0]])
const circle = (x: number, y: number, r: number): Line =>
  Array.from({ length: 49 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24)])

/** From a drawing's own coordinates (+Y down) to its place on the page. */
function place(test: CalibrationTest, lines: { line: Line; feed?: number }[], profile: GrblProfile): Geometry {
  const sheet = sheetFor(profile.bed) ?? 'each'
  const [across, along] = PLACES[sheet][test]
  const left = MARGIN_MM + across
  const top = profile.origin === 'bottom-left' ? profile.bed.height - MARGIN_MM - along - room(sheet)[test].height : MARGIN_MM + along
  const pen = profile.pens[0]?.id ?? 0
  return lines.map(({ line, feed }) => ({
    points: line.map(([u, v]): Point => ({ x: left + u, y: top + v })),
    pen,
    reversible: false,
    ...(feed ? { feed } : {}),
  }))
}

const PITCH_MM = 18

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
  return place('speed', lines, profile)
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
  return place('size', lines.map((line) => ({ line })), profile)
}

/** Above, numbered pairs of lines ever further apart: the first pair with paper between them is the finest
 *  detail the pen can show. Below, numbered blocks filled with lines ever further apart: the last solid
 *  one tells how wide a line is, which is too little to measure. */
export function lineTest(profile: GrblProfile): Geometry {
  const pairs = PAIR_GAPS.flatMap((gap, n) => {
    const x = n * 13
    const line = (u: number): Line => [[u, 7], [u, 19]]
    return [...SIGNS[n + 1].map((l) => at(x, 0, l)), line(x + 1), line(x + 1 + gap)]
  })
  const blocks = FILL_GAPS.flatMap((gap, n) => {
    const x = n * 16
    // One line to and fro, so the pen stays down.
    const fill: Line = Array.from({ length: Math.floor(10 / gap + 1e-6) + 1 }, (_, i): Line => {
      const v = 31 + i * gap
      return i % 2 ? [[x + 10, v], [x, v]] : [[x, v], [x + 10, v]]
    }).flat()
    return [...SIGNS[n + 1].map((l) => at(x, 24, l)), fill]
  })
  return place('line', [...pairs, ...blocks].map((line) => ({ line })), profile)
}

interface Dash {
  line: Line
  /** Waits in ms after lowering the pen for this line and after raising it again. */
  waits?: [number, number]
}

const DASHES = 6

/** Rows of dashes with ever shorter waits: after lowering in the first group, where dashes lose their start,
 *  and after raising in the second, where the pen drags through the gaps. */
function dashes(profile: GrblProfile): Dash[] {
  const below = sheetFor(profile.bed) === 'upright'
  return [0, 1].flatMap((group) =>
    LIFT_WAITS.flatMap((wait, n): Dash[] => {
      const [x, y] = below ? [0, group * 48 + n * 7] : [group * 56, n * 7]
      const waits: [number, number] = group ? [SURE_WAIT, wait] : [wait, SURE_WAIT]
      return [
        ...SIGNS[n + 1].map((l) => ({ line: at(x, y, l) })),
        ...Array.from({ length: DASHES }, (_, i): Dash => ({ line: [[x + 7 + i * 7, y + 2.5], [x + 11 + i * 7, y + 2.5]], waits })),
      ]
    }),
  )
}

export const liftTest = (profile: GrblProfile): Geometry => place('lift', dashes(profile), profile)

/** A drawing as a job. The one that tests the pen lift brings its own waits. */
export function calibrationTape(test: CalibrationTest, profile: GrblProfile): GrblTape {
  const tape = planGrblTape(testDrawing(test, profile), profile)
  if (test !== 'lift') return tape
  const lines = dashes(profile)
  const waitMs = new Uint16Array(tape.length)
  let n = -1
  for (let i = 0; i < tape.length; i++) {
    if (tape.kind[i] === SEG.penDown) waitMs[i] = lines[++n].waits?.[0] ?? 0
    else if (tape.kind[i] === SEG.penUp && n >= 0) waitMs[i] = lines[n].waits?.[1] ?? 0
  }
  return { ...tape, waitMs }
}

export const testDrawing = (test: CalibrationTest, profile: GrblProfile): Geometry =>
  ({ speed: speedTest, size: sizeTest, line: lineTest, lift: liftTest })[test](profile)

/** The speed to draw with, when this is the fastest strip that came out well. */
export const safeSpeed = (fastestGood: number): number => Math.round((fastestGood * SAFETY) / 50) * 50

/** The wait to use, when this is the shortest that came out well. */
export const safeWait = (shortestGood: number): number => Math.ceil((shortestGood * 1.25) / 10) * 10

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
