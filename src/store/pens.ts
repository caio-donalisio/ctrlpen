// The pens for colour pages: where they come from and how many. Kept for the next prints, and
// applied to the open page.
import { create } from 'zustand'
import { assignPens, penChoices, type SetPen } from '../print/inks'
import type { DocElement, MachineProfile, Pen } from '../core/types'
import { useDoc } from './document'
import { useFills } from './fills'
import { withOwnPens } from './library'

const KEY = 'pp-pens'

const pick = (...pens: [string, string][]): SetPen[] => pens.map(([name, color]) => ({ name, color }))
const FOUR = pick(['Black', '#1a1a1a'], ['Blue', '#1f3fae'], ['Red', '#c8202f'], ['Green', '#0f7a3d'])
const EIGHT = [...FOUR, ...pick(['Orange', '#f58220'], ['Yellow', '#f7d917'], ['Purple', '#7a2aa8'], ['Brown', '#7b4a21'])]
const TWELVE = [
  ...EIGHT,
  ...pick(['Pink', '#ec3f96'], ['Light blue', '#33a1e0'], ['Light green', '#7ac943'], ['Turquoise', '#12a5a5']),
]

export type PenSource = 'page' | 'four' | 'eight' | 'twelve' | 'mine'
export const PEN_SOURCES: Record<PenSource, string> = {
  page: 'Match the page',
  four: '4-color pen',
  eight: '8 markers',
  twelve: '12 markers',
  mine: 'My pens',
}

interface Settings {
  source: PenSource
  /** The most pens to use; a page with fewer colours uses fewer. */
  count: number
  mine: SetPen[]
}

const DEFAULTS: Settings = { source: 'page', count: 1, mine: FOUR }

function load(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
    const mine = Array.isArray(saved.mine)
      ? saved.mine.filter((p: SetPen) => typeof p?.name === 'string' && /^#[0-9a-f]{6}$/i.test(p.color))
      : []
    return {
      source: Object.hasOwn(PEN_SOURCES, saved.source) ? saved.source : DEFAULTS.source,
      count: Number.isInteger(saved.count) && saved.count > 0 ? saved.count : DEFAULTS.count,
      mine: mine.length ? mine : DEFAULTS.mine,
    }
  } catch {
    return DEFAULTS
  }
}

const setOf = ({ source, mine }: Settings): SetPen[] | undefined =>
  ({ page: undefined, four: FOUR, eight: EIGHT, twelve: TWELVE, mine })[source]

/** The suggestions for a page, one per number of pens. */
export const choicesFor = (elements: DocElement[], settings: Settings): Pen[][] => penChoices(elements, setOf(settings))

/** The pens a page would get with these settings. */
export function pensFor(elements: DocElement[], settings: Settings): Pen[] {
  const choices = choicesFor(elements, settings)
  return choices[Math.min(settings.count, choices.length) - 1]
}

/** A page and its machine profile with these pens. With a single one, that is the machine's own. */
function withPens(elements: DocElement[], profile: MachineProfile, pens: Pen[]) {
  const own = withOwnPens(profile)
  return pens.length > 1
    ? { elements: assignPens(elements, pens, useFills.getState().style), profile: { ...own, pens } }
    : { elements: assignPens(elements, own.pens.slice(0, 1), useFills.getState().style), profile: own }
}

/** A page that has just been printed, with the pens chosen last time. */
export function pageWithPens(elements: DocElement[], profile: MachineProfile) {
  const pens = pensFor(elements, usePens.getState())
  return pens.length > 1 ? withPens(elements, profile, pens) : { elements, profile }
}

interface PenStore extends Settings {
  change: (patch: Partial<Settings>) => void
}

export const usePens = create<PenStore>((set, get) => ({
  ...load(),
  change: (patch) => {
    set(patch)
    const { source, count, mine } = get()
    const settings = { source, count, mine }
    try {
      localStorage.setItem(KEY, JSON.stringify(settings))
    } catch {
      // Storage full or blocked: the choice lasts until the tab closes.
    }
    useDoc.setState((s) => withPens(s.elements, s.profile, pensFor(s.elements, settings)))
  },
}))

// Another tab changed it: a print may arrive here next.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) usePens.setState(load())
  })
