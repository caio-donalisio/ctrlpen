// Where magnets can hold the sheet. They may be tall, so the pen must not even pass over one raised:
// a place is good only if the pen holder stays clear of it on every move of the job, and on the straight
// line between the corner and any point of it, which is how Stop, Resume and an interrupted job travel.
//
// All in machine mm, as the tape: (0, 0) is the corner the pen starts from.
import type { GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import { raisedTape } from './outline'

export interface Place {
  x: number
  y: number
}

export interface MagnetOptions {
  radius: number
  /** Free space around the magnet for the pen and its holder. */
  room: number
  count: number
}

export const MAX_MAGNETS = 14
/** mm/min: brisk, but slow enough to follow. */
export const POINT_SPEED = 3000

const STEP_MM = 2
/** Points along the job this close together stand for all of it on the ways home. */
const SAMPLE_MM = 1
/** Added for what falls between those points and between directions. */
const SLACK_MM = 1
const DIRECTIONS = 1440
/** How far a magnet may be from the corner it is meant to hold, as part of the paper's shorter side. */
const REACH = 1 / 3
/** How much farther in than right at the edge a magnet may lie. */
const INWARD_MM = 15

/** Positions along one side: evenly spread, and those where a magnet lies just inside the paper. */
function positions(length: number, radius: number): number[] {
  const n = Math.max(1, Math.ceil(length / STEP_MM))
  const all = Array.from({ length: n + 1 }, (_, i) => (length * i) / n)
  if (2 * radius <= length) all.push(radius, length - radius)
  return all.sort((a, b) => a - b)
}

/** The best places, most useful first, so asking for more only adds to them. Fewer than asked for if
 *  there is no room. */
export function magnetPlaces(tapes: GrblTape[], paper: { width: number; height: number }, { radius, room, count }: MagnetOptions): Place[] {
  const { width: w, height: h } = paper
  const keep = radius + room
  const xs = positions(w, radius)
  const ys = positions(h, radius)
  const blocked = new Uint8Array(xs.length * ys.length)

  const block = (ax: number, ay: number, bx: number, by: number) => {
    const [dx, dy] = [bx - ax, by - ay]
    const len2 = dx * dx + dy * dy
    const [left, right] = [Math.min(ax, bx) - keep, Math.max(ax, bx) + keep]
    const [low, high] = [Math.min(ay, by) - keep, Math.max(ay, by) + keep]
    // The first position that can matter: they are at most STEP_MM apart.
    for (let j = Math.max(0, Math.floor((low / h) * (ys.length - 3))); j < ys.length && ys[j] <= high; j++) {
      if (ys[j] < low) continue
      for (let i = Math.max(0, Math.floor((left / w) * (xs.length - 3))); i < xs.length && xs[i] <= right; i++) {
        const k = j * xs.length + i
        if (blocked[k] || xs[i] < left) continue
        const t = len2 > 0 ? Math.min(1, Math.max(0, ((xs[i] - ax) * dx + (ys[j] - ay) * dy) / len2)) : 0
        if (Math.hypot(xs[i] - ax - dx * t, ys[j] - ay - dy * t) < keep) blocked[k] = 1
      }
    }
  }

  // The farthest the job gets from the corner in each direction, 0 to 90 degrees.
  const farthest = new Float32Array(DIRECTIONS + 1)
  const direction = (x: number, y: number) => (Math.atan2(Math.max(0, y), Math.max(0, x)) / (Math.PI / 2)) * DIRECTIONS

  block(0, 0, 0, 0)
  for (const tape of tapes) {
    let [x, y] = [0, 0]
    for (let i = 0; i < tape.length; i++) {
      if (tape.kind[i] !== SEG.motion) continue
      const [toX, toY] = [tape.x[i], tape.y[i]]
      block(x, y, toX, toY)
      const n = Math.max(1, Math.ceil(Math.hypot(toX - x, toY - y) / SAMPLE_MM))
      for (let s = 1; s <= n; s++) {
        const [px, py] = [x + ((toX - x) * s) / n, y + ((toY - y) * s) / n]
        const d = Math.round(direction(px, py))
        farthest[d] = Math.max(farthest[d], Math.hypot(px, py))
      }
      ;[x, y] = [toX, toY]
    }
  }

  const onTheWayHome = (x: number, y: number) => {
    const d = Math.hypot(x, y)
    const wide = keep + SLACK_MM
    if (d <= wide) return true
    const spread = (Math.asin(wide / d) / (Math.PI / 2)) * DIRECTIONS
    const middle = direction(x, y)
    const reach = Math.sqrt(d * d - wide * wide)
    for (let i = Math.max(0, Math.floor(middle - spread)); i <= Math.min(DIRECTIONS, Math.ceil(middle + spread)); i++)
      if (farthest[i] >= reach) return true
    return false
  }

  const free: Place[] = []
  for (let j = 0; j < ys.length; j++)
    for (let i = 0; i < xs.length; i++)
      if (!blocked[j * xs.length + i] && !onTheWayHome(xs[i], ys[j])) free.push({ x: xs[i], y: ys[j] })

  const chosen: Place[] = []
  const wanted = Math.min(count, MAX_MAGNETS)
  const toOthers = (p: Place) => Math.min(...chosen.map((c) => Math.hypot(p.x - c.x, p.y - c.y)))
  const apart = 2 * radius + 1

  // The corners first, or as near to them as possible; the one the pen starts from last.
  const [right, top] = [w - radius, h - radius]
  for (const [cx, cy] of [[right, top], [right, radius], [radius, top], [radius, radius]]) {
    if (chosen.length >= wanted) break
    let best: Place | null = null
    let nearest = Math.min(w, h) * REACH
    for (const p of free) {
      const d = Math.hypot(p.x - cx, p.y - cy)
      if (d < nearest && toOthers(p) >= apart) [best, nearest] = [p, d]
    }
    if (best) chosen.push(best)
  }

  // Then along the edges, each time in the widest gap; a little farther in only once the edges are full.
  for (const inward of [0, INWARD_MM]) {
    const band = free.filter((p) => Math.min(p.x, p.y, w - p.x, h - p.y) <= radius + inward)
    while (chosen.length < wanted) {
      let best: Place | null = null
      let widest = apart
      for (const p of band) {
        const d = toOthers(p)
        if (d >= widest && (d > widest || !best)) [best, widest] = [p, d]
      }
      if (!best) break
      chosen.push(best)
    }
  }
  return chosen
}

/** The other places the pen would come too close to on its straight way to one, if magnets lie there already. */
export function inTheWay(places: Place[], target: number, keep: number): number[] {
  const { x, y } = places[target]
  const len2 = x * x + y * y
  return places.flatMap((p, i) => {
    if (i === target) return []
    const t = len2 > 0 ? Math.min(1, Math.max(0, (p.x * x + p.y * y) / len2)) : 0
    return Math.hypot(p.x - x * t, p.y - y * t) < keep ? [i] : []
  })
}

/** Go above a place with the pen up, wait there, and come back. */
export const pointTape = (place: Place): GrblTape => raisedTape([{ ...place, wait: true }, { x: 0, y: 0 }])
