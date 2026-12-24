import { beforeEach, describe, expect, it, vi } from 'vitest'

let saved: Map<string, string>
beforeEach(() => {
  vi.resetModules()
  saved = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
  })
})
const load = async () => ({ ...(await import('./fills')), ...(await import('./document')) })

describe('useFills', () => {
  it('changes the open page and remembers the choice for the next tab', async () => {
    const { useFills, useDoc } = await load()
    const id = useDoc.getState().addElement('rect', { w: 10, h: 10, r: 0, hatch: { pattern: 'lines', spacing: 0.6, angle: 45, stroke: false } })
    useFills.getState().change({ pattern: 'stipple' })
    const el = useDoc.getState().elements.find((e) => e.id === id)!
    expect((el.params as { hatch: { pattern: string } }).hatch.pattern).toBe('stipple')
    vi.resetModules()
    expect((await load()).useFills.getState().style.pattern).toBe('stipple')
  })

  it('starts from the default when what was saved makes no sense', async () => {
    saved.set('pp-fills', '{"pattern":"glitter","darkness":0,"angle":"up"}')
    const { style } = (await load()).useFills.getState()
    expect(style).toEqual({ pattern: 'lines', angle: 45, darkness: 25, outline: false })
  })
})
