// Going on with a plot that was cut short: by Stop, a reload or a pulled cable. How far the machine
// said it got is saved while plotting; later the same job is rebuilt and only its rest is sent.
import { MAX_SEG_MM, type GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'

/** Drawn again at the join, so a slightly misplaced restart leaves no gap. */
const OVERLAP_MM = 2
/** Less than this at either end is "not started" or "finished". */
const NOTHING_MM = 1
const KEY = 'pp-progress'
const MAX_REMEMBERED = 20

export interface Progress {
  /** Distance along the job, and its whole length, in mm. */
  dist: number
  total: number
  /** Which job this was: see `tapeSignature`. */
  signature: string
}

/** Identifies a job by its path. Speeds and pen heights aren't part of it, so they can be adjusted
 *  before going on. */
export function tapeSignature(tape: GrblTape): string {
  let hash = 0x811c9dc5
  for (const values of [tape.kind, tape.pen, tape.x, tape.y]) {
    for (const byte of new Uint8Array(values.buffer, values.byteOffset, values.byteLength))
      hash = Math.imul(hash ^ byte, 0x01000193)
  }
  return `${tape.length}-${(hash >>> 0).toString(16)}`
}

/** The part of a job from just before `reached` (mm) on. It starts at work zero like any job, and
 *  its distances carry on from the original's. */
export function resumeTape(tape: GrblTape, reached: number): GrblTape {
  const from = Math.max(0, reached - OVERLAP_MM)
  let first = 0
  while (first < tape.length && !(tape.kind[first] === SEG.motion && tape.dist[first] > from)) first++
  if (first === tape.length) first = tape.length - 1 // only the way home is left
  const before = first - 1
  const x = before >= 0 ? tape.x[before] : 0
  const y = before >= 0 ? tape.y[before] : 0
  const start = before >= 0 ? tape.dist[before] : 0
  const draws = tape.penDown[first] === 1

  // Pen up, travel to where the rest begins, and lower the pen if that is mid-line.
  const lead: { kind: number; x: number; y: number; pressure: number }[] = [{ kind: SEG.penUp, x: 0, y: 0, pressure: 0 }]
  const steps = Math.ceil(Math.hypot(x, y) / MAX_SEG_MM)
  for (let i = 1; i <= steps; i++) lead.push({ kind: SEG.motion, x: (x * i) / steps, y: (y * i) / steps, pressure: 0 })
  if (draws) lead.push({ kind: SEG.penDown, x, y, pressure: tape.pressure[before] ?? 1 })

  const n = lead.length
  const length = n + tape.length - first
  const join = <T extends Uint8Array | Uint16Array | Float32Array>(head: T, all: T): T => {
    head.set(all.subarray(first), n)
    return head
  }
  const out: GrblTape = {
    kind: join(new Uint8Array(length), tape.kind),
    x: join(new Float32Array(length), tape.x),
    y: join(new Float32Array(length), tape.y),
    pressure: join(new Float32Array(length), tape.pressure),
    penDown: join(new Uint8Array(length), tape.penDown),
    feed: join(new Float32Array(length), tape.feed),
    dist: join(new Float32Array(length).fill(start), tape.dist),
    pen: join(new Uint16Array(length).fill(tape.pen[first]), tape.pen),
    blockStart: join(new Uint8Array(length), tape.blockStart),
    totalDist: tape.totalDist,
    length,
  }
  lead.forEach((s, i) => {
    out.kind[i] = s.kind
    out.x[i] = s.x
    out.y[i] = s.y
    out.pressure[i] = s.pressure
  })
  return out
}

function load(): Record<string, Progress> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return all && typeof all === 'object' ? (all as Record<string, Progress>) : {}
  } catch {
    return {}
  }
}

function store(entries: [string, Progress][]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries.slice(-MAX_REMEMBERED))))
  } catch {
    // Storage full or blocked: this plot can't be continued later.
  }
}

const others = (docId: string) => Object.entries(load()).filter(([id]) => id !== docId)

export const saveProgress = (docId: string, progress: Progress): void => store([...others(docId), [docId, progress]])
export const clearProgress = (docId: string): void => store(others(docId))

/** Where a document's plot was cut short, or null when there is nothing to go on with. */
export function progressOf(docId: string): Progress | null {
  const p = load()[docId]
  if (!p || typeof p.dist !== 'number' || typeof p.total !== 'number' || typeof p.signature !== 'string') return null
  return p.dist > NOTHING_MM && p.dist < p.total - NOTHING_MM ? p : null
}
