// Opens a print job from the local print helper (print-helper/). The helper converts each printed
// page to a `.kgz` and opens the app at `/?print=<job>`; this fetches the pages, picks the machine
// profile of the plotter that was printed to, lays each page in the pen's starting corner, and
// imports it as a new document. Plotting is still the user's click.
import type { MachineProfile } from '../core/types'
import { parseDocumentContainer } from '../output/container'
import { stageContainerImport } from '../output/documentContainer'
import { useArriving, type Arriving } from '../store/arriving'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { useLibrary, withOwnPens } from '../store/library'
import { findBuiltinProfile } from '../store/profiles'
import { rememberPlotter } from './saveCalibration'
import type { DocSnapshot } from '../store/persistence/schema'
import { usePlotSession } from '../store/plotSession'
import { useSaveStatus } from '../store/saveStatus'
import { useToast } from '../store/toast'
import { fillsFor } from '../store/fills'
import { pageWithPens } from '../store/pens'
import type { PrintedJob } from './autoPlot'
import { restyleFills } from './fills'
import { FIT_SLACK_MM, isTooLarge, needsTurn, rememberPaper, type NextPage, type PageSize } from './paper'

interface PrintJob {
  name: string
  plotter: { id: string; name: string; preset: string }
  pages: (PageSize & { file: string })[]
  warnings: string[]
}

/** Long enough to read: these say what is missing from the drawing. */
const WARNING_MS = 20_000
const POLL_MS = 400

const JOB_ID = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/

/** The job named in the page's query string, or null. */
export function printJobId(search: string): string | null {
  const id = new URLSearchParams(search).get('print')
  return id && JOB_ID.test(id) ? id : null
}

/** The user's own profile with the plotter's name, else the preset it was added with. */
export function choosePrintProfile(
  custom: MachineProfile[],
  plotter: { name: string; preset: string },
): MachineProfile | null {
  const key = (s: string) => s.trim().toLowerCase()
  return custom.filter((p) => key(p.name) === key(plotter.name)).at(-1) ?? findBuiltinProfile(plotter.preset) ?? null
}

/** Move the page's group to the bed corner where the pen starts, turned a quarter if it only fits
 *  that way. A page too large either way stays upright at full size. */
export function fitPageToBed(
  snapshot: DocSnapshot,
  page: PageSize,
  { bed, origin }: Pick<MachineProfile, 'bed' | 'origin'>,
): DocSnapshot {
  const { widthMm: w, heightMm: h } = page
  const turn = needsTurn(page, bed)
  const spare = Math.max(0, bed.height - (turn ? w : h))
  const y = origin === 'bottom-left' && spare > FIT_SLACK_MM ? spare : 0
  const transform = { x: turn ? h : 0, y, rotation: turn ? 90 : 0, scaleX: 1, scaleY: 1 }
  return {
    ...snapshot,
    elements: snapshot.elements.map((el) => (el.type === 'group' && !el.parent ? { ...el, transform } : el)),
  }
}

async function get(url: string): Promise<Response> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res
}

/** The job, once the helper has converted it. The window that says so shows meanwhile. */
async function whenConverted(id: string): Promise<PrintJob> {
  try {
    for (;;) {
      const res = await get(`/print-jobs/${id}/job.json`)
      if (res.status !== 202) return (await res.json()) as PrintJob
      useArriving.setState({ print: (await res.json()) as Arriving })
      await new Promise((r) => setTimeout(r, POLL_MS))
    }
  } finally {
    if (useArriving.getState().print) useArriving.setState({ print: null })
  }
}

/** Open the job named in the page's query string, if there is one. Never throws. Resolves to what
 *  was opened, or null. */
export async function openPrintJob(search: string): Promise<PrintedJob | null> {
  const id = printJobId(search)
  if (!id) return null
  const say = useToast.getState().push
  try {
    const job = await whenConverted(id)
    // Something may have been started meanwhile, and opening a page would pull it away.
    while (usePlotSession.getState().phase !== 'idle') await new Promise((r) => setTimeout(r, POLL_MS))
    rememberPlotter(job.plotter.name)
    const chosen = choosePrintProfile(useLibrary.getState().customProfiles, job.plotter)
    const profile = structuredClone(chosen ?? withOwnPens(useDoc.getState().profile))

    // Read everything before importing anything, so a bad page can't leave half a print behind.
    const pages = await Promise.all(
      job.pages.map(async (page) => {
        const parsed = await parseDocumentContainer(await (await get(`/print-jobs/${id}/${page.file}`)).blob())
        if (parsed.status !== 'ok') throw new Error(parsed.message)
        return { page, parsed: parsed.value }
      }),
    )
    // Last to first: the import that comes last is the one left open.
    let next: NextPage | undefined
    let unsaved = false
    const of = pages.length
    for (const [i, { page, parsed }] of [...pages.entries()].reverse()) {
      const { name, snapshot } = await stageContainerImport(parsed)
      const split = pageWithPens(restyleFills(snapshot.elements, fillsFor(profile)), profile)
      snapshot.elements = split.elements
      useDocuments.getState().loadImported(name, { ...fitPageToBed(snapshot, page, profile), profile: split.profile })
      const docId = useDocuments.getState().activeId
      if (useSaveStatus.getState().failed) unsaved = true
      rememberPaper(docId, page, next)
      next = { docId, page: i + 1, of }
    }

    const problems = [...job.warnings]
    if (unsaved) problems.push('there was no room to save every page')
    if (job.pages.some((p) => isTooLarge(p, profile.bed))) {
      problems.push('the page is larger than the plotter bed')
      say('error', 'This page is larger than the plotter bed. Parts outside it will not be drawn.', WARNING_MS)
    }
    if (!chosen) {
      problems.push('no machine profile matches this plotter')
      say('error', `No machine profile found for ${job.plotter.name}. Check the plotter in the side panel before plotting.`, WARNING_MS)
    }
    for (const warning of job.warnings) say('error', warning, WARNING_MS)
    if (job.pages.length > 0) {
      const count = job.pages.length > 1 ? ` ${job.pages.length} pages.` : ''
      say('success', `Printed to ${job.plotter.name}.${count}`)
    }
    return next ? { name: job.name, docId: next.docId, problems } : null
  } catch (e) {
    console.warn('[print] could not open job', id, e)
    say('error', 'This print could not be opened. Try printing it again.', WARNING_MS)
    return null
  }
}
