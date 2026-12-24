// Where the pen is at the playhead, in machine coordinates. Sits on the timeline of a preview and of a
// running plot.
import { sampleAt } from '../core/preview/toolpath'
import { toMachine } from '../core/pipeline/toMachine'
import { useDoc } from '../store/document'
import { usePreview } from '../store/preview'

export function PenPosition() {
  const toolpath = usePreview((s) => s.toolpath)
  const dist = usePreview((s) => s.dist)
  const profile = useDoc((s) => s.profile)
  const head = toolpath && sampleAt(toolpath, dist)
  if (!head) return null
  const { x, y } = toMachine(head, profile)
  return (
    <span
      className="flex shrink-0 gap-2.5 font-mono text-xs tabular-nums text-muted"
      title="Pen position in mm, and whether it is up or down"
    >
      {([['X', x], ['Y', y]] as const).map(([axis, mm]) => (
        <span key={axis} className="inline-flex gap-1">
          <strong className="font-semibold text-text">{axis}</strong>
          {/* Fixed width: the bar beside it must not jump as digits come and go. */}
          <span className="inline-block min-w-[5ch] text-right">{mm.toFixed(1)}</span>
        </span>
      ))}
      <strong className="inline-block min-w-[5ch] font-semibold text-text">{head.penDown ? 'Down' : 'Up'}</strong>
    </span>
  )
}
