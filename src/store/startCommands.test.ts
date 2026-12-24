import { describe, expect, it } from 'vitest'
import { AX4, GENERIC_A4 } from './profiles'
import { withKnownCommands } from './startCommands'

describe('withKnownCommands', () => {
  it("drops commands from someone else's file, and says so", () => {
    const theirs = { ...AX4, preamble: '$X\nG0 X999', postamble: 'M3 S999', pause: 'G0 Y999' }
    const { profile, dropped } = withKnownCommands(theirs, [])
    expect(dropped).toBe(true)
    expect(profile).toEqual(AX4)
  })

  it('keeps the commands of a preset and of a profile saved here', () => {
    expect(withKnownCommands(GENERIC_A4, [])).toEqual({ profile: GENERIC_A4, dropped: false })
    const mine = { ...AX4, id: 'mine', preamble: '$X' }
    expect(withKnownCommands({ ...mine, name: 'Renamed' }, [mine])).toEqual({ profile: { ...mine, name: 'Renamed' }, dropped: false })
  })

  it("does not take a saved profile's commands for another kind of machine", () => {
    const mine = { ...GENERIC_A4, preamble: 'G28 W' }
    expect(withKnownCommands({ ...AX4, preamble: 'G28 W' }, [mine]).dropped).toBe(true)
  })
})
