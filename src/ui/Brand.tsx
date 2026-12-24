// The app's name. The icon of the tab and shortcut is public/logo.svg.
import { WORDMARK } from './wordmark'

/** The app's name in its own single-stroke script font, as the plotter would draw it. */
export function Wordmark({ className }: { className?: string }) {
  const { width, height, d } = WORDMARK
  return (
    <svg viewBox={`0 0 ${width} ${height}`} height="30" className={className} role="img" aria-label="CtrlPen">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
