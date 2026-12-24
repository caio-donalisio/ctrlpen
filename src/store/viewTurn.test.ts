import { beforeEach, expect, it, vi } from 'vitest'

let saved: Map<string, string>
beforeEach(() => {
  vi.resetModules()
  saved = new Map()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) })
})
const load = async () => (await import('./viewTurn')).useViewTurn

it('goes round to the left in quarter turns, and is remembered', async () => {
  const store = await load()
  const seen = [store.getState().turn]
  for (let i = 0; i < 4; i++) {
    store.getState().turnLeft()
    seen.push(store.getState().turn)
  }
  expect(seen).toEqual([0, 270, 180, 90, 0])
  store.getState().turnLeft()
  vi.resetModules()
  expect((await load()).getState().turn).toBe(270)
})

it('starts straight if what was saved makes no sense', async () => {
  saved.set('pp-view-turn', '45')
  expect((await load()).getState().turn).toBe(0)
})
