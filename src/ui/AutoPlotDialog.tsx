// The two questions of automatic plotting: "about to start" with its countdown, and "change the
// paper" between pages.
import { useAutoPlot } from '../store/autoPlot'
import { duration } from '../print/duration'
import { Button, Modal } from './primitives'

export function AutoPlotDialog() {
  const pending = useAutoPlot((s) => s.pending)
  const sheet = useAutoPlot((s) => s.sheet)
  const decide = useAutoPlot((s) => s.decide)

  if (pending)
    return (
      // Closing it any way at all means "don't".
      <Modal title="Ready to print" onClose={() => decide(false)}>
        <p className="text-sm">
          <strong>{pending.name}</strong>
          {pending.estimateMs !== null && ` takes ${duration(pending.estimateMs)}`}
        </p>
        <p className="my-3 text-center text-5xl font-semibold tabular-nums" role="timer">
          {pending.secondsLeft}
        </p>
        <p className="text-sm text-muted">Check that the paper is in place and the pen is above its starting corner.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => decide(false)}>Cancel</Button>
          <Button variant="primary" onClick={() => decide(true)}>
            Now
          </Button>
        </div>
      </Modal>
    )

  if (sheet)
    return (
      // Not closable by accident: the machine waits until the user picks one.
      <Modal title="Change the paper" onClose={() => {}}>
        <p className="text-sm text-muted">
          Put in a new sheet for page {sheet.page} of {sheet.of}, in the same place, then continue.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => decide(false)}>Stop here</Button>
          <Button variant="primary" onClick={() => decide(true)}>
            Continue
          </Button>
        </div>
      </Modal>
    )

  return null
}
