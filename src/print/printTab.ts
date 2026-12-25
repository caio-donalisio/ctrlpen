// What a tab does with prints: open them one after another, take over the plotter's port from other
// tabs and, if the user turned that on, plot. Wires the decisions in autoPlot.ts to the real machine.
import { generationStatus } from '../api'
import { generateElsewhere } from '../core/generation'
import { runPipeline } from '../core/pipeline'
import type { GrblTape } from '../core/pipeline/grblTape'
import { useAutoPlot } from '../store/autoPlot'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import type { DocSnapshot } from '../store/persistence/schema'
import { readDoc } from '../store/persistence/storage'
import { usePlotSession } from '../store/plotSession'
import { useSerial } from '../store/serial'
import { toast, useToast } from '../store/toast'
import { estimateGrblMs, plotPages, runAutoPlot, type AutoPlotMachine, type PrintedJob } from './autoPlot'
import { layersOn, sheetsLeft } from './pages'
import { nextPageOf, pagesOf } from './paper'
import { openPrintJob } from './inbox'
import { answerPortRequests, askForPort } from './portHandoff'
import { printQueue, takePrints } from './tabHandoff'

const READY_TIMEOUT_MS = 120_000
const CONNECT_TRIES = 3
const EXPLAIN_MS = 20_000

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** A print is being opened, counted down or plotted, including the moments between its pages. */
let working = 0
async function whileWorking<T>(task: () => Promise<T>): Promise<T> {
  working++
  try {
    return await task()
  } finally {
    working--
  }
}
const isBusy = () => working > 0 || usePlotSession.getState().phase !== 'idle'

/** Say in the tab's title what the user can't see while looking at something else: a countdown, or
 *  a print that has arrived. */
function watchTitle(): { arrived(): void } {
  const plain = document.title
  let unseen = false
  const update = () => {
    const { pending } = useAutoPlot.getState()
    document.title = pending ? `(${pending.secondsLeft}) ${plain}` : unseen ? `\u25cf ${plain}` : plain
  }
  useAutoPlot.subscribe(update)
  document.addEventListener('visibilitychange', () => {
    unseen = false
    update()
  })
  return {
    arrived: () => {
      unseen = document.hidden
      update()
    },
  }
}

/** Start this tab's print handling: later prints come here, and the plotter's port goes to another
 *  tab that needs it when this one isn't using it. */
