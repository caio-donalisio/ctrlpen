// What happens after a print from another Windows app. App-wide, not part of the document.
import { useAutoPlot } from '../../store/autoPlot'
import { Field } from '../primitives'
import { Num } from './controls'

export function PrintingSection() {
  const { enabled, seconds, setEnabled, setSeconds } = useAutoPlot()
  return (
    <div className="mt-3">
      <Field label="Print automatically" title="Applies to pages printed to the plotter from other apps.">
        <input
          type="checkbox"
          className="h-4 w-4 justify-self-start"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
      </Field>
      {enabled && (
        <>
          <Num label="Countdown (s)" title="Time to cancel before the pen moves. 0 starts at once."
            value={seconds} step={1} onChange={setSeconds} />
          <p className="text-xs text-muted">
            {seconds === 0
              ? 'Prints start at once, with no time to cancel. '
              : `Prints start after ${seconds} seconds. `}
            Always leave paper in place and the pen on its starting corner.
          </p>
        </>
      )}
    </div>
  )
}
