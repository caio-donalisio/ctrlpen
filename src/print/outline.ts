// The paper outline as a job: the raised pen follows the edge of the sheet from its starting
// corner, so the user can check where the paper lies before drawing on it. It runs through the
// normal plot session, which gives it stop and disconnect handling.
import { MAX_SEG_MM, type GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { GrblProfile } from '../core/types'

/** mm/min: slow enough to watch the pen tip against the paper's edge. */
export const OUTLINE_SPEED = 1500

/** The profile without its own start and end commands, which could lower the pen. */
export function outlineProfile(profile: GrblProfile): GrblProfile {
  return { ...profile, preamble: '', postamble: '' }
}

/** Work zero is the paper's starting corner for either bed origin, as in a plot. */
export function outlineTape(paper: { width: number; height: number }, profile: GrblProfile): GrblTape {
  const w = Math.min(paper.width, profile.bed.width)
  const h = Math.min(paper.height, profile.bed.height)
  // [kind, x, y, distance, is a side's first move (where a pause may land)]
  const steps: [number, number, number, number, number][] = [[SEG.penUp, 0, 0, 0, 0]]
  let [x, y, dist] = [0, 0, 0]
  for (const [toX, toY] of [[w, 0], [w, h], [0, h], [0, 0]]) {
    const len = Math.hypot(toX - x, toY - y)
    const n = Math.max(1, Math.ceil(len / MAX_SEG_MM))
    for (let i = 1; i <= n; i++)
      steps.push([SEG.motion, x + ((toX - x) * i) / n, y + ((toY - y) * i) / n, dist + (len * i) / n, i === 1 ? 1 : 0])
    ;[x, y, dist] = [toX, toY, dist + len]
  }
  const length = steps.length
  return {
    kind: Uint8Array.from(steps, (s) => s[0]),
    x: Float32Array.from(steps, (s) => s[1]),
    y: Float32Array.from(steps, (s) => s[2]),
    dist: Float32Array.from(steps, (s) => s[3]),
    blockStart: Uint8Array.from(steps, (s) => s[4]),
    pressure: new Float32Array(length),
    penDown: new Uint8Array(length),
    feed: new Float32Array(length),
    pen: new Uint16Array(length),
    totalDist: dist,
    length,
  }
}
