import { useCallback, useEffect, useState } from 'react'
import {
  RotateCw,
  TurnView,
  Play,
  Pencil,
  Download,
  Printer,
  PanelRight,
  CircleHelp,
  Undo2,
  Redo2,
  MoreHorizontal,
  Palette,
  Ruler,
  Magnet,
  Maximize,
  Focus,
  MousePointer2,
  Type,
  Crop,
  Image as ImageIcon,
} from './icons'
import { useDoc } from '../store/document'
import { usePreview } from '../store/preview'
import { useTools } from '../store/tools'
import { importContentFile } from '../canvas/importImage'
import { useUI } from '../store/ui'
import { useHistory, undo, redo } from '../store/history'
import { regenerateAll, needsManualRegen } from '../core/generation'
import { validateProfile } from '../core/profileValidation'
import { buildPlottableGeometry } from '../core/pipeline'
import { optimizeGeometry } from '../core/pipeline/optimize'
import { penParkInPage, plotStartInPage } from '../core/pipeline/toMachine'
import { buildToolpath } from '../core/preview/toolpath'
import { exportGcode, plotGcode } from '../output/export'
import { BridgeError } from '../output/plot'
import { useBridge, isPrinterConnected } from '../store/bridge'
import { useSerial } from '../store/serial'
import { usePlotSession } from '../store/plotSession'
import { toast } from '../store/toast'
import { SerialPlotCluster } from './PlotHUD'
import { Button, IconButton, Menu, MenuItem, MenuSeparator } from './primitives'
import { ViewColorsDialog } from './ViewColorsDialog'
import { CalibrateDialog } from './CalibrateDialog'
import { MagnetsDialog } from './MagnetsDialog'
import { DocumentMenu } from './DocumentMenu'
import { PageControls } from './PageControls'
import { useViewport } from '../store/viewport'
import { useViewTurn } from '../store/viewTurn'

/** What a click on the page does. */
const TOOLS = [
  { tool: 'select', icon: MousePointer2, label: 'Select' },
  { tool: 'text', icon: Type, label: 'Text' },
  { tool: 'crop', icon: Crop, label: 'Crop: drag a rectangle around what to keep' },
] as const

/** Map a bridge failure to a short, human toast. CANCELLED is intentionally absent (silent). */
function plotErrorMessage(code: string): string {
  switch (code) {
    case 'DENIED': return 'Permission needed — allow access in the extension'
    case 'NOT_GRANTED':
    case 'NO_HOST_PERMISSION': return 'Reconnect the printer in the side panel'
    case 'PRINTER_UNREACHABLE': return "Couldn't reach the printer"
    case 'AUTH_FAILED': return 'Printer rejected the credentials'
    case 'PRINTER_BUSY': return 'Printer is busy'
    case 'NOT_INSTALLED': return 'Plotter extension not found'
    case 'TIMEOUT': return 'Print timed out'
    default: return 'Print failed'
  }
}

