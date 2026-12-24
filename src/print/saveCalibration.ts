// Keeping a calibration for this page and for the next prints. A print takes the saved profile that has
// the plotter's name, so that is the one to change, or to add.
import type { GrblProfile, MachineProfile } from '../core/types'
import { useDoc } from '../store/document'
import { respaceFills } from '../store/fills'
import { useLibrary } from '../store/library'

const KEY = 'pp-plotter'

/** The Windows printer the last print was sent to. */
export function rememberPlotter(name: string): void {
  try {
    localStorage.setItem(KEY, name)
  } catch {
    // Storage full or blocked: the profile keeps the machine's own name.
  }
}

function lastPlotter(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

type Change = Partial<Pick<GrblProfile, 'feeds' | 'stretch' | 'lineMm'>> & {
  waits?: { raiseMs: number; lowerMs: number }
}

/** Returns the name of the profile it was saved in. */
export function saveCalibration({ waits, ...change }: Change): string {
  // The rest of the pen's settings stay as each profile has them.
  const changed = <T extends MachineProfile>(p: T): T =>
    ({ ...p, ...change, ...(waits && p.kind === 'grbl' ? { pen: { ...p.pen, ...waits } } : {}) }) as T
  const { profile, setProfile } = useDoc.getState()
  const { customProfiles, addProfile, updateProfile } = useLibrary.getState()
  const name = lastPlotter()?.trim() || profile.name
  const same = (s: string) => s.trim().toLowerCase() === name.toLowerCase()
  const saved =
    customProfiles.find((p) => p.id === profile.id) ??
    customProfiles.filter((p) => p.kind === profile.kind && same(p.name)).at(-1)
  if (saved) updateProfile(saved.id, changed(saved))
  const kept = saved ?? addProfile(changed(profile), name)
  setProfile({ ...changed(profile), id: kept.id, name: kept.name })
  if (change.lineMm) respaceFills()
  return kept.name
}
