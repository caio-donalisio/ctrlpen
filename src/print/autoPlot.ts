// Plot a print without a click. This is only the decision: what must be true before the pen may
// move, and what happens between pages. The machine and the dialogs are passed in.
import type { GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { GrblProfile } from '../core/types'

/** A print that has been opened in the editor. */
export interface PrintedJob {
  name: string
  /** One document per page, in page order. */
  docIds: string[]
  /** Reasons a person should look at it first. */
  problems: string[]
}

/** Steps that can fail resolve to the reason, or null when all is well. */
export interface AutoPlotMachine {
  open(docId: string): void
  ready(): Promise<string | null>
  connect(): Promise<string | null>
  estimateMs(): Promise<number | null>
  countdown(name: string, estimateMs: number | null): Promise<boolean>
  nextSheet(page: number, of: number): Promise<boolean>
  plot(): Promise<'done' | 'cancelled' | null>
  explain(why: string): void
}

export async function runAutoPlot(job: PrintedJob, m: AutoPlotMachine): Promise<void> {
  if (job.problems.length > 0) return m.explain(job.problems.join('; '))
  const of = job.docIds.length
  for (const [i, id] of job.docIds.entries()) {
    if (i > 0 && !(await m.nextSheet(i + 1, of))) return
    m.open(id)
    const why = (await m.ready()) ?? (await m.connect())
    if (why) return m.explain(why)
    if (i === 0 && !(await m.countdown(job.name, await m.estimateMs()))) return
    if ((await m.plot()) !== 'done') return
  }
}

/** Rough plotting time: distance over speed, plus the wait at each pen move. */
export function estimateGrblMs(tape: GrblTape, profile: GrblProfile): number {
  const { pen, feeds } = profile
  let ms = 0
  for (let i = 0; i < tape.length; i++) {
    if (tape.kind[i] === SEG.motion) {
      const mm = Math.hypot(tape.x[i] - (i ? tape.x[i - 1] : 0), tape.y[i] - (i ? tape.y[i - 1] : 0))
      ms += (mm / (tape.penDown[i] ? tape.feed[i] || feeds.draw : feeds.travel)) * 60_000
    } else if (pen.mode === 'servo') {
      if (tape.kind[i] === SEG.penDown) ms += pen.lowerMs
      else if (tape.kind[i] === SEG.penUp) ms += pen.raiseMs
    }
  }
  return ms
}
