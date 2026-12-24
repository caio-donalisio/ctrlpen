// The little up and down buttons at the end of a number field. Click for one step, hold for more;
// one press is one undo.
import { useEffect, useRef } from 'react'
import { beginGesture, endGesture } from '../store/history'
import { repeatWhileHeld } from './spin'

export function SpinButtons({ label, onStep, disabled }: { label: string; onStep: (dir: 1 | -1) => void; disabled?: boolean }) {
  // Each step has to start from the value the one before it left.
  const latest = useRef(onStep)
  latest.current = onStep
  const release = useRef<(() => void) | null>(null)

  const stop = () => {
    if (!release.current) return
    release.current()
    release.current = null
    endGesture()
  }
  useEffect(() => stop, [])

  const button = (dir: 1 | -1) => (
    <button
      type="button"
      tabIndex={-1} // the arrow keys do the same from inside the field
      disabled={disabled}
      aria-label={`${dir > 0 ? 'Increase' : 'Decrease'} ${label}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        stop()
        beginGesture()
        release.current = repeatWhileHeld(() => latest.current(dir))
      }}
      onMouseDown={(e) => e.preventDefault()} // leave the focus where it is
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      // From a keyboard or a screen reader there is a click without a pointer.
      onClick={(e) => e.detail === 0 && latest.current(dir)}
    >
      <svg width="7" height="4" viewBox="0 0 7 4" shapeRendering="crispEdges" aria-hidden>
        <path d={dir > 0 ? 'M3 0h1v1h1v1h1v1h1v1H0V3h1V2h1V1h1z' : 'M0 0h7v1H6v1H5v1H4v1H3V3H2V2H1V1H0z'} fill="currentColor" />
      </svg>
    </button>
  )
  return (
    <span data-ui="spin">
      {button(1)}
      {button(-1)}
    </span>
  )
}
