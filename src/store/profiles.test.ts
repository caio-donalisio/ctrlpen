import { describe, expect, it } from 'vitest'
import { AX4, changedSettings } from './profiles'

describe('changedSettings', () => {
  it('is empty when nothing really changed', () => {
    expect(changedSettings(AX4, structuredClone(AX4))).toEqual({})
  })

  it('holds only what was changed, so the rest of the open profile is left alone', () => {
    const draft = { ...structuredClone(AX4), bed: { width: 420, height: 297 } }
    expect(changedSettings(AX4, draft)).toEqual({ bed: { width: 420, height: 297 } })
  })
})
