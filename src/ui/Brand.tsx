// The app's logo and name.
import { WORDMARK } from './wordmark'

/** A "P" drawn in one stroke; the dot is the pen. `currentColor`, so it inherits the accent.
 *  Same drawing as public/logo.svg. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" width="22" height="22" fill="none" className={className} aria-hidden>
      <path
        d="M132 432V88H276C346 88 396 134 396 196C396 258 346 304 276 304H236"
        stroke="currentColor"
        strokeWidth="56"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="236" cy="304" r="50" fill="currentColor" />
    </svg>
  )
}

/** The app's name in its own single-stroke script font, as the plotter would draw it. */
export function Wordmark({ className }: { className?: string }) {
  const { width, height, d } = WORDMARK
  return (
    <svg viewBox={`0 0 ${width} ${height}`} height="30" className={className} role="img" aria-label="CtrlPen">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
