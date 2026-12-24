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
const load = async () => {
  await import('../elements/text')
  return { ...(await import('./pens')), ...(await import('./document')), ...(await import('./library')) }
}

async function colorPage() {
  const m = await load()
  const text = (ink: string) => {
    const id = m.useDoc.getState().addElement('text', { text: 'words', size: 5 })
    m.useDoc.setState((s) => ({ elements: s.elements.map((e) => (e.id === id ? { ...e, ink } : e)) }))
  }
  text('#000000')
  text('#cc0000')
  return m
}

describe('usePens', () => {
  it('splits the open page, remembers the choice, and goes back to one pen', async () => {
    const { usePens, useDoc } = await colorPage()
    const own = useDoc.getState().profile.pens
    usePens.getState().change({ count: 2 })
    expect(useDoc.getState().profile.pens.map((p) => p.name)).toEqual(['Red', 'Black'])
    expect(useDoc.getState().elements.map((e) => e.pen)).toEqual([1, 0])
    expect(JSON.parse(saved.get('pp-pens')!).count).toBe(2)
    usePens.getState().change({ count: 1 })
    expect(useDoc.getState().profile.pens).toEqual(own)
    expect(new Set(useDoc.getState().elements.map((e) => e.pen))).toEqual(new Set([own[0].id]))
  })

  it("keeps a page's pens out of the machine's saved profile", async () => {
    const { usePens, useDoc, useLibrary } = await colorPage()
    const own = useDoc.getState().profile.pens
    usePens.getState().change({ count: 2 })
    expect(useLibrary.getState().addProfile(useDoc.getState().profile, 'Mine').pens).toEqual(own)
    useDoc.getState().setProfile({ name: 'x' })
    expect(JSON.parse(saved.get('kg-default-profile')!).pens).toEqual(own)
  })

  it('keeps the colours apart when the plotter is changed', async () => {
    const { usePens, useDoc } = await colorPage()
    usePens.getState().change({ count: 2 })
    useDoc.getState().selectProfile('ax4')
    expect(useDoc.getState().profile.pens).toHaveLength(2)
  })

  it('leaves pens the user set up alone when a one-pen print arrives', async () => {
    const { pageWithPens, useDoc } = await colorPage()
    const { elements, profile } = useDoc.getState()
    const mine = { ...profile, pens: [{ id: 0, name: 'A', color: '#1a1a1a' }, { id: 1, name: 'B', color: '#ff0000' }] }
    expect(pageWithPens(elements, mine)).toEqual({ elements, profile: mine })
  })

  it('falls back to the defaults when what was saved makes no sense', async () => {
    saved.set('pp-pens', '{"source":"rainbow","count":-1,"mine":[{"name":1}]}')
    const { source, count, mine } = (await load()).usePens.getState()
    expect([source, count, mine.length]).toEqual(['page', 1, 4])
  })
})
