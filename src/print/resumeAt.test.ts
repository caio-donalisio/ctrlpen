import { beforeEach, describe, expect, it, vi } from 'vitest'
import { planGrblTape } from '../core/pipeline/grblTape'
import type { Geometry } from '../core/types'
import { AX4 } from '../store/profiles'
import { progressOf, tapeSignature } from './resume'

const lines: Geometry = [{ points: [{ x: 0, y: 0 }, { x: 90, y: 0 }], pen: 0, reversible: false }]
const tape = planGrblTape(lines, AX4)
const exit = vi.fn()
vi.mock('../core/pipeline', () => ({ runPipeline: async () => ({ kind: 'grbl', tape }) }))
vi.mock('../store/document', () => ({ useDoc: { getState: () => ({ elements: [], profile: AX4, fiducial: null }) } }))
vi.mock('../store/documents', () => ({ useDocuments: { getState: () => ({ activeId: 'doc' }) } }))
vi.mock('../store/preview', () => ({ usePreview: { getState: () => ({ exit }) } }))

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
  })
})

describe('resumeAt', () => {
  it('makes the chosen point the one Resume goes on from', async () => {
    const { resumeAt } = await import('./resumeAt')
    await resumeAt(40)
    expect(progressOf('doc')).toEqual({ dist: 40, total: tape.totalDist, signature: tapeSignature(tape) })
    expect(exit).toHaveBeenCalled()
  })
})
