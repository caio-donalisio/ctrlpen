// The colours of the paper and of what lies behind it, on screen only. The same for every document.
import { create } from 'zustand'

const KEY = 'pp-view-colors'

export interface ViewColors {
  paper: string
  background: string
}

export const DEFAULT_VIEW_COLORS: ViewColors = { paper: '#ffffff', background: '#008080' }

function load(): ViewColors {
  const colors = { ...DEFAULT_VIEW_COLORS }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
    for (const k of ['paper', 'background'] as const)
      if (typeof saved[k] === 'string' && /^#[0-9a-f]{6}$/i.test(saved[k])) colors[k] = saved[k]
  } catch {
    // Unreadable: the defaults.
  }
  return colors
}

interface ViewColorStore extends ViewColors {
  change: (patch: Partial<ViewColors>) => void
}

export const useViewColors = create<ViewColorStore>((set, get) => ({
  ...load(),
  change: (patch) => {
    set(patch)
    const { paper, background } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ paper, background }))
    } catch {
      // Storage full or blocked: the colours last until the tab closes.
    }
  },
}))

if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) useViewColors.setState(load())
  })
