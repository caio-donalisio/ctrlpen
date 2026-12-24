// Plotting a print without a click: the setting, and the countdown that leaves time to stop it.
// The plotter can't tell whether paper is in place, so this is off until the user turns it on.
import { create } from 'zustand'

const KEY = 'pp-autoplot'
const DEFAULT_SECONDS = 10
const MAX_SECONDS = 600

interface Settings {
  enabled: boolean
  /** Wait before the pen moves; 0 starts at once. */
  seconds: number
}

interface AutoPlotStore extends Settings {
  /** The running countdown, or null. */
  pending: { name: string; secondsLeft: number; estimateMs: number | null } | null
  /** Waiting for the user to change the paper, or null. */
  sheet: { page: number; of: number } | null
  setEnabled: (enabled: boolean) => void
  setSeconds: (seconds: number) => void
  /** Resolves true when the time is up or on Now, false on Cancel. */
  countDown: (name: string, estimateMs: number | null) => Promise<boolean>
  askForSheet: (page: number, of: number) => Promise<boolean>
  /** Answer whichever question is open: go (true) or stop (false). */
  decide: (go: boolean) => void
}

const validSeconds = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const clampSeconds = (n: number) => Math.min(MAX_SECONDS, Math.max(0, Math.round(n)))

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      enabled: saved.enabled === true,
      seconds: validSeconds(saved.seconds) ? clampSeconds(saved.seconds) : DEFAULT_SECONDS,
    }
  } catch {
    return { enabled: false, seconds: DEFAULT_SECONDS }
  }
}

function save({ enabled, seconds }: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ enabled, seconds }))
  } catch {
    // Storage full or blocked: the setting lasts until the tab closes.
  }
}

// Another tab changed the setting: a print may arrive here next.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) useAutoPlot.setState(load())
  })

let answer: ((go: boolean) => void) | null = null

export const useAutoPlot = create<AutoPlotStore>((set, get) => ({
  ...load(),
  pending: null,
  sheet: null,

  setEnabled: (enabled) => {
    set({ enabled })
    save(get())
  },
  setSeconds: (seconds) => {
    if (!validSeconds(seconds)) return
    set({ seconds: clampSeconds(seconds) })
    save(get())
  },

  countDown: (name, estimateMs) => {
    const { seconds } = get()
    if (seconds === 0) return Promise.resolve(true)
    // By the clock, not by counting ticks: browsers slow timers down in background tabs.
    const end = Date.now() + seconds * 1000
    set({ pending: { name, secondsLeft: seconds, estimateMs } })
    return new Promise((resolve) => {
      const timer = setInterval(() => {
        const left = end - Date.now()
        if (left <= 0) get().decide(true)
        else set({ pending: { name, secondsLeft: Math.ceil(left / 1000), estimateMs } })
      }, 100)
      answer = (go) => {
        clearInterval(timer)
        set({ pending: null })
        resolve(go)
      }
    })
  },

  askForSheet: (page, of) => {
    set({ sheet: { page, of } })
    return new Promise((resolve) => {
      answer = (go) => {
        set({ sheet: null })
        resolve(go)
      }
    })
  },

  decide: (go) => {
    const a = answer
    answer = null
    a?.(go)
  },
}))
