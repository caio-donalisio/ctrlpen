// The look is chosen on import and applied to <html>, so each case loads the module afresh.
import { beforeEach, describe, expect, it, vi } from 'vitest'

let classes: Set<string>
let saved: Map<string, string>
let osDark: boolean

beforeEach(() => {
  vi.resetModules()
  classes = new Set()
  saved = new Map()
  osDark = false
  vi.stubGlobal('document', {
    documentElement: {
      style: {},
      classList: { toggle: (c: string, on: boolean) => void (on ? classes.add(c) : classes.delete(c)) },
    },
  })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
  })
  vi.stubGlobal('window', { addEventListener: () => {} })
  vi.stubGlobal('matchMedia', () => ({ matches: osDark, addEventListener: () => {} }))
})

const load = async () => (await import('./theme')).useTheme.getState()

describe('theme', () => {
  it('starts as Windows 95 when nothing was chosen', async () => {
    expect((await load()).theme).toBe('win95')
  })

  it('keeps a look chosen before', async () => {
    saved.set('kg-theme', 'dark')
    expect((await load()).theme).toBe('dark')
  })

  it('falls back to Windows 95 when the saved value is unknown', async () => {
    saved.set('kg-theme', 'geocities')
    expect((await load()).theme).toBe('win95')
  })

  it('never mixes Windows 95 with dark, even on a dark system', async () => {
    osDark = true
    const { setTheme } = await load()
    setTheme('system')
    expect([...classes]).toEqual(['dark'])
    setTheme('win95')
    expect([...classes]).toEqual(['win95'])
    expect(saved.get('kg-theme')).toBe('win95')
  })
})
