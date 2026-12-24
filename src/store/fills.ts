// The fill style chosen in the panel. Kept for the next prints, and applied to the open page.
import { create } from 'zustand'
import { HATCH_PATTERNS, sanitizeHatch, type HatchPattern } from '../elements/shapes'
import { DEFAULT_FILL, restyleFills, type FillStyle } from '../print/fills'
import { useDoc } from './document'

const KEY = 'pp-fills'
export const MIN_DARKNESS = 25
export const MAX_DARKNESS = 300

const clean = (raw: Partial<FillStyle>): FillStyle => {
  const known = HATCH_PATTERNS.includes(raw.pattern as HatchPattern)
  const { pattern, angle } = sanitizeHatch({ ...DEFAULT_FILL, ...raw, ...(known ? {} : { pattern: DEFAULT_FILL.pattern }) })
  const darkness = Number.isFinite(raw.darkness) ? raw.darkness! : DEFAULT_FILL.darkness
  return {
    pattern,
    angle,
    darkness: Math.min(MAX_DARKNESS, Math.max(MIN_DARKNESS, darkness)),
    outline: raw.outline === true,
  }
}

function load(): FillStyle {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {})
  } catch {
    return DEFAULT_FILL
  }
}

interface FillStore {
  style: FillStyle
  change: (patch: Partial<FillStyle>) => void
}

export const useFills = create<FillStore>((set, get) => ({
  style: load(),
  change: (patch) => {
    const style = clean({ ...get().style, ...patch })
    set({ style })
    try {
      localStorage.setItem(KEY, JSON.stringify(style))
    } catch {
      // Storage full or blocked: the choice lasts until the tab closes.
    }
    useDoc.setState((s) => ({ elements: restyleFills(s.elements, style) }))
  },
}))

// Another tab changed it: a print may arrive here next.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) useFills.setState({ style: load() })
  })
