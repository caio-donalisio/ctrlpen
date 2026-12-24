// Display pen width (mm) for the canvas + preview. Pressure is shown as line weight, so the two
// agree on how a stroke's pressure reads on screen. This is *display only* — the machine maps
// pressure to a pen-down Z (see `emit`), not to a width.

import type { MachineProfile } from '../core/types'

/** Nominal pen-tip width (mm) at full pressure. */
export const PEN_WIDTH_MM = 0.4

/** The pen's own width where the calibration found it. */
export const lineWidthOf = (profile: MachineProfile): number =>
  (profile.kind === 'grbl' ? profile.lineMm : undefined) ?? PEN_WIDTH_MM

/** On-screen stroke width (mm) for a pressure 0..1. When the profile has pressure off, every stroke
 *  renders at the full nominal width (`enabled=false`). Light strokes keep a visible floor so they
 *  don't vanish at low pressure. */
export function displayPenWidthMm(pressure: number, enabled: boolean, full: number): number {
  if (!enabled) return full
  const p = Math.min(1, Math.max(0, pressure))
  return full * (0.2 + 0.8 * p)
}
