// The one panel beside the page, ordered by how often each part is used: the plotter and its
// connection, what is on the page, then fills and the settings made once per machine
// (folded). Pure view over
// the store. On narrow viewports it is a slide-over drawer (see `useUI`); on desktop it is docked.
import { X } from 'lucide-react'
import { useUI } from '../../store/ui'
import { Disclosure, IconButton, cx } from '../primitives'
import { ElementsTree } from '../ElementsTree'
import { PageFills } from './hatch'
import { ElementSection, FiducialSection } from './elementSection'
import { PagePens } from './pagePens'
import { PlotterSection, PlotterSettings } from './machineSection'
import { PrintingSection } from './printingSection'

const groupClass = 'mt-3 border-t border-border pt-3 empty:hidden'

export function Inspector() {
  const inspectorOpen = useUI((s) => s.inspectorOpen)
  const setInspectorOpen = useUI((s) => s.setInspectorOpen)

  return (
    <aside
      aria-label="Plotter and page"
      className={cx(
        'z-30 w-[min(320px,85vw)] overflow-y-auto border-l border-border bg-surface p-3',
        'fixed inset-y-0 right-0 transition-transform duration-200 ease-out',
        'md:static md:z-auto md:w-auto md:translate-x-0',
        inspectorOpen ? 'translate-x-0' : 'translate-x-full',
      )}
    >
      <div className="flex justify-end md:hidden">
        <IconButton onClick={() => setInspectorOpen(false)} aria-label="Close panel" title="Close panel">
          <X size={17} />
        </IconButton>
      </div>
      <PlotterSection />
      <PrintingSection />
      <div className={groupClass}>
        <ElementsTree />
        <ElementSection />
        <FiducialSection />
      </div>
      <div className={groupClass}>
        <PagePens />
        <Disclosure label="Fill options">
          <PageFills />
        </Disclosure>
        <Disclosure label="Plotter settings">
          <PlotterSettings />
        </Disclosure>
      </div>
    </aside>
  )
}
