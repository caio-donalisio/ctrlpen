import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../../elements/shapes'
import { AX4 } from '../profiles'
import { CURRENT_DOC_SCHEMA, type StoredDoc } from './schema'
import { docKey, docPayload, packDocs, readDoc, readIndex, writeDocRaw, writeIndex } from './storage'

/** What browsers allow: about five million characters for everything together. */
const LIMIT = 5 * 1024 * 1024
let data: Map<string, string>
const used = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0)

beforeEach(() => {
  data = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (data.get(k)?.length ?? 0) + v.length > LIMIT) throw new DOMException('full', 'QuotaExceededError')
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A page of traced sheet music, close to a megabyte. */
const page = (id: string, seed: number): StoredDoc => {
  let n = seed
  const next = () => (n = (n * 16807) % 2147483647) / 2147483647
  const node = () => ({ x: +(next() * 210).toFixed(3), y: +(next() * 297).toFixed(3), hinX: 0, hinY: 0, houtX: 0, houtY: 0 })
  const contours = Array.from({ length: 1700 }, () => ({ closed: false, nodes: Array.from({ length: 7 }, node) }))
  return {
    schemaVersion: CURRENT_DOC_SCHEMA, id, name: `Música ♪ ${id}`, updatedAt: 1, profile: AX4, selectedIds: [], fiducial: null,
    elements: [{ id: `e${id}`, type: 'path', pen: 0, transform: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, params: { contours } }],
  } as unknown as StoredDoc
}

const contours = (doc: StoredDoc | null) => (doc?.elements[0].params as { contours: unknown }).contours

it('keeps several prints of a long document', () => {
  expect(docPayload(page('a', 1)).length).toBeGreaterThan(700_000)
  for (let i = 0; i < 16; i++) expect(writeDocRaw(`p${i}`, docPayload(page(`p${i}`, i + 1)))).toBe(true)
  for (const i of [0, 7, 15]) {
    const doc = readDoc(`p${i}`)
    expect(doc?.name).toBe(`Música ♪ p${i}`)
    expect(contours(doc)).toEqual(contours(page(`p${i}`, i + 1)))
  }
})

it('says so when a page could not be kept', () => {
  data.set('other', 'x'.repeat(LIMIT - 1000))
  expect(writeDocRaw('a', docPayload(page('a', 1)))).toBe(false)
})

it('makes room among pages saved by earlier versions', () => {
  for (const id of ['a', 'b', 'c', 'd', 'e']) data.set(docKey(id), docPayload(page(id, 3)))
  writeIndex(['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id, updatedAt: 1 })))
  const before = used()
  packDocs()
  expect(used()).toBeLessThan(before * 0.6)
  expect(contours(readDoc('c'))).toEqual(contours(page('c', 3)))
})

it('drops entries whose page was never saved from the list', () => {
  data.set(docKey('a'), docPayload(page('a', 1)))
  writeIndex([{ id: 'a', name: 'A', updatedAt: 1 }, { id: 'lost', name: 'Lost', updatedAt: 1 }])
  packDocs()
  expect(readIndex().map((d) => d.id)).toEqual(['a'])
})

it('reads damaged data as nothing', () => {
  data.set(docKey('a'), 'z1:40:garbage')
  expect(readDoc('a')).toBeNull()
})
