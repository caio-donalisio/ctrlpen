// The magnets that hold the sheet: their size, kept for next time, and the places suggested while the
// Place magnets window is open.
import { create } from 'zustand'
import { MAX_MAGNETS, type MagnetOptions, type Place } from '../print/magnets'

const KEY = 'pp-magnets'
const DEFAULTS: MagnetOptions = { radius: 5, room: 15, count: 4 }
const LIMITS: Record<keyof MagnetOptions, [number, number]> = { radius: [1, 50], room: [0, 100], count: [1, MAX_MAGNETS] }

export function cleanOptions(saved: unknown): MagnetOptions {
  const options = { ...DEFAULTS }
  if (!saved || typeof saved !== 'object') return options
  for (const k of ['radius', 'room', 'count'] as const) {
    const v = (saved as Record<string, unknown>)[k]
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    options[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], k === 'count' ? Math.round(v) : v))
  }
  return options
}

function load(): MagnetOptions {
  try {
    return cleanOptions(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return { ...DEFAULTS }
  }
}

interface MagnetStore {
  options: MagnetOptions
  /** In machine mm. Empty while the window is closed. */
  places: Place[]
  /** The one the pen is showing, or on its way to or from. */
  target: number | null
  /** A click on one of them. */
  pick: (i: number) => void
  change: (patch: Partial<MagnetOptions>) => void
}

export const useMagnets = create<MagnetStore>((set, get) => ({
  options: load(),
  places: [],
  target: null,
  pick: () => {},
  change: (patch) => {
    const options = cleanOptions({ ...get().options, ...patch })
    set({ options })
    try {
      localStorage.setItem(KEY, JSON.stringify(options))
    } catch {
      // Storage full or blocked: they last until the tab closes.
    }
  },
}))
