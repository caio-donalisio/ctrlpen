// What a tab does with a print once it is open: take over the plotter's port from older tabs and,
// if the user turned that on, plot it. Wires the decisions in autoPlot.ts to the real machine.
import { generationStatus } from '../api'
import { runPipeline } from '../core/pipeline'
import { useAutoPlot } from '../store/autoPlot'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { usePlotSession } from '../store/plotSession'
import { useSerial } from '../store/serial'
import { toast, useToast } from '../store/toast'
import { estimateGrblMs, plotPages, runAutoPlot, type AutoPlotMachine, type PrintedJob } from './autoPlot'
import { nextPageOf } from './paper'
import { answerPortRequests, askForPort } from './portHandoff'

const READY_TIMEOUT_MS = 120_000
const CONNECT_TRIES = 3
const EXPLAIN_MS = 20_000

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Let newer print tabs have the plotter when this one isn't using it. */
export function sharePort(): void {
  if (typeof BroadcastChannel === 'undefined') return
  answerPortRequests({
    isBusy: () => {
      const { pending, sheet } = useAutoPlot.getState()
      return usePlotSession.getState().phase !== 'idle' || pending !== null || sheet !== null
    },
    release: async () => {
      if (!useSerial.getState().connected) return
      await useSerial.getState().disconnect()
      toast.info('A newer print is using the plotter now.')
    },
  })
}

async function ready(): Promise<string | null> {
  const end = Date.now() + READY_TIMEOUT_MS
  for (;;) {
    const { busy, errors } = generationStatus()
    if (errors.length > 0) return 'part of the page could not be prepared'
    if (!busy) return null
    if (Date.now() > end) return 'the page is taking too long to prepare'
    await sleep(100)
  }
}

/** `choosing`: nobody has picked the port yet. With several known ports the app would take the
 *  first, which may be another machine. */
async function connect(choosing = false): Promise<string | null> {
  const { profile } = useDoc.getState()
  if (profile.kind === 'prusa') return 'this plotter is not connected by USB'
  if (!useSerial.getState().supported) return 'this browser cannot use USB plotters'
  if (choosing && profile.kind === 'grbl' && (await navigator.serial.getPorts()).length > 1)
    return 'more than one USB port is allowed for this app, so it cannot tell which is the plotter'
  for (let tries = 0; ; ) {
    const serial = useSerial.getState()
    if (serial.connected) return null
    if (serial.connecting) {
      await sleep(100)
      continue
    }
    if (tries++ === CONNECT_TRIES) return 'the plotter is not connected'
    await serial.probe(profile.kind, profile.kind === 'grbl' ? profile.baudRate : undefined)
    if (!useSerial.getState().connected) await sleep(500)
  }
}

async function estimateMs(): Promise<number | null> {
  const { elements, profile, fiducial } = useDoc.getState()
  const out = await runPipeline(elements, profile, fiducial)
  if (out.kind === 'grbl' && profile.kind === 'grbl') return estimateGrblMs(out.tape, profile)
  return out.kind === 'axidraw' ? out.plan.totalDurationMs : null
}

const explain = (why: string) =>
  useToast.getState().push('info', `Not started automatically: ${why}. Press Plot when it is ready.`, EXPLAIN_MS)

const machine: AutoPlotMachine = {
  open: (id) => {
    if (useDocuments.getState().activeId !== id) useDocuments.getState().openDocument(id)
  },
  nextPage: () => {
    const next = nextPageOf(useDocuments.getState().activeId)
    // The user may have deleted that page.
    return next && useDocuments.getState().index.some((d) => d.id === next.docId) ? next : null
  },
  ready,
  connect,
  estimateMs,
  countdown: (name, ms) => useAutoPlot.getState().countDown(name, ms),
  nextSheet: (page, of) => useAutoPlot.getState().askForSheet(page, of),
  plot: () => usePlotSession.getState().start(),
  explain,
}

/** The Plot button: this page, then the rest of its print. */
export const plotFromHere = (): Promise<void> => plotPages(machine)

export async function handlePrint(job: PrintedJob): Promise<void> {
  const auto = useAutoPlot.getState()
  try {
    const port = await askForPort()
    if (!auto.enabled) {
      if (port === 'free') await connect()
      return
    }
    if (port === 'busy') return explain('another tab is using the plotter')
    await runAutoPlot(job, { ...machine, connect: () => connect(true) })
  } catch (e) {
    console.warn('[print] automatic plotting failed', e)
    if (auto.enabled) explain('something went wrong')
  }
}
