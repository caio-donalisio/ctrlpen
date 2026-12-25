import { useEffect } from 'react'
import { TitleBar } from './ui/TitleBar'
import { Toolbar } from './ui/Toolbar'
import { Inspector } from './ui/inspector'
import { HelpDialog } from './ui/HelpDialog'
import { SvgImportDialog } from './ui/SvgImportDialog'
import { DxfImportDialog } from './ui/DxfImportDialog'
import { ExportDialog } from './ui/ExportDialog'
import { PrintArriving } from './ui/PrintArriving'
import { Toaster } from './ui/Toaster'
import { DialogHost } from './ui/DialogHost'
import { Canvas } from './canvas/Canvas'
import { PreviewControls } from './ui/PreviewControls'
import { AutoPlotDialog } from './ui/AutoPlotDialog'
import { StatusBar } from './ui/StatusBar'
import { useDoc } from './store/document'
import { useUI } from './store/ui'
import { syncGeneration } from './core/generation'

/** Drive worker-backed generation (raster): whenever the document changes, reconcile
 *  what needs (re)generating off the main thread — initial generation for new elements, and a
 *  debounced re-trace for edited "live" (auto-regenerate) elements. */
function useGenerationManager() {
  const elements = useDoc((s) => s.elements)
  useEffect(() => {
    syncGeneration(elements)
  }, [elements])
}

export function App() {
  useGenerationManager()
  const inspectorOpen = useUI((s) => s.inspectorOpen)
  const setInspectorOpen = useUI((s) => s.setInspectorOpen)

  // Esc closes the mobile inspector drawer (desktop ignores `inspectorOpen`).
  useEffect(() => {
    if (!inspectorOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectorOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inspectorOpen, setInspectorOpen])

  return (
    <div className="grid h-dvh grid-cols-1 grid-rows-[auto_auto_1fr] overflow-hidden md:grid-cols-[minmax(0,1fr)_320px]">
      <TitleBar />
      <Toolbar />
      <main className="relative flex min-h-0 min-w-0 flex-col">
        <Canvas />
        <PreviewControls />
        <AutoPlotDialog />
        <StatusBar />
      </main>

      {/* Scrim behind the mobile drawer. */}
      {inspectorOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/30 backdrop-blur-[1px] md:hidden"
          aria-hidden
          onClick={() => setInspectorOpen(false)}
        />
      )}

      <Inspector />
      <HelpDialog />
      <SvgImportDialog />
      <DxfImportDialog />
      <ExportDialog />
      <PrintArriving />
      <Toaster />
      <DialogHost />
    </div>
  )
}
