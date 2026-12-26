import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../elements/text'
import { exportDocumentContainer, parseDocumentContainer } from '../output/container'
import { useDoc } from './document'
import { useDocuments } from './documents'
import { EXAMPLE_NAME, openExample, shouldOpenExample } from './example'
import { documentFile, loadStoredDoc } from './persistence/schema'

// The browser-only half of opening a document (tab storage, undo history) is not here to run.
beforeEach(() => {
  useDocuments.setState({ index: [] })
  useDoc.setState({ elements: [] })
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  })
  vi.spyOn(useDocuments.getState(), 'loadImported').mockImplementation((name, snapshot) => {
    useDocuments.setState({ activeId: `id ${name}`, activeName: name })
    useDoc.setState({ elements: snapshot.elements })
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('opens only when asked', () => {
  expect(shouldOpenExample('?example')).toBe(true)
  expect(shouldOpenExample('')).toBe(false)
  expect(shouldOpenExample('?example&print=20261225-101010-abcdef')).toBe(false)
})

it('knows the name of the example it ships', async () => {
  const file = await parseDocumentContainer(new Blob([readFileSync('public/example.kgz')]))
  expect(file.status === 'ok' && file.value.name).toBe(EXAMPLE_NAME)
})

it('leaves the blank page when the file does not load', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const before = useDocuments.getState().activeId
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  await expect(openExample('?example')).resolves.toBeUndefined()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('gone', { status: 404 })))
  await expect(openExample('?example')).resolves.toBeUndefined()
  expect(useDocuments.getState().activeId).toBe(before)
})

async function exampleFile(): Promise<Response> {
  const doc = loadStoredDoc({ name: 'Hello', elements: [{ id: 't', type: 'text', params: { text: 'Hello' } }] })
  if (doc.status !== 'ok') throw new Error('fixture failed to load')
  return new Response(await exportDocumentContainer(documentFile(doc.value), []))
}

it('keeps what was drawn while the file was loading', async () => {
  const file = await exampleFile()
  const before = useDocuments.getState().activeId
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      useDoc.getState().addElement('text', { text: 'mine' })
      return file
    }),
  )
  await openExample('?example')
  expect(useDocuments.getState().activeId).toBe(before)
  expect(useDoc.getState().elements).toHaveLength(1)
  useDoc.setState({ elements: [] })
})

it('opens the example as a document of its own', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(await exampleFile()))
  await openExample('?example')
  expect(useDocuments.getState().activeName).toBe('Hello')
  expect(useDoc.getState().elements).toHaveLength(1)
})

const meta = (id: string, name: string) => ({ id, name, updatedAt: 1 })

it('opens in a browser that has other pages, next to them', async () => {
  useDocuments.setState({ index: [meta('mine', 'My page')], activeId: 'mine', activeName: 'My page' })
  useDoc.getState().addElement('text', { text: 'mine' })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(await exampleFile()))
  await openExample('?example')
  expect(useDocuments.getState().activeName).toBe('Hello')
  expect(useDocuments.getState().index).toContainEqual(meta('mine', 'My page'))
})

it('goes back to the copy already saved instead of adding another', async () => {
  useDocuments.setState({ index: [meta('mine', 'My page'), meta('saved', EXAMPLE_NAME)], activeId: 'blank' })
  const open = vi
    .spyOn(useDocuments.getState(), 'openDocument')
    .mockImplementation((id) => useDocuments.setState({ activeId: id }))
  const fetched = vi.fn()
  vi.stubGlobal('fetch', fetched)
  await openExample('?example')
  expect(open).toHaveBeenCalledWith('saved')
  expect(fetched).not.toHaveBeenCalled()
})

it('gets a new copy when the saved one cannot be read', async () => {
  useDocuments.setState({ index: [meta('gone', EXAMPLE_NAME)], activeId: 'blank' })
  vi.spyOn(useDocuments.getState(), 'openDocument').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(await exampleFile()))
  await openExample('?example')
  expect(useDocuments.getState().activeName).toBe('Hello')
})
