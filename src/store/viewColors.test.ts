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
const load = async () => (await import('./viewColors')).useViewColors

describe('useViewColors', () => {
  it('remembers the colours for the next tab', async () => {
    ;(await load()).getState().change({ paper: '#f4e4c1' })
    vi.resetModules()
    const { paper, background } = (await load()).getState()
    expect([paper, background]).toEqual(['#f4e4c1', '#008080'])
  })

  it('ignores saved values that are not colours', async () => {
    saved.set('pp-view-colors', '{"paper":"url(x)","background":7}')
    const { paper, background } = (await load()).getState()
    expect([paper, background]).toEqual(['#ffffff', '#008080'])
  })
})
