// The live plot session (AxiDraw or GRBL): one streaming run at a time, from plan through the
// serial streaming loop to done/cancelled/error. Owns the session lifecycle and progress; the
// canvas shows live position through the preview overlay in `driven` mode (the session writes
// the playhead), and PlotHUD renders progress + pause/stop from here.
//
// Progress is kind-neutral: `done`/`total` are ms on an AxiDraw (dead-reckoned segment durations
// — the EBB reports nothing back) and mm of toolpath on GRBL (projected from the machine's own
// `?` position reports). The HUD only needs the fraction plus the precomputed `etaMs`.
import { create } from 'zustand'
import { runPipeline } from '../core/pipeline'
import type { GrblTape } from '../core/pipeline/grblTape'
import { buildToolpath, type Toolpath } from '../core/preview/toolpath'
import type { GrblProfile } from '../core/types'
import { penParkInPage, toMachine } from '../core/pipeline/toMachine'
import { SEG, STEPS_PER_MM } from '../core/pipeline/planTypes'
import { validateProfile } from '../core/profileValidation'
import { PlotRun } from '../output/ebb/session'
import type { Grbl } from '../output/grbl/protocol'
import { GrblRun } from '../output/grbl/session'
import type { PlotDriver, PromptKind } from '../output/session'
import { currentEbb, currentGrbl } from './serial'
import { useDoc } from './document'
import { usePreview } from './preview'
import { useDocuments } from './documents'
import { estimateGrblMs } from '../print/autoPlot'
import { calibrationTape, testDrawing, type CalibrationTest } from '../print/calibration'
import { pointTape, POINT_SPEED, type Place } from '../print/magnets'
import { outlineNotice, outlineProfile, outlineTape, OUTLINE_SPEED } from '../print/outline'
import { isPenAway, PUT_PEN_BACK, setPenAway } from '../print/penAway'
import { confirmDialog } from './dialogs'
import { paperOf, placePaper } from '../print/paper'
import { clearProgress, progressOf, resumeTape, saveProgress, tapeSignature } from '../print/resume'
import { useTools } from './tools'
import { useViewTurn } from './viewTurn'
import { toast } from './toast'

export type PlotPhase =
  | 'idle'
  | 'planning'
  | 'plotting'
  | 'pausing' // pause requested, waiting for the next safe boundary
  | 'paused'
  | 'waiting' // operator prompt open (fiducial / pen swap)

export interface PlotPrompt {
  kind: PromptKind
  pen: number
}

interface PlotSessionStore {
  phase: PlotPhase
  /** Kind-neutral progress pair — only the fraction is meaningful to the UI. */
  total: number
  done: number
  /** Estimated remaining time, or null while there's no estimate yet. */
  etaMs: number | null
  currentPen: number
  prompt: PlotPrompt | null
  /** Resolves to how the plot ended, or null if it never ran or failed (the user is told why).
   *  `resume` goes on where this document's last plot was cut short (GRBL only). */
  start: (opts?: { resume?: boolean }) => Promise<'done' | 'cancelled' | null>
  /** Follow the paper's edge with the pen up, from where the pen is now (GRBL only). */
  traceOutline: () => Promise<void>
  /** Draw a calibration test beside the page's own drawing, which it leaves alone. */
  calibrate: (test: CalibrationTest) => Promise<'done' | 'cancelled' | null>
  /** Hold the raised pen above a place (machine mm) until `confirmPrompt`, then bring it back (GRBL only). */
  pointAt: (place: Place) => Promise<'done' | 'cancelled' | null>
  pause: () => void
  resume: () => void
  cancel: () => void
  /** Answer the open operator prompt: continue (true) or stop the plot (false). */
  confirmPrompt: (go: boolean) => void
}

let run: PlotDriver | null = null
let promptResolve: ((go: boolean) => void) | null = null

const SAVE_PROGRESS_MS = 250

