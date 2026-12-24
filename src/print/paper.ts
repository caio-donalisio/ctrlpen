// The sheet a page is drawn on: whether it fits the bed, which way round, its size, and which page
// of the same print comes next.
import type { MachineProfile } from '../core/types'

export interface PageSize {
  widthMm: number
  heightMm: number
}

type Bed = MachineProfile['bed']

/** Printed page sizes are rounded to points, so A4 can come out a hair over 297 x 210. */
export const FIT_SLACK_MM = 0.5
const A4: PageSize = { widthMm: 210, heightMm: 297 }

const fits = (w: number, h: number, bed: Bed) => w <= bed.width + FIT_SLACK_MM && h <= bed.height + FIT_SLACK_MM

/** Does the page need a quarter turn to fit? One too large either way stays upright. */
export const needsTurn = ({ widthMm: w, heightMm: h }: PageSize, bed: Bed) => !fits(w, h, bed) && fits(h, w, bed)

export const isTooLarge = ({ widthMm: w, heightMm: h }: PageSize, bed: Bed) => !fits(w, h, bed) && !fits(h, w, bed)

/** The sheet as it lies on the bed, cut to the part the pen can reach. */
export function placePaper(page: PageSize, bed: Bed): { width: number; height: number; cut: boolean } {
  const [w, h] = needsTurn(page, bed) ? [page.heightMm, page.widthMm] : [page.widthMm, page.heightMm]
  return { width: Math.min(w, bed.width), height: Math.min(h, bed.height), cut: isTooLarge(page, bed) }
}

export interface NextPage {
  docId: string
  /** Its page number, and how many pages the print has. */
  page: number
  of: number
}

type Remembered = PageSize & { next?: NextPage }

// Print details by document id, kept beside the documents because their format has no place for them.
const KEY = 'pp-paper'
const MAX_REMEMBERED = 200

function remembered(): Record<string, Remembered> {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return all && typeof all === 'object' ? (all as Record<string, Remembered>) : {}
  } catch {
    return {}
  }
}

export function rememberPaper(docId: string, { widthMm, heightMm }: PageSize, next?: NextPage): void {
  const entries = Object.entries(remembered()).filter(([id]) => id !== docId)
  entries.push([docId, { widthMm, heightMm, next }])
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries.slice(-MAX_REMEMBERED))))
  } catch {
    // Storage full or blocked: tracing falls back to A4.
  }
}

/** The size a document was printed at, else A4. */
export function paperOf(docId: string): PageSize {
  const page = remembered()[docId]
  return page && page.widthMm > 0 && page.heightMm > 0 ? { widthMm: page.widthMm, heightMm: page.heightMm } : A4
}

/** The documents of all pages of the print a document belongs to, in order; just itself if it was
 *  not printed. Deleted ones are still in there. */
export function pagesOf(docId: string): string[] {
  const all = remembered()
  const before = new Map(Object.entries(all).flatMap(([id, { next }]) => (next ? [[next.docId, id] as const] : [])))
  const pages = [docId]
  for (let id = before.get(docId); id && !pages.includes(id); id = before.get(id)) pages.unshift(id)
  for (let id = all[docId]?.next?.docId; id && !pages.includes(id); id = all[id]?.next?.docId) pages.push(id)
  return pages
}

/** The page of the same print that follows a document, or null. */
export function nextPageOf(docId: string): NextPage | null {
  return remembered()[docId]?.next ?? null
}
