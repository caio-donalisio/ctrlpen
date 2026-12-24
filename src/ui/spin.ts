// Stepping a number with the mouse: how far, and how fast while the button is held.
const HOLD_MS = 450
const REPEAT_MS = 80

export function stepped(value: number, dir: 1 | -1, step: number, min = -Infinity, max = Infinity): number {
  const next = Number(((Number.isFinite(value) ? value : 0) + dir * step).toFixed(6))
  return Math.min(max, Math.max(min, next))
}

/** Step now, and again and again until the returned function is called. */
export function repeatWhileHeld(step: () => void): () => void {
  step()
  let timer = setTimeout(function again() {
    step()
    timer = setTimeout(again, REPEAT_MS)
  }, HOLD_MS)
  return () => clearTimeout(timer)
}