/** Moves before the first line don't have its pen yet. */
function penOfFirstLine({ kind, pen }: { kind: Uint8Array; pen: Uint16Array }): number {
  return pen[Math.max(0, kind.indexOf(SEG.penDown))] ?? 0
}

const blockUnload = (e: BeforeUnloadEvent) => e.preventDefault()

/** Smooth AxiDraw playhead: acks arrive one segment at a time (and, pipelined, in bursts), so
 *  writing `dist` per ack makes the turtle jump. Instead a rAF loop advances a wall clock through
 *  the tape, clamped to the acked frontier (`done` ms), and lerps `dist` within the segment. */
function startEbbPlayhead(plan: { durationMs: Float32Array; dist: Float32Array; length: number }): () => void {
  let raf = 0
  let playMs = 0
  let idx = 0
  let cumStart = 0 // cumulative ms at the start of segment `idx`
  let last = performance.now()
  const tick = (now: number) => {
    const { phase, done } = usePlotSession.getState()
    if (phase === 'plotting') playMs = Math.min(playMs + (now - last), done)
    last = now
    while (idx < plan.length && playMs > cumStart + plan.durationMs[idx]) {
      cumStart += plan.durationMs[idx]
      idx++
    }
    if (idx < plan.length) {
      const prev = idx > 0 ? plan.dist[idx - 1] : 0
      const dur = plan.durationMs[idx]
      const t = dur > 0 ? Math.min(1, (playMs - cumStart) / dur) : 1
      usePreview.getState().setDist(prev + (plan.dist[idx] - prev) * t)
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

/** Smooth GRBL playhead: the machine reports its own position ~5×/s; the turtle exponentially
 *  chases the latest report, so it moves continuously and never overshoots the pen. */
function startGrblPlayhead(): { onDist: (mm: number) => void; stop: () => void } {
  const TAU_MS = 150
  let target = 0
  let current = 0
  let raf = 0
  let last = performance.now()
  const tick = (now: number) => {
    const dt = now - last
    last = now
    current += (target - current) * Math.min(1, dt / TAU_MS)
    usePreview.getState().setDist(current)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return { onDist: (mm) => (target = Math.max(target, mm)), stop: () => cancelAnimationFrame(raf) }
}

/** Run a job, remembering for the next one if it left the pen on the page. */
async function runFromStart(job: PlotDriver): Promise<'done' | 'cancelled'> {
  if (!(job instanceof GrblRun)) return job.run()
  setPenAway(true)
  try {
    return await job.run()
  } finally {
    if (job.atStart) setPenAway(false)
  }
}

interface AsideJob {
  name: string
  tape: GrblTape
  grbl: Grbl
  profile: GrblProfile
  toolpath: Toolpath
  totalMs: number
  opts: ConstructorParameters<typeof GrblRun>[4]
  /** Wait where the tape asks to, for `confirmPrompt`. */
  waits?: boolean
  /** What to say at the end, if nothing else shows that it is over. */
  done?: string
}

/** Run a job that is not the page itself, such as the paper outline. There is nothing to resume. */
async function runAside({ name, tape, grbl, profile, toolpath, totalMs, opts, waits, done }: AsideJob): Promise<'done' | 'cancelled' | null> {
  const set = usePlotSession.setState
  useTools.getState().setTool('select')
  usePreview.getState().enterDriven(toolpath)
  window.addEventListener('beforeunload', blockUnload)
  set({ phase: 'plotting', done: 0, total: tape.totalDist, etaMs: null, prompt: null, currentPen: tape.pen[0] ?? 0 })
  const playhead = startGrblPlayhead()
  try {
    const job = new GrblRun(
      tape,
      grbl,
      profile,
      {
        onPaused: () => set({ phase: 'paused' }),
        onResumed: () => set({ phase: 'plotting' }),
        prompt: async () =>
          !waits ||
          new Promise<boolean>((resolve) => {
            promptResolve = resolve
            set({ phase: 'waiting' })
          }),
        onProgress: () => {},
        onDist: (mm) => {
          playhead.onDist(mm)
          set({ done: mm, etaMs: (1 - mm / tape.totalDist) * totalMs })
        },
      },
      opts,
    )
    run = job
    const result = await runFromStart(job)
    if (result === 'done') {
      if (done) toast.success(done)
    } else if (!job.atStart) toast.error(`${name} stopped, but the pen could not go back to its corner. Put it back before you print.`)
    else toast.info(`${name} stopped — the pen returned to the start.`)
    return result
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    toast.error(`${name} failed: ${why}. ${currentGrbl()?.cornerSet ? 'Leave the pen where it is: it goes back to the corner you set next time.' : "Put the pen back on the paper's starting corner before trying again."}`)
    return null
  } finally {
    playhead.stop()
    window.removeEventListener('beforeunload', blockUnload)
    run = null
    promptResolve = null
    usePreview.getState().exit()
    set({ phase: 'idle' })
  }
}

export const usePlotSession = create<PlotSessionStore>((set, get) => ({
  phase: 'idle',
  total: 0,
  done: 0,
  etaMs: null,
  currentPen: 0,
  prompt: null,

  start: async ({ resume = false } = {}) => {
    if (get().phase !== 'idle') return null
    const { elements, profile, fiducial } = useDoc.getState()
    const ebb = currentEbb()
    const grbl = currentGrbl()
    const connected = profile.kind === 'axidraw' ? ebb : profile.kind === 'grbl' ? grbl : null
    if (!connected || elements.length === 0) return null
    if (validateProfile(profile).length) {
      toast.error('Fix the machine profile before plotting.')
      return null
    }
    const fromCorner = profile.kind === 'grbl' && !profile.homing && !!grbl?.cornerSet
    if (profile.kind === 'grbl' && !resume && !profile.homing && !fromCorner && isPenAway()) {
      const ok = await confirmDialog({ title: 'Is the pen back at its corner?', message: PUT_PEN_BACK, confirmLabel: 'Print' })
      if (!ok) return 'cancelled'
      // It may have been switched off and on, as asked: start again with the new connection.
      setPenAway(false)
      if (!currentGrbl()) {
        toast.info('Connect the plotter, then press Print again.')
        return null
      }
      return get().start()
    }
    set({ phase: 'planning', done: 0, total: 0, etaMs: null, prompt: null })
    let stopPlayhead: (() => void) | null = null
    let onDone = () => {}
    let onStart = () => {}
    let firstPen = 0
    try {
      const out = await runPipeline(elements, profile, fiducial)
      const empty =
        out.kind === 'gcode' || (out.kind === 'axidraw' ? out.plan.length === 0 : out.tape.length === 0)
      if (empty) {
        set({ phase: 'idle' })
        if (out.kind !== 'gcode') toast.info('Nothing to plot — the page is empty.')
        return null
      }

      // Live overlay: read-only canvas + turtle; the playhead follows the machine.
      const park = penParkInPage(profile)
      useTools.getState().setTool('select')
      usePreview.getState().enterDriven(buildToolpath(out.optimized, park, fiducial))
      window.addEventListener('beforeunload', blockUnload)

      const sessionHooks = {
        onPaused: () => set({ phase: 'paused' }),
        onResumed: () => set({ phase: 'plotting' }),
        prompt: (kind: PromptKind, pen: number) =>
          new Promise<boolean>((resolve) => {
            promptResolve = resolve
            set({ phase: 'waiting', prompt: { kind, pen }, currentPen: pen })
          }),
      }

      if (out.kind === 'axidraw' && profile.kind === 'axidraw' && ebb) {
        const { plan } = out
        set({ total: plan.totalDurationMs, currentPen: plan.pen[0] ?? 0, phase: 'plotting' })
        firstPen = penOfFirstLine(plan)
        stopPlayhead = startEbbPlayhead(plan)
        let acked = 0
        run = new PlotRun(plan, ebb, profile.servo, { travelSpeed: profile.motion.travelSpeed, stepsPerMm: STEPS_PER_MM }, {
          ...sessionHooks,
          onProgress: (i) => {
            acked += plan.durationMs[i]
            set({ done: acked, etaMs: plan.totalDurationMs - acked, currentPen: plan.pen[i] })
          },
        })
      } else if (out.kind === 'grbl' && profile.kind === 'grbl' && grbl) {
        const docId = useDocuments.getState().activeId
        const signature = tapeSignature(out.tape)
        const saved = resume ? progressOf(docId) : null
        if (resume && saved?.signature !== signature) {
          toast.error('This drawing has changed since it was stopped, so it can only be plotted from the start.')
          return null
        }
        const tape = saved ? resumeTape(out.tape, saved.dist) : out.tape
        let savedAt = 0
        const keepProgress = (mm: number) => {
          const now = performance.now()
          if (now - savedAt < SAVE_PROGRESS_MS) return
          savedAt = now
          saveProgress(docId, { dist: mm, total: tape.totalDist, signature })
        }
        if (!saved) onStart = () => clearProgress(docId)
        firstPen = penOfFirstLine(tape)
        onDone = () => clearProgress(docId)
        set({ total: tape.totalDist, done: tape.dist[0], currentPen: tape.pen[0] ?? 0, phase: 'plotting' })
        const playhead = startGrblPlayhead()
        stopPlayhead = playhead.stop
        // ETA from the observed plot rate (EMA over position reports) — pause gaps are skipped,
        // so holding for a pen swap doesn't poison the estimate.
        let lastT = 0
        let lastD = 0
        let rate = 0 // mm per ms
        run = new GrblRun(tape, grbl, profile, {
          ...sessionHooks,
          onProgress: (i) => set({ currentPen: tape.pen[i] }),
          onDist: (mm) => {
            const now = performance.now()
            const dt = now - lastT
            if (lastT && dt > 0 && dt < 1000 && mm > lastD) {
              const r = (mm - lastD) / dt
              rate = rate ? rate * 0.8 + r * 0.2 : r
            }
            lastT = now
            lastD = mm
            playhead.onDist(mm)
            keepProgress(mm)
            set({ done: mm, etaMs: rate > 0 ? (tape.totalDist - mm) / rate : null })
          },
        }, { fromCorner })
      } else {
        set({ phase: 'idle' })
        return null
      }

      // The machine only asks at a change of pen, so say which one to begin with.
      if (profile.pens.length > 1 && !(await sessionHooks.prompt('firstPen', firstPen))) return 'cancelled'
      onStart()
      const result = await runFromStart(run)
      if (result === 'done') {
        onDone()
        toast.success('Print finished.')
      }
      else if (run instanceof GrblRun && !run.atStart)
        toast.error('Print stopped, but the pen could not go back to its corner. Put it back before you print or resume.')
      else toast.info('Print stopped — the pen returned home.')
      return result
    } catch (e) {
      const recovery =
        profile.kind === 'axidraw'
          ? 'Re-park the carriage at the home corner before plotting again.'
          : currentGrbl()?.cornerSet
            ? 'Leave the pen where it is: the next print first goes back to the corner you set.'
            : 'Put the pen back on the starting corner before printing again.'
      toast.error(`Print failed: ${e instanceof Error ? e.message : String(e)}. ${recovery}`)
      return null
    } finally {
      stopPlayhead?.()
      window.removeEventListener('beforeunload', blockUnload)
      run = null
      promptResolve = null
      usePreview.getState().exit()
      set({ phase: 'idle', prompt: null })
    }
  },

  traceOutline: async () => {
    if (get().phase !== 'idle') return
    const { profile } = useDoc.getState()
    const grbl = currentGrbl()
    if (profile.kind !== 'grbl' || !grbl) return
    if (validateProfile(profile).length) {
      toast.error('Fix the machine profile before tracing.')
      return
    }
    const paper = placePaper(paperOf(useDocuments.getState().activeId), profile.bed)
    if (paper.cut) toast.info('The paper is larger than the plotter bed. Only the part the pen can reach is traced.')
    const fromCorner = grbl.cornerSet && !profile.homing
    const ok = await confirmDialog({
      title: 'Trace paper outline',
      message: outlineNotice(paper, profile, isPenAway(), fromCorner, useViewTurn.getState().turn),
      confirmLabel: 'Trace',
    })
    // The plotter may have been unplugged, or the page changed, while the question was open.
    if (!ok || get().phase !== 'idle' || currentGrbl() !== grbl || useDoc.getState().profile !== profile) return
    const safe = outlineProfile(profile)
    const tape = outlineTape(paper, safe)
    // The overlay shows travels, not ink: one point per corner, ending back at the start.
    const { x, y } = penParkInPage(profile)
    const farY = profile.origin === 'bottom-left' ? y - paper.height : y + paper.height
    const corners = [[x + paper.width, y], [x + paper.width, farY], [x, farY], [x, y]]
    await runAside({
      name: 'Outline',
      tape,
      grbl,
      profile: safe,
      toolpath: buildToolpath(corners.map(([cx, cy]) => ({ points: [{ x: cx, y: cy }], pen: 0, reversible: false })), { x, y }),
      totalMs: (tape.totalDist / OUTLINE_SPEED) * 60_000,
      opts: { slowTravel: OUTLINE_SPEED, holdToPause: true, fromCorner },
      done: 'Outline finished. If it followed the paper, press Print without moving the pen.',
    })
  },

  calibrate: async (test) => {
    if (get().phase !== 'idle') return null
    const { profile } = useDoc.getState()
    const grbl = currentGrbl()
    if (profile.kind !== 'grbl' || !grbl || validateProfile(profile).length) return null
    const drawing = testDrawing(test, profile)
    const tape = calibrationTape(test, profile)
    return runAside({
      name: 'Test',
      tape,
      grbl,
      profile,
      toolpath: buildToolpath(drawing, penParkInPage(profile)),
      totalMs: estimateGrblMs(tape, profile),
      opts: { fromCorner: grbl.cornerSet && !profile.homing },
    })
  },

  pointAt: async (place) => {
    if (get().phase !== 'idle') return null
    const { profile } = useDoc.getState()
    const grbl = currentGrbl()
    if (profile.kind !== 'grbl' || !grbl || validateProfile(profile).length) return null
    const safe = outlineProfile(profile)
    const tape = pointTape(place)
    const speed = Math.min(POINT_SPEED, profile.feeds.travel)
    const park = penParkInPage(profile)
    const there = toMachine(place, profile) // the flip is its own inverse
    return runAside({
      name: 'Showing the place',
      tape,
      grbl,
      profile: safe,
      toolpath: buildToolpath([there, park].map(({ x, y }) => ({ points: [{ x, y }], pen: 0, reversible: false })), park),
      totalMs: (tape.totalDist / speed) * 60_000,
      opts: { slowTravel: speed, holdToPause: true, fromCorner: grbl.cornerSet && !profile.homing },
      waits: true,
    })
  },

  pause: () => {
    if (get().phase !== 'plotting') return
    run?.requestPause()
    set({ phase: 'pausing' })
  },

  resume: () => {
    if (get().phase !== 'paused') return
    run?.requestResume()
  },

  cancel: () => {
    // Works from any live state: streaming, paused, or mid-prompt (the prompt resolves as stop).
    if (promptResolve) {
      const r = promptResolve
      promptResolve = null
      set({ prompt: null })
      r(false)
      return
    }
    run?.requestCancel()
  },

  confirmPrompt: (go) => {
    const r = promptResolve
    if (!r) return
    promptResolve = null
    set({ prompt: null, phase: go ? 'plotting' : get().phase })
    r(go)
  },
}))