export function initPrintTab(search: string): void {
  const title = watchTitle()
  const queue = printQueue({
    isBusy,
    open: (id) =>
      whileWorking(async () => {
        const job = await openPrintJob(`?print=${id}`)
        title.arrived()
        if (job) await handlePrint(job, false)
      }),
    onWait: () => toast.info('A new print is waiting. It opens after this one.'),
  })
  if (typeof BroadcastChannel !== 'undefined') {
    takePrints(queue.add)
    answerPortRequests({
      isBusy,
      release: async () => {
        if (!useSerial.getState().connected) return
        await useSerial.getState().disconnect()
        toast.info('Another tab is using the plotter now.')
      },
    })
  }
  void whileWorking(async () => {
    const job = await openPrintJob(search)
    // Until here a reload would still need it; from now on it would import the same print again.
    if (new URLSearchParams(location.search).has('print')) history.replaceState(null, '', location.pathname)
    if (job) await handlePrint(job, true)
  }).then(queue.resume)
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

type Drawing = Pick<DocSnapshot, 'elements' | 'profile' | 'fiducial'>

async function timeOf({ elements, profile, fiducial }: Drawing): Promise<number | null> {
  const out = await runPipeline(elements, profile, fiducial)
  if (out.kind === 'grbl' && profile.kind === 'grbl') return estimateGrblMs(out.tape, profile)
  return out.kind === 'axidraw' ? out.plan.totalDurationMs : null
}

/** How long the open page takes to plot, or null if that can't be told. */
export const estimateMs = (): Promise<number | null> => timeOf(useDoc.getState())

/** Times of pages that aren't open, with the content they were worked out for. */
const times = new Map<string, { content: string; ms: number }>()

/** How long the sheets after the open one take, or null if that can't be told. Gives up, also with
 *  null, once `wanted` says no. */
export async function estimateOtherSheetsMs(wanted: () => boolean): Promise<number | null> {
  const { activeId, index } = useDocuments.getState()
  const pages = pagesOf(activeId).filter((id) => index.some((d) => d.id === id))
  let total = 0
  for (const id of sheetsLeft(useDoc.getState().elements, pages, activeId)) {
    const page = readDoc(id)
    if (!page) return null
    const content = JSON.stringify([page.elements, page.profile, page.fiducial])
    let known = times.get(id)
    if (known?.content !== content) {
      if (!(await generateElsewhere(page.elements))) return null
      await sleep(0) // let the window respond between pages
      // Planning is heavy: not beside a running plot.
      if (!wanted() || usePlotSession.getState().phase !== 'idle') return null
      const ms = await timeOf(page)
      if (ms === null) return null
      times.set(id, (known = { content, ms }))
    }
    total += known.ms
  }
  return wanted() ? total : null
}

/** The other pages' moves, with the content they were planned from. */
const plans = new Map<string, { content: string; tape: GrblTape }>()

/** All the moves of the open page and of the rest of its print, or null if they can't be told or
 *  `wanted` says no meanwhile. GRBL only. */
export async function printTapes(wanted: () => boolean): Promise<GrblTape[] | null> {
  const failed = await ready()
  if (failed || !wanted()) return null
  const { elements, profile, fiducial } = useDoc.getState()
  const open = await runPipeline(elements, profile, fiducial)
  if (open.kind !== 'grbl') return null
  const tapes = [open.tape]
  const { activeId, index } = useDocuments.getState()
  const pages = pagesOf(activeId).filter((id) => index.some((d) => d.id === id))
  for (const id of sheetsLeft(elements, pages, activeId)) {
    const page = readDoc(id)
    if (!page) return null
    const content = JSON.stringify([page.elements, page.profile, page.fiducial])
    let known = plans.get(id)
    if (known?.content !== content) {
      if (!(await generateElsewhere(page.elements))) return null
      await sleep(0) // let the window respond between pages
      if (!wanted() || usePlotSession.getState().phase !== 'idle') return null
      const out = await runPipeline(page.elements, page.profile, page.fiducial)
      if (out.kind !== 'grbl') return null
      plans.set(id, (known = { content, tape: out.tape }))
    }
    tapes.push(known.tape)
  }
  return wanted() ? tapes : null
}

const explain = (why: string) =>
  useToast.getState().push('info', `Not started automatically: ${why}. Press Print when it is ready.`, EXPLAIN_MS)

const machine: AutoPlotMachine = {
  open: (id) => {
    if (useDocuments.getState().activeId !== id) useDocuments.getState().openDocument(id)
  },
  nextPage: () => {
    const { activeId, index } = useDocuments.getState()
    const drawn = layersOn(useDoc.getState().elements.filter((e) => !e.hidden))
    // Not one the user has deleted, or has just had drawn on this sheet.
    let next = nextPageOf(activeId)
    while (next && (drawn.has(next.docId) || !index.some((d) => d.id === next!.docId))) next = nextPageOf(next.docId)
    return next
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
export const plotFromHere = (): Promise<void> => whileWorking(() => plotPages(machine))

/** The Resume button: the rest of a page that was cut short, then the rest of its print. */
export function resumeFromHere(): Promise<void> {
  let resume = true
  const plot = () => {
    const result = usePlotSession.getState().start({ resume })
    resume = false
    return result
  }
  return whileWorking(() => plotPages({ ...machine, plot }))
}

async function handlePrint(job: PrintedJob, newTab: boolean): Promise<void> {
  const auto = useAutoPlot.getState()
  // In a tab that was already connected, the user chose the port.
  const connected = useSerial.getState().connected
  const choosing = newTab || !connected
  try {
    const port = connected ? 'free' : await askForPort()
    if (!auto.enabled) {
      if (port === 'free') await connect()
      return
    }
    if (port === 'busy') return explain('another tab is using the plotter')
    await runAutoPlot(job, { ...machine, connect: () => connect(choosing) })
  } catch (e) {
    console.warn('[print] automatic plotting failed', e)
    if (auto.enabled) explain('something went wrong')
  }
}
