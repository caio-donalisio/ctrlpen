// Live plotting UI (AxiDraw or GRBL), in two pieces: the toolbar's Plot button (idle), and the
// plot HUD, which takes over the status bar while a plot runs,
// with progress + ETA + current pen + pause/stop, plus the operator-prompt modal (fiducial
// alignment / pen swaps have no LCD to pause on; the app is the operator interface).
import { useReducer } from 'react'
import { Corner, CornerSet, Pause, Play, Printer, Scan, Stop, StepForward, X } from './icons'
import { confirmDialog } from '../store/dialogs'
import { useDoc } from '../store/document'
import type { PromptKind } from '../output/session'
import { usePlotSession } from '../store/plotSession'
import { plotFromHere, resumeFromHere } from '../print/printTab'
import { isPenAway, PUT_PEN_BACK } from '../print/penAway'
import { clearProgress, progressOf } from '../print/resume'
import { useDocuments } from '../store/documents'
import { usePreview } from '../store/preview'
import { useSerial } from '../store/serial'
import { validateProfile } from '../core/profileValidation'
import { PlotEstimate } from './PlotEstimate'
import { PenPosition } from './PenPosition'
import { Button, IconButton, Modal } from './primitives'

function fmtEta(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const PHASE_LABEL: Record<string, string> = {
  planning: 'Planning…',
  pausing: 'Pausing…',
  paused: 'Paused',
  waiting: 'Waiting…',
}

/** The toolbar's output button for serial-plotted profiles (AxiDraw / GRBL). While a session runs
 *  the transport bar ({@link PlotHUD}) owns the controls, so this renders nothing. */
export function SerialPlotCluster() {
  const phase = usePlotSession((s) => s.phase)
  const docId = useDocuments((s) => s.activeId)
  const connected = useSerial((s) => s.connected)
  const elements = useDoc((s) => s.elements)
  const profileInvalid = useDoc((s) => validateProfile(s.profile).length > 0)
  const kind = useDoc((s) => s.profile.kind)
  const homing = useDoc((s) => (s.profile.kind === 'grbl' ? s.profile.homing : false))
  const corner = useSerial((s) => s.corner)
  const setCorner = useSerial((s) => s.setCorner)
  const trace = usePlotSession((s) => s.traceOutline)

  usePreview((s) => s.active) // the preview can choose where to resume
  const [, refresh] = useReducer((n: number) => n + 1, 0) // what was reached is kept outside React

  if (phase !== 'idle') return null

  const stopped = kind === 'grbl' ? progressOf(docId) : null
  const resume = async () => {
    // Where the pen is has to be known, not promised: from the wrong place it runs into the frame.
    const away = !corner && !homing && isPenAway()
    const ok = await confirmDialog({
      title: 'Resume print',
      message: corner
        ? 'Keep the same sheet in place. The raised pen first goes back to the corner you set, then on to where the print stopped.'
        : away
          ? `Do not resume from here: the pen would run off the page. ${PUT_PEN_BACK} Then press Set corner and Resume.`
          : 'Keep the same sheet in place. The pen must be exactly above its starting corner, where Stop leaves it.',
      confirmLabel: away ? 'Close' : 'Resume',
    })
    if (ok && !away) await resumeFromHere()
  }
  const abandon = async () => {
    const ok = await confirmDialog({
      title: 'Abandon print',
      message: 'This print can no longer be resumed. The page stays here, and Print starts it again from the beginning.',
      confirmLabel: 'Abandon',
    })
    if (!ok) return
    clearProgress(docId)
    refresh()
  }
  const machine = kind === 'axidraw' ? 'AxiDraw' : 'plotter'
  const parkHint =
    kind === 'axidraw'
      ? 'park the carriage at the home corner first'
      : homing
        ? 'the machine homes first'
        : corner
          ? 'the pen first goes to the corner you set'
          : 'the job starts from the current pen position'
  const disabled = !connected || elements.length === 0 || profileInvalid
  return (
    <>
      {kind === 'grbl' && !homing && (
        <Button
          onClick={() => void setCorner()}
          disabled={!connected}
          aria-label="Set corner"
          title={
            !connected
              ? 'Connect the plotter in the side panel to set the corner'
              : corner
                ? 'The corner is set. Press again to move it to where the pen is now'
                : "Move the pen by hand above the paper's starting corner, then press this. Every print goes back there first"
          }
        >
          {corner ? <CornerSet /> : <Corner />}
          <span className="hidden xl:inline">Set corner</span>
        </Button>
      )}
      {kind === 'grbl' && (
        <Button
          onClick={() => void trace()}
          disabled={!connected || profileInvalid}
          aria-label="Trace paper outline"
          title={
            connected
              ? `Move the raised pen around the edge of the paper, starting from ${corner ? 'the corner you set' : 'the current pen position'}`
              : 'Connect the plotter in the side panel to trace the paper outline'
          }
        >
          <Scan size={15} />
          <span className="hidden xl:inline">Trace paper outline</span>
        </Button>
      )}
      {stopped && (
        <Button
          onClick={() => void resume()}
          disabled={disabled}
          aria-label="Resume print"
          title={connected ? 'Go on where this print stopped' : 'Connect the plotter in the side panel to go on'}
        >
          <StepForward size={15} />
          <span className="hidden sm:inline">Resume at {Math.floor((stopped.dist / stopped.total) * 100)}%</span>
        </Button>
      )}
      {stopped && (
        <IconButton onClick={() => void abandon()} aria-label="Abandon print" title="Abandon this print instead of resuming it">
          <X size={15} />
        </IconButton>
      )}
      <span className="mx-2 hidden h-7 w-px bg-border sm:block" aria-hidden />
      <PlotEstimate />
      <Button
        variant="primary"
        data-size="large"
        onClick={() => void plotFromHere()}
        disabled={disabled}
        aria-label={`Print on the ${machine}`}
        title={
          !connected
            ? `Connect the ${machine} in the side panel to print`
            : profileInvalid
              ? 'Fix the machine profile to print'
              : `Print on the ${machine} (${parkHint})`
        }
      >
        <Printer size={15} />
        <span className="hidden sm:inline">Print</span>
      </Button>
    </>
  )
}

/** The running plot's part of the status bar. */
export function PlotHUD() {
  const phase = usePlotSession((s) => s.phase)
  const done = usePlotSession((s) => s.done)
  const total = usePlotSession((s) => s.total)
  const etaMs = usePlotSession((s) => s.etaMs)
  const currentPen = usePlotSession((s) => s.currentPen)
  const prompt = usePlotSession((s) => s.prompt)
  const pens = useDoc((s) => s.profile.pens)
  const s = usePlotSession.getState()

  const pen = pens.find((p) => p.id === currentPen)
  const frac = total > 0 ? Math.min(1, done / total) : 0

  return (
    <div
      role="group"
      aria-label="Print progress"
      className="flex min-w-0 flex-1 items-center gap-2.5"
    >
      <span
        className="h-3.5 w-3.5 shrink-0 rounded-full border border-border"
        style={{ backgroundColor: pen?.color }}
        title={pen ? `Current pen: ${pen.name}` : undefined}
      />
      <div data-ui="progress" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-border" aria-hidden>
        <div className="h-full bg-accent-solid transition-[width]" style={{ width: `${frac * 100}%` }} />
      </div>
      <PenPosition />
      <span className="min-w-[72px] text-right font-mono text-xs tabular-nums text-muted">
        {phase === 'plotting' ? (etaMs !== null ? `−${fmtEta(etaMs)}` : '…') : PHASE_LABEL[phase]}
      </span>
      {phase === 'paused' ? (
        <IconButton aria-label="Resume print" title="Resume print" onClick={s.resume}>
          <Play size={14} />
        </IconButton>
      ) : (
        <IconButton
          aria-label="Pause print"
          title="Pause at the next safe point"
          disabled={phase !== 'plotting'}
          onClick={s.pause}
        >
          <Pause size={14} />
        </IconButton>
      )}
      <IconButton
        aria-label="Stop print"
        title="Stop the print — the pen lifts and returns home"
        onClick={async () => {
          const ok = await confirmDialog({
            title: 'Stop print',
            message: 'Stop the print? The pen will lift and return home.',
            confirmLabel: 'Stop print',
            danger: true,
          })
          if (ok) s.cancel()
        }}
      >
        <Stop size={14} />
      </IconButton>
      {prompt && <OperatorPrompt kind={prompt.kind} penName={pens.find((p) => p.id === prompt.pen)?.name} />}
    </div>
  )
}

function OperatorPrompt({ kind, penName }: { kind: PromptKind; penName?: string }) {
  const confirmPrompt = usePlotSession((s) => s.confirmPrompt)
  const pen = penName ?? 'the next pen'
  const [title, text] = {
    fiducial: ['Align to the fiducial', 'The pen is parked over the alignment point. Align the medium under it, then continue.'],
    firstPen: [`Start with ${pen}`, `Put ${pen} in the holder without moving the carriage, then continue.`],
    penSwap: [`Change to ${pen}`, `The pen is up and the carriage is holding still. Swap in ${pen} at the same height, then continue.`],
  }[kind]
  return (
    // Closing (Esc/backdrop) keeps the machine safely paused with the prompt up — deliberate:
    // dismissing must never mean "continue" or "abort" for a physical machine.
    <Modal title={title} onClose={() => {}}>
      <p className="text-sm text-muted">
        {text}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={() => confirmPrompt(false)}>Stop print</Button>
        <Button variant="primary" onClick={() => confirmPrompt(true)} autoFocus>
          Continue
        </Button>
      </div>
    </Modal>
  )
}
