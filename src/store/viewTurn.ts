// Which way round the page is shown, on screen only. The same for every document.
import { create } from 'zustand'
import { TURNS, type Turn } from '../canvas/viewport'

const KEY = 'pp-view-turn'

function load(): Turn {
  try {
    return TURNS.find((t) => String(t) === localStorage.getItem(KEY)) ?? 0
  } catch {
    return 0
  }
}

interface ViewTurnStore {
  turn: Turn
  /** A quarter turn to the left: what stands a page upright that was turned to fit the plotter. */
  turnLeft: () => void
}

export const useViewTurn = create<ViewTurnStore>((set, get) => ({
  turn: load(),
  turnLeft: () => {
    const turn = ((get().turn + 270) % 360) as Turn
    set({ turn })
    try {
      localStorage.setItem(KEY, String(turn))
    } catch {
      // Storage full or blocked: it lasts until the tab closes.
    }
  },
}))
