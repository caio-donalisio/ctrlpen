// The page a visitor sees at `?example`: a finished drawing to edit and preview, for people who come
// to the hosted app without a plotter. Only in a browser with no work in it, so it never gets between
// someone and their own pages. If it can't be opened, the blank page stays.
import { importDocumentContainer } from '../output/documentContainer'
import { useDoc } from './document'
import { useDocuments } from './documents'

export function shouldOpenExample(search: string, savedDocuments: number, elements: number): boolean {
  const params = new URLSearchParams(search)
  return params.has('example') && !params.has('print') && savedDocuments === 0 && elements === 0
}

const wanted = (search: string) =>
  shouldOpenExample(search, useDocuments.getState().index.length, useDoc.getState().elements.length)

/** Open the example if the page's query string asks for it. Never throws. */
export async function openExample(search: string): Promise<void> {
  if (!wanted(search)) return
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}example.kgz`)
    if (!res.ok) throw new Error(`example.kgz: ${res.status}`)
    const file = await res.blob()
    // Again: they may have started drawing meanwhile.
    if (!wanted(search)) return
    const result = await importDocumentContainer(file)
    if (result.status !== 'ok') throw new Error(result.message)
  } catch (e) {
    console.warn('[example] could not open', e)
  }
}