export function Toolbar() {
  const elements = useDoc((s) => s.elements)
  const hasSelection = useDoc((s) => s.selectedIds.length > 0)
  const previewActive = usePreview((s) => s.active)
  const tool = useTools((s) => s.tool)
  const toggleInspector = useUI((s) => s.toggleInspector)
  const toggleHelp = useUI((s) => s.toggleHelp)
  const canUndo = useHistory((s) => s.past.length > 0)
  const canRedo = useHistory((s) => s.future.length > 0)
  const device = useDoc((s) => s.profile.device)
  const machineKind = useDoc((s) => s.profile.kind)
  // The PrusaLink-bound printer, when that's what the profile plots to (narrows the binding union).
  const printer = device?.transport === 'prusalink' ? device : undefined
  const profileInvalid = useDoc((s) => validateProfile(s.profile).length > 0)
  const [busy, setBusy] = useState(false)
  const [plotting, setPlotting] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [colorsOpen, setColorsOpen] = useState(false)
  const closeColors = useCallback(() => setColorsOpen(false), [])
  const [calibrateOpen, setCalibrateOpen] = useState(false)
  const closeCalibrate = useCallback(() => setCalibrateOpen(false), [])
  const [magnetsOpen, setMagnetsOpen] = useState(false)
  const closeMagnets = useCallback(() => setMagnetsOpen(false), [])

  // The bound printer may have vanished from the extension since the profile was saved; gate the
  // Plot button on the live granted list (probed once here — the toolbar is always mounted).
  const bridgeAvail = useBridge((s) => s.available)
  const bridgePrinters = useBridge((s) => s.printers)
  useEffect(() => {
    void useBridge.getState().probe()
  }, [])
  // The serial port follows the profile kind: re-open a granted port of the right family so Plot
  // is live without a click, and release it when the document targets a different machine —
  // holding the port would lock out other software (and other tabs). Switching between the two
  // serial kinds disconnects first (the effect re-runs on kind change) and re-probes.
  useEffect(() => {
    const serial = useSerial.getState()
    const probeSerial = async () => {
      if (serial.connected && usePlotSession.getState().phase === 'idle') await serial.disconnect()
      const { profile } = useDoc.getState()
      if (profile.kind === 'axidraw') void serial.probe('axidraw')
      else if (profile.kind === 'grbl') void serial.probe('grbl', profile.baudRate)
    }
    if (machineKind === 'axidraw' || machineKind === 'grbl') void probeSerial()
    else if (serial.connected && usePlotSession.getState().phase === 'idle') void serial.disconnect()
  }, [machineKind])
  const boundId = printer?.printerId ?? null
  const printerConnected = isPrinterConnected(boundId, bridgeAvail, bridgePrinters)
  const sessionActive = usePlotSession((s) => s.phase !== 'idle')

  const dirtyCount = elements.filter((e) => needsManualRegen(e.id, e.type, e.params)).length

  const togglePreview = async () => {
    if (previewActive) {
      usePreview.getState().exit()
      return
    }
    const { elements, profile, fiducial } = useDoc.getState()
    if (elements.length === 0) return
    setPreparing(true)
    try {
      // The preview's first travel starts at the pen's real park point (machine origin in page
      // space); stroke ordering starts where plotting does — the fiducial when one is set, so
      // preview and plot agree on the order (same seed as runPipeline).
      const park = penParkInPage(profile)
      const plottable = buildPlottableGeometry(elements, profile)
      const optimized = await optimizeGeometry(plottable, plotStartInPage(profile, fiducial), profile.pens.map((p) => p.id))
      // Preview is a read-only mode — disarm any drawing tool so the toolbar reflects it and exiting
      // doesn't drop you back into a half-armed tool.
      useTools.getState().setTool('select')
      usePreview.getState().enter(buildToolpath(optimized, park, fiducial))
    } finally {
      setPreparing(false)
    }
  }

  const onGenerate = async () => {
    if (elements.length === 0) return
    setBusy(true)
    try {
      await exportGcode()
    } finally {
      setBusy(false)
    }
  }

  const onPlot = async () => {
    if (elements.length === 0 || !printer || !printerConnected) return
    setPlotting(true)
    try {
      await plotGcode()
      toast.success(`Sent to ${printer.printerName}`)
    } catch (e) {
      const code = e instanceof BridgeError ? e.code : 'INTERNAL'
      if (code !== 'CANCELLED') toast.error(plotErrorMessage(code))
    } finally {
      setPlotting(false)
    }
  }

  return (
    <header
      role="toolbar"
      aria-label="Main toolbar"
      // As tall as with the Print button, which is hidden while the pen is out: the page must not move.
      className="col-span-full flex min-h-[52px] min-w-0 flex-wrap items-center gap-1.5 border-b border-border bg-surface px-3 py-2"
    >
      {/* Inspector drawer toggle — mobile only, pinned far left (the panel/hamburger). Desktop has
          the static inspector, so it's hidden there. */}
      <IconButton
        className="md:hidden"
        onClick={toggleInspector}
        aria-label="Toggle inspector"
        title="Toggle inspector"
      >
        <PanelRight size={17} />
      </IconButton>

      <DocumentMenu />
      <span className="mx-1.5 hidden h-6 w-px bg-border sm:block" aria-hidden />
      <PageControls />

      {/* What a click on the page does, and bringing files in */}
      {TOOLS.map(({ tool: t, icon: Icon, label }) => (
        <IconButton
          key={t}
          data-ui="tool"
          onClick={() => useTools.getState().setTool(t)}
          title={label}
          aria-label={label}
          aria-pressed={tool === t}
        >
          <Icon size={17} />
        </IconButton>
      ))}
      <IconButton
        onClick={() => void importContentFile()}
        title="Import file (image, SVG, or DXF)"
        aria-label="Import file (image, SVG, or DXF)"
      >
        <ImageIcon size={17} />
      </IconButton>
      <span className="mx-1.5 hidden h-6 w-px bg-border sm:block" aria-hidden />

      {/* Undo / redo */}
      <IconButton
        onClick={() => undo()}
        disabled={!canUndo}
        aria-label="Undo"
        title="Undo"
      >
        <Undo2 size={17} />
      </IconButton>
      <IconButton
        onClick={() => redo()}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo"
      >
        <Redo2 size={17} />
      </IconButton>
      <span className="mx-1.5 hidden h-6 w-px bg-border sm:block" aria-hidden />

      {/* Regenerate edited (dirty) elements */}
      {dirtyCount > 0 && !previewActive && (
        <Button
          variant="warn"
          onClick={() => regenerateAll()}
          title={`Regenerate ${dirtyCount} edited element(s)`}
          aria-label={`Regenerate ${dirtyCount} edited elements`}
        >
          <RotateCw size={15} />
          <span className="hidden sm:inline">Regenerate</span> ({dirtyCount})
        </Button>
      )}

      {/* Stays together when a narrow window needs a second row */}
      <div className="ml-auto flex items-center gap-1.5">

      {/* Output */}
      {!sessionActive && (
        <Button
          onClick={togglePreview}
          disabled={preparing}
          aria-label={previewActive ? 'Exit preview' : 'Preview toolpath'}
          title={previewActive ? 'Back to editing' : 'Preview the toolpath'}
        >
          {previewActive ? <Pencil size={15} /> : <Play size={15} />}
          <span className="hidden sm:inline">
            {previewActive ? 'Edit' : preparing ? 'Preparing…' : 'Preview'}
          </span>
        </Button>
      )}
      {(machineKind === 'axidraw' || machineKind === 'grbl') && <SerialPlotCluster />}
      {printer && (
        <Button
          variant="primary"
          data-size="large"
          onClick={onPlot}
          disabled={plotting || elements.length === 0 || profileInvalid || !printerConnected}
          aria-label={`Print to ${printer.printerName}`}
          title={
            profileInvalid
              ? 'Fix the machine profile to print'
              : !printerConnected
                ? `${printer.printerName} is disconnected — reconnect it in the side panel`
                : `Print to ${printer.printerName}`
          }
        >
          <Printer size={15} />
          <span className="hidden sm:inline">{plotting ? 'Sending…' : 'Print'}</span>
        </Button>
      )}
      {/* The rest, one click further away */}
      <Menu
        align="right"
        trigger={({ open }) => (
          <IconButton aria-label="More" title="More" className={open ? 'bg-bg text-text' : undefined}>
            <MoreHorizontal size={17} />
          </IconButton>
        )}
      >
        {(machineKind === 'prusa' || machineKind === 'grbl') && (
          <>
            <MenuItem onClick={() => void onGenerate()} disabled={busy || profileInvalid || elements.length === 0}>
              <Download size={15} /> {busy ? 'Generating…' : 'Generate G-code'}
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        {machineKind === 'grbl' && (
          <MenuItem disabled={sessionActive} onClick={() => setCalibrateOpen(true)}>
            <Ruler size={15} /> Calibrate…
          </MenuItem>
        )}
        {machineKind === 'grbl' && (
          <MenuItem disabled={sessionActive} onClick={() => setMagnetsOpen(true)}>
            <Magnet size={15} /> Place magnets…
          </MenuItem>
        )}
        <MenuItem onClick={() => setColorsOpen(true)}>
          <Palette size={15} /> Paper and background…
        </MenuItem>
        <MenuItem onClick={() => useViewTurn.getState().turnLeft()}>
          <TurnView size={15} /> Turn the view
        </MenuItem>
        <MenuItem onClick={() => useViewport.getState().requestFit('all')}>
          <Maximize size={15} /> Fit everything
        </MenuItem>
        <MenuItem disabled={!hasSelection} onClick={() => useViewport.getState().requestFit('selection')}>
          <Focus size={15} /> Fit selection
        </MenuItem>
        <MenuItem
          disabled={elements.length === 0}
          onClick={() => useDoc.getState().selectMany(useDoc.getState().elements.map((e) => e.id))}
        >
          <MousePointer2 size={15} /> Select all
        </MenuItem>
        <MenuSeparator />
        <MenuItem onClick={toggleHelp}>
          <CircleHelp size={15} /> About CtrlPen
        </MenuItem>
      </Menu>
      {colorsOpen && <ViewColorsDialog onClose={closeColors} />}
      {calibrateOpen && <CalibrateDialog onClose={closeCalibrate} />}
      {magnetsOpen && <MagnetsDialog onClose={closeMagnets} />}
      </div>
    </header>
  )
}
