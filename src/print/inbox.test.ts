import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '../elements/shapes'
import '../elements/text'
import '../elements/group'
import { exportDocumentContainer } from '../output/container'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { useLibrary } from '../store/library'
import { AX4 } from '../store/profiles'
import { documentFile, loadStoredDoc, type DocSnapshot, type StoredDoc } from '../store/persistence/schema'
import { useToast } from '../store/toast'
import { useFills } from '../store/fills'
import { DEFAULT_FILL } from './fills'
import { nextPageOf } from './paper'
import { useArriving } from '../store/arriving'
import { choosePrintProfile, fitPageToBed, openPrintJob } from './inbox'

const JOB = '20261224-101500-abc123'
const A4 = { widthMm: 210, heightMm: 297 }

function storedPage(name = 'Page'): StoredDoc {
  const loaded = loadStoredDoc({
    name,
    elements: [
      { id: 't', type: 'text', params: { text: name }, parent: 'g' },
      { id: 'g', type: 'group', name: 'Page', params: {} },
    ],
  })
  if (loaded.status !== 'ok') throw new Error('fixture failed to load')
  return loaded.value
}
const docWithPageGroup = (): DocSnapshot => storedPage()

describe('fitPageToBed', () => {
  const place = (page: typeof A4, bed: { width: number; height: number }, origin: 'top-left' | 'bottom-left') =>
    fitPageToBed(docWithPageGroup(), page, { bed, origin }).elements.at(-1)!.transform
  const landscape = { widthMm: 297, heightMm: 210 }

  it('rotates a portrait page onto a landscape bed', () => {
    expect(place(A4, { width: 300, height: 210 }, 'bottom-left')).toMatchObject({ x: 297, y: 0, rotation: 90 })
  })
  it('leaves a page that already fits', () => {
    expect(place(landscape, { width: 300, height: 210 }, 'bottom-left')).toMatchObject({ x: 0, y: 0, rotation: 0 })
  })
  it('puts the page in the corner where the pen starts on a larger bed', () => {
    const bed = { width: 430, height: 297 }
    expect(place(landscape, bed, 'bottom-left')).toMatchObject({ x: 0, y: 87, rotation: 0 })
    expect(place(landscape, bed, 'top-left')).toMatchObject({ x: 0, y: 0, rotation: 0 })
  })
  it('ignores the hair by which printed A4 pages are oversize', () => {
    const windowsA4 = { widthMm: 297.02, heightMm: 210.02 }
    expect(place(windowsA4, { width: 297, height: 210 }, 'top-left')).toMatchObject({ x: 0, y: 0, rotation: 0 })
  })
  it('does not move the members, only the page', () => {
    const out = fitPageToBed(docWithPageGroup(), A4, AX4)
    expect(out.elements[0].transform).toMatchObject({ x: 0, y: 0, rotation: 0 })
  })
})

describe('choosePrintProfile', () => {
  it('gives each plotter its own saved profile, else its preset', () => {
    const mine = { ...structuredClone(AX4), id: 'c1', name: 'AX4 Plotter' }
    const other = { ...structuredClone(AX4), id: 'c2', name: 'Studio Plotter' }
    const saved = [mine, other]
    expect(choosePrintProfile(saved, { name: 'AX4 Plotter', preset: 'ax4' })!.id).toBe('c1')
    expect(choosePrintProfile(saved, { name: ' studio plotter', preset: 'ax4' })!.id).toBe('c2')
    expect(choosePrintProfile([], { name: 'Big One', preset: 'axidraw-v3-a3' })!.kind).toBe('axidraw')
    expect(choosePrintProfile([], { name: 'X', preset: 'nope' })).toBeNull()
  })
})

describe('AX4 preset', () => {
  it('lifts the pen with a lower servo value than it draws with', () => {
    const pen = AX4.pen as { upS: number; downS: number }
    expect(pen.upS).toBeLessThan(pen.downS)
  })
})

