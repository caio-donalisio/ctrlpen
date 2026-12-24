// Grid snapping for the canvas (view-coupled). Snaps a page-mm point to the grid when grid-snap is
// on; Alt bypasses.
import { useSnap } from '../store/snap'

export interface Pt {
  x: number
  y: number
}

export function snap(p: Pt, bypass = false): Pt {
  const s = useSnap.getState()
  if (bypass || !s.grid || s.gridSize <= 0) return p
  const g = s.gridSize
  return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g }
}
