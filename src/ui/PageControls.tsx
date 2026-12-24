// The pages of a print: previous, next, and which other pages to draw on this one's sheet.
import { Check, ChevronLeft, ChevronRight, Layers } from 'lucide-react'
import { layersOn, withLayer, withoutLayer } from '../print/pages'
import { pagesOf } from '../print/paper'
import { useAutoPlot } from '../store/autoPlot'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { readDoc } from '../store/persistence/storage'
import { usePlotSession } from '../store/plotSession'
import { usePreview } from '../store/preview'
import { toast } from '../store/toast'
import { IconButton, Menu, MenuItem, MenuLabel } from './primitives'

function toggleLayer(docId: string, page: number): void {
  const { elements, profile, selectedIds } = useDoc.getState()
  usePreview.getState().exit()
  if (layersOn(elements).has(docId)) {
    const rest = withoutLayer(elements, docId)
    useDoc.setState({ elements: rest, selectedIds: selectedIds.filter((id) => rest.some((e) => e.id === id)) })
    return
  }
  const other = readDoc(docId)
  if (!other) return void toast.error('That page could not be read.')
  const { layerId, ...changed } = withLayer(elements, profile, { ...other, id: docId }, `Page ${page}`)
  useDoc.setState({ ...changed, selectedIds: [layerId] })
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
  const layers = layersOn(elements)
  const go = (to: number) => useDocuments.getState().openDocument(pages[to])

  return (
    <div role="group" aria-label="Pages" className="flex shrink-0 items-center">
      <IconButton disabled={locked || at === 0} onClick={() => go(at - 1)} aria-label="Previous page" title="Previous page">
        <ChevronLeft size={17} />
      </IconButton>
      <span className="px-1 text-sm whitespace-nowrap tabular-nums" aria-live="polite">
        <span className="hidden lg:inline">Page </span>
        {at + 1}/{pages.length}
      </span>
      <IconButton
        disabled={locked || at === pages.length - 1}
        onClick={() => go(at + 1)}
        aria-label="Next page"
        title="Next page"
      >
        <ChevronRight size={17} />
      </IconButton>
      {!locked && (
        <Menu
          align="left"
          trigger={({ open }) => (
            <IconButton
              aria-label="Draw other pages on this sheet"
              title="Draw other pages on this sheet"
              aria-pressed={layers.size > 0}
              className={open ? 'bg-bg text-text' : undefined}
            >
              <Layers size={17} />
            </IconButton>
          )}
        >
          <MenuLabel>Also draw on this sheet</MenuLabel>
          <div className="max-h-72 overflow-y-auto">
            {pages.map((id, i) =>
              id === activeId ? null : (
                <MenuItem key={id} role="menuitemcheckbox" aria-checked={layers.has(id)} onClick={() => toggleLayer(id, i + 1)}>
                  <Check size={15} className={layers.has(id) ? undefined : 'invisible'} /> Page {i + 1}
                </MenuItem>
              ),
            )}
          </div>
        </Menu>
      )}
      <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
    </div>
  )
}
