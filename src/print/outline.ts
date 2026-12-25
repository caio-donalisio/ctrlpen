// The paper outline as a job: the raised pen follows the edge of the sheet from its starting
// corner, so the user can check where the paper lies before drawing on it. It runs through the
// normal plot session, which gives it stop and disconnect handling.
import { MAX_SEG_MM, type GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { GrblProfile } from '../core/types'
import type { Turn } from '../canvas/viewport'
import { PUT_PEN_BACK } from './penAway'

/** mm/min: slow enough to watch the pen tip against the paper's edge. */
export const OUTLINE_SPEED = 1500

/** The profile without its own start and end commands, which could lower the pen. */
export function outlineProfile(profile: GrblProfile): GrblProfile {
  return { ...profile, preamble: '', postamble: '' }
}

/** Raised moves from work zero, the paper's starting corner for either bed origin, as in a plot. After
 *  a stop with `wait` the job asks before it goes on. */
export function raisedTape(stops: { x: number; y: number; wait?: boolean }[]): GrblTape {
  // [kind, x, y, distance]
  const steps: [number, number, number, number][] = [[SEG.penUp, 0, 0, 0]]
  let [x, y, dist] = [0, 0, 0]
  for (const { x: toX, y: toY, wait } of stops) {
    const len = Math.hypot(toX - x, toY - y)
    const n = Math.max(1, Math.ceil(len / MAX_SEG_MM))
    for (let i = 1; i <= n; i++)
      steps.push([SEG.motion, x + ((toX - x) * i) / n, y + ((toY - y) * i) / n, dist + (len * i) / n])
    ;[x, y, dist] = [toX, toY, dist + len]
    if (wait) steps.push([SEG.pauseFiducial, x, y, dist])
  }
  const length = steps.length
  return {
    kind: Uint8Array.from(steps, (s) => s[0]),
    x: Float32Array.from(steps, (s) => s[1]),
    y: Float32Array.from(steps, (s) => s[2]),
    dist: Float32Array.from(steps, (s) => s[3]),
    blockStart: new Uint8Array(length), // pausing holds mid-move instead
    pressure: new Float32Array(length),
    penDown: new Uint8Array(length),
    feed: new Float32Array(length),
    pen: new Uint16Array(length),
    totalDist: dist,
    length,
  }
}

export function outlineTape(paper: { width: number; height: number }, profile: GrblProfile): GrblTape {
  const w = Math.min(paper.width, profile.bed.width)
  const h = Math.min(paper.height, profile.bed.height)
  return raisedTape([{ x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: 0, y: 0 }])
}

/** Less room than this around the sheet, and the start has to be the plotter's own corner. */
const TIGHT_MM = 10

/** What the pen is about to do, for the user to check against the machine. */
export function outlineNotice(paper: { width: number; height: number }, profile: GrblProfile, penAway: boolean, corner = false, turn: Turn = 0): string {
  const { bed, origin } = profile
  // Clockwise from "to the right", and turned along with the view.
  const seen = (degrees: number) => ['to the right', 'down', 'to the left', 'up'][((degrees + turn) % 360) / 90]
  const across = seen(0)
  const along = seen(origin === 'bottom-left' ? 270 : 90)
  const tight = bed.width - paper.width < TIGHT_MM || bed.height - paper.height < TIGHT_MM
  return [
    corner ? 'The raised pen first goes back to the corner you set.' : penAway ? PUT_PEN_BACK : '',
    `${corner ? 'Then it goes' : 'The raised pen will go'} ${Math.round(paper.width)} mm ${across} and ${Math.round(paper.height)} mm ${along}, ` +
      `as seen on the screen${corner ? '' : ', counted from where the pen is now'}.`,
    'Take any magnets off the edge first.',
    tight
      ? `That is nearly all the plotter can reach (${bed.width} × ${bed.height} mm), so ${corner ? 'that corner must be' : 'the pen must start'} at the very ` +
        `end of its travel, in the plotter's ${origin} corner (the black dot on the screen). From anywhere else it will hit the frame.`
      : `Make sure there is that much room, and that ${corner ? 'you set it' : 'the pen is'} above the corner of the paper that has the black dot on the screen.`,
  ]
    .filter(Boolean)
    .join(' ')
}
