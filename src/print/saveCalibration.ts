// Keeping a calibration for this page and for the next prints. A print takes the saved profile that has
// the plotter's name, so that is the one to change, or to add.
import type { GrblProfile } from '../core/types'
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

/** Returns the name of the profile it was saved in. */
export function saveCalibration(change: Partial<Pick<GrblProfile, 'feeds' | 'stretch' | 'lineMm'>>): string {
  const { profile, setProfile } = useDoc.getState()
  const { customProfiles, addProfile, updateProfile } = useLibrary.getState()
  const name = lastPlotter()?.trim() || profile.name
  const same = (s: string) => s.trim().toLowerCase() === name.toLowerCase()
  const saved =
    customProfiles.find((p) => p.id === profile.id) ??
    customProfiles.filter((p) => p.kind === profile.kind && same(p.name)).at(-1)
  if (saved) updateProfile(saved.id, { ...saved, ...change } as GrblProfile)
  const kept = saved ?? addProfile({ ...profile, ...change } as GrblProfile, name)
  setProfile({ ...change, id: kept.id, name: kept.name })
  if (change.lineMm) respaceFills()
  return kept.name
}
