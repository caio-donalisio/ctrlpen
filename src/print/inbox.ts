// Opens a print job from the local print helper (print-helper/). The helper converts each printed
// page to a `.kgz` and opens the app at `/?print=<job>`; this fetches the pages, picks the machine
// profile of the plotter that was printed to, lays each page in the pen's starting corner, and
// imports it as a new document. Plotting is still the user's click.
import type { MachineProfile } from '../core/types'
import { parseDocumentContainer } from '../output/container'
import { stageContainerImport } from '../output/documentContainer'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { useLibrary } from '../store/library'
import { findBuiltinProfile } from '../store/profiles'
import type { DocSnapshot } from '../store/persistence/schema'
import { useToast } from '../store/toast'

interface PageSize {
  widthMm: number
  heightMm: number
}

interface PrintJob {
  name: string
  plotter: { id: string; name: string; preset: string }
  pages: (PageSize & { file: string })[]
  warnings: string[]
}

/** Printed page sizes are rounded to points, so A4 can come out a hair over 297 x 210. */
const FIT_SLACK_MM = 0.5
/** Long enough to read: these say what is missing from the drawing. */
const WARNING_MS = 20_000

const JOB_ID = /^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/

/** The user's own profile with the plotter's name, else the preset it was added with. */
export function choosePrintProfile(
  custom: MachineProfile[],
  plotter: { name: string; preset: string },
): MachineProfile | null {
  const key = (s: string) => s.trim().toLowerCase()
  return custom.filter((p) => key(p.name) === key(plotter.name)).at(-1) ?? findBuiltinProfile(plotter.preset) ?? null
}

function fits(w: number, h: number, bed: MachineProfile['bed']): boolean {
  return w <= bed.width + FIT_SLACK_MM && h <= bed.height + FIT_SLACK_MM
}

/** Move the page's group to the bed corner where the pen starts, turned a quarter if it only fits
 *  that way. A page too large either way stays upright at full size. */
export function fitPageToBed(
  snapshot: DocSnapshot,
  page: PageSize,
  { bed, origin }: Pick<MachineProfile, 'bed' | 'origin'>,
): DocSnapshot {
  const { widthMm: w, heightMm: h } = page
  const turn = !fits(w, h, bed) && fits(h, w, bed)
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

/** Open the job named in the page's query string, if there is one. Never throws. */
export async function openPrintJob(search: string): Promise<void> {
  const id = new URLSearchParams(search).get('print')
  if (!id || !JOB_ID.test(id)) return
  const say = useToast.getState().push
  try {
    const job = (await (await get(`/print-jobs/${id}/job.json`)).json()) as PrintJob
    const chosen = choosePrintProfile(useLibrary.getState().customProfiles, job.plotter)
    const profile = structuredClone(chosen ?? useDoc.getState().profile)

    // Read everything before importing anything, so a bad page can't leave half a print behind.
    const pages = await Promise.all(
      job.pages.map(async (page) => {
        const parsed = await parseDocumentContainer(await (await get(`/print-jobs/${id}/${page.file}`)).blob())
        if (parsed.status !== 'ok') throw new Error(parsed.message)
        return { page, parsed: parsed.value }
      }),
    )
    // Last to first: the import that comes last is the one left open.
    for (const { page, parsed } of pages.reverse()) {
      const { name, snapshot } = await stageContainerImport(parsed)
      useDocuments.getState().loadImported(name, { ...fitPageToBed(snapshot, page, profile), profile })
    }

    const { bed } = profile
    if (job.pages.some((p) => !fits(p.widthMm, p.heightMm, bed) && !fits(p.heightMm, p.widthMm, bed)))
      say('error', 'This page is larger than the plotter bed. Parts outside it will not be drawn.', WARNING_MS)
    if (!chosen)
      say('error', `No machine profile found for ${job.plotter.name}. Check the Machine tab before plotting.`, WARNING_MS)
    for (const warning of job.warnings) say('error', warning, WARNING_MS)
    if (job.pages.length > 0) {
      const count = job.pages.length > 1 ? ` ${job.pages.length} pages, one document each.` : ''
      say('success', `Printed to ${job.plotter.name}.${count}`)
    }
  } catch (e) {
    console.warn('[print] could not open job', id, e)
    say('error', 'This print could not be opened. Try printing it again.', WARNING_MS)
  }
}
