// The pages of a print: previous, next, and all of them as layers on one sheet.
import { ChevronLeft, ChevronRight, Layers } from './icons'
import { asLayers, asSinglePage, layersOn } from '../print/pages'
import { pagesOf } from '../print/paper'
import { useAutoPlot } from '../store/autoPlot'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { readDoc } from '../store/persistence/storage'
import { usePlotSession } from '../store/plotSession'
import { usePreview } from '../store/preview'
import { toast } from '../store/toast'
import { cx, IconButton } from './primitives'

/** Show every page of the print on this sheet, or only this page again. */
function toggleLayers(pages: string[], at: number): void {
  const { elements, profile, selectedIds } = useDoc.getState()
  usePreview.getState().exit()
  if (layersOn(elements).size > 0) {
    const rest = asSinglePage(elements, at)
    useDoc.setState({ elements: rest, selectedIds: selectedIds.filter((id) => rest.some((e) => e.id === id)) })
    return
  }
  const docs = pages.map((id, i) => (i === at ? { id, elements, profile } : readDoc(id)))
  if (!docs.every((d) => d !== null)) return void toast.error('One of the pages could not be read.')
  useDoc.setState({ ...asLayers(docs, at), selectedIds: [] })
}

export function PageControls() {
  const activeId = useDocuments((s) => s.activeId)
  const index = useDocuments((s) => s.index)
  const elements = useDoc((s) => s.elements)
  // A plot goes on to the page after the open one, so the open one has to stay.
  const plotting = usePlotSession((s) => s.phase !== 'idle')
  const starting = useAutoPlot((s) => s.pending !== null || s.sheet !== null)

  // Deleted pages are left out.
  const pages = pagesOf(activeId).filter((id) => id === activeId || index.some((d) => d.id === id))
  if (pages.length < 2) return null
  const at = pages.indexOf(activeId)
  const locked = plotting || starting
  const layered = layersOn(elements).size > 0
  const go = (to: number) => useDocuments.getState().openDocument(pages[to])

  return (
    <div role="group" aria-label="Pages" className="flex shrink-0 items-center gap-1.5">
      <IconButton disabled={locked || layered || at === 0} onClick={() => go(at - 1)} aria-label="Previous page" title="Previous page">
        <ChevronLeft size={17} />
      </IconButton>
      <span
        className={cx('px-1 text-sm whitespace-nowrap tabular-nums', layered && 'text-[#808080] [text-shadow:1px_1px_#fff]')}
        aria-live="polite"
      >
        <span className="hidden lg:inline">Page </span>
        {at + 1}/{pages.length}
      </span>
      <IconButton
        disabled={locked || layered || at === pages.length - 1}
        onClick={() => go(at + 1)}
        aria-label="Next page"
        title="Next page"
      >
        <ChevronRight size={17} />
      </IconButton>
      <IconButton
        disabled={locked}
        onClick={() => toggleLayers(pages, at)}
        aria-pressed={layered}
        aria-label="All pages as layers"
        title={layered ? 'Back to one page at a time' : 'Put all pages on this sheet, as layers'}
      >
        <Layers size={17} />
      </IconButton>
      <span className="mx-1.5 hidden h-6 w-px bg-border sm:block" aria-hidden />
    </div>
  )
}