describe('openPrintJob', () => {
  const imported: string[] = []
  const messages = () => useToast.getState().toasts.map((t) => t.message)

  function serve(job: object, pages: Record<string, Blob> = {}) {
    const fetchMock = vi.fn(async (url: string) => {
      const file = url.split('/').at(-1)!
      if (file === 'job.json') return new Response(JSON.stringify(job))
      return pages[file] ? new Response(await pages[file].arrayBuffer()) : new Response('', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }
  const plotter = { id: 'ax4', name: 'AX4 Plotter', preset: 'ax4' }
  const page = (n: number) => ({ file: `page-${n}.kgz`, ...A4 })
  const kgz = (name: string) => exportDocumentContainer(documentFile(storedPage(name)), [])

  beforeEach(() => {
    imported.length = 0
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    })
    useToast.setState({ toasts: [] })
    useLibrary.setState({ customProfiles: [] })
    vi.spyOn(useDocuments.getState(), 'loadImported').mockImplementation((name, snapshot) => {
      imported.push(name)
      useDocuments.setState({ activeId: `id ${name}` })
      useDoc.getState().loadDocument(snapshot)
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does nothing without a valid job id', async () => {
    const f = serve({})
    for (const search of ['', '?x=1', '?print=../../secret', '?print=']) await openPrintJob(search)
    expect(f).not.toHaveBeenCalled()
  })

  it('imports every page, leaving page 1 open with the plotter profile', async () => {
    const f = serve(
      { name: 'Doc', plotter, pages: [page(1), page(2)], warnings: [] },
      { 'page-1.kgz': await kgz('Doc (1)'), 'page-2.kgz': await kgz('Doc (2)') },
    )
    await openPrintJob(`?print=${JOB}`)
    expect(f).toHaveBeenCalledWith(`/print-jobs/${JOB}/job.json`)
    expect(imported).toEqual(['Doc (2)', 'Doc (1)'])
    expect(useDoc.getState().profile.id).toBe('ax4')
    expect(useDoc.getState().elements.at(-1)!.transform.rotation).toBe(90)
    expect(messages().join()).toContain('AX4 Plotter')
    expect(nextPageOf('id Doc (1)')).toEqual({ docId: 'id Doc (2)', page: 2, of: 2 })
    expect(nextPageOf('id Doc (2)')).toBeNull()
  })

  it('opens a print in the fill style chosen before', async () => {
    const stored = storedPage('Doc')
    stored.elements.unshift({
      ...stored.elements[0],
      id: 'area',
      type: 'path',
      params: { contours: [], hatch: { pattern: 'lines', spacing: 0.6, angle: 45, stroke: false } },
    })
    serve({ name: 'Doc', plotter, pages: [page(1)], warnings: [] }, { 'page-1.kgz': await exportDocumentContainer(documentFile(stored), []) })
    useFills.setState({ style: { ...DEFAULT_FILL, pattern: 'cross' } })
    await openPrintJob(`?print=${JOB}`)
    useFills.setState({ style: DEFAULT_FILL })
    expect(useDoc.getState().elements[0].params).toMatchObject({ hatch: { pattern: 'cross', spacing: 0.6 } })
  })

  it('shows what was not converted', async () => {
    serve({ name: 'Doc', plotter, pages: [page(1)], warnings: ['White text was left out on page 1'] }, { 'page-1.kgz': await kgz('Doc') })
    await openPrintJob(`?print=${JOB}`)
    expect(messages()).toContain('White text was left out on page 1')
  })

  it('warns when no profile matches, and keeps the current one', async () => {
    const before = useDoc.getState().profile.id
    serve({ name: 'Doc', plotter: { ...plotter, name: 'Big', preset: 'nope' }, pages: [page(1)], warnings: [] }, { 'page-1.kgz': await kgz('Doc') })
    await openPrintJob(`?print=${JOB}`)
    expect(messages().join()).toContain('No machine profile found for Big')
    expect(useDoc.getState().profile.id).toBe(before)
  })

  it('warns when the page is larger than the bed', async () => {
    serve({ name: 'Doc', plotter, pages: [{ file: 'page-1.kgz', widthMm: 420, heightMm: 297 }], warnings: [] }, { 'page-1.kgz': await kgz('Doc') })
    await openPrintJob(`?print=${JOB}`)
    expect(messages().join()).toContain('larger than the plotter bed')
  })

  it('shows how far the conversion is, then opens the print', async () => {
    const f = serve({ name: 'Doc', plotter, pages: [page(1)], warnings: [] }, { 'page-1.kgz': await kgz('Doc') })
    const seen: unknown[] = []
    const stop = useArriving.subscribe((s) => seen.push(s.print))
    for (const at of [{ page: 0, pages: 0 }, { page: 2, pages: 4 }])
      f.mockImplementationOnce(async () => new Response(JSON.stringify(at), { status: 202 }))
    await openPrintJob(`?print=${JOB}`)
    stop()
    expect(seen).toEqual([{ page: 0, pages: 0 }, { page: 2, pages: 4 }, null])
    expect(imported).toEqual(['Doc'])
  })

  it('reports a job that cannot be fetched or read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    await openPrintJob(`?print=${JOB}`)
    expect(imported).toEqual([])
    expect(useToast.getState().toasts.map((t) => t.kind)).toEqual(['error'])
  })
})
