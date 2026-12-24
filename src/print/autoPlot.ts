// Plotting a print: page after page, and starting without a click. This is only the decision: what
// must be true before the pen may move, and what happens between pages. The machine and the dialogs are passed in.
import type { GrblTape } from '../core/pipeline/grblTape'
import { SEG } from '../core/pipeline/planTypes'
import type { GrblProfile } from '../core/types'
import type { NextPage } from './paper'

/** A print that has been opened in the editor. */
export interface PrintedJob {
  name: string
  /** The document of its first page. */
  docId: string
  /** Reasons a person should look at it first. */
  problems: string[]
}

/** Steps that can fail resolve to the reason, or null when all is well. */
export interface AutoPlotMachine {
  open(docId: string): void
  /** The page of the same print after the one that is open. */
  nextPage(): NextPage | null
  ready(): Promise<string | null>
  connect(): Promise<string | null>
  estimateMs(): Promise<number | null>
  countdown(name: string, estimateMs: number | null): Promise<boolean>
  nextSheet(page: number, of: number): Promise<boolean>
  plot(): Promise<'done' | 'cancelled' | null>
  explain(why: string): void
}

/** Plot the open page, then offer the print's further pages, each on a new sheet. */
export async function plotPages(m: AutoPlotMachine): Promise<void> {
  while ((await m.plot()) === 'done') {
    const next = m.nextPage()
    if (!next || !(await m.nextSheet(next.page, next.of))) return
    m.open(next.docId)
    const why = (await m.ready()) ?? (await m.connect())
    if (why) return m.explain(why)
  }
}

/** Start a print by itself, after a countdown. */
export async function runAutoPlot(job: PrintedJob, m: AutoPlotMachine): Promise<void> {
  if (job.problems.length > 0) return m.explain(job.problems.join('; '))
  m.open(job.docId)
  const why = (await m.ready()) ?? (await m.connect())
  if (why) return m.explain(why)
  if (await m.countdown(job.name, await m.estimateMs())) await plotPages(m)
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
      if (tape.kind[i] === SEG.penDown) ms += tape.waitMs?.[i] || pen.lowerMs
      else if (tape.kind[i] === SEG.penUp) ms += tape.waitMs?.[i] || pen.raiseMs
    }
  }
  return ms
}
