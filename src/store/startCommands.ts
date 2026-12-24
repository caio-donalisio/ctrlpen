// A document carries its machine profile, and with it lines that are sent to the plotter as they
// are. In a file from someone else those could drive the machine anywhere, so an opened file keeps
// them only when they are already known here: from a preset or a saved profile.
import type { MachineProfile } from '../core/types'
import { AX4, AXIDRAW_V3, GENERIC_A4, GRBL_PLOTTER, PROFILE_PRESETS } from './profiles'

const commands = (p: MachineProfile) =>
  p.kind === 'axidraw' ? null : { preamble: p.preamble, postamble: p.postamble, pause: p.pause }

export function withKnownCommands(
  profile: MachineProfile,
  saved: MachineProfile[],
): { profile: MachineProfile; dropped: boolean } {
  const theirs = commands(profile)
  if (!theirs) return { profile, dropped: false }
  const same = (p: MachineProfile) => p.kind === profile.kind && JSON.stringify(commands(p)) === JSON.stringify(theirs)
  if ([...PROFILE_PRESETS, GENERIC_A4, GRBL_PLOTTER, AX4, AXIDRAW_V3, ...saved].some(same)) return { profile, dropped: false }
  const base = commands(profile.kind === 'grbl' ? GRBL_PLOTTER : GENERIC_A4)
  return { profile: { ...profile, ...base } as MachineProfile, dropped: true }
}
