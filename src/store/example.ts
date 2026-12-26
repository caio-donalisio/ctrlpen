// The page a visitor sees at `?example`: a finished drawing to edit and preview, for people who come
// to the hosted app without a plotter. It opens as a document of its own, next to whatever the
// browser already has. If it can't be opened, the page they were on stays.
import { importDocumentContainer } from '../output/documentContainer'
import { useDoc } from './document'
import { useDocuments } from './documents'

/** The name inside public/example.kgz. */
export const EXAMPLE_NAME = 'Hello, paper'

export function shouldOpenExample(search: string): boolean {
  const params = new URLSearchParams(search)
  return params.has('example') && !params.has('print')
}

/** Open the example if the page's query string asks for it. Never throws. */
export async function openExample(search: string): Promise<void> {
  if (!shouldOpenExample(search)) return
  try {
    // Opening it saves it, so a second visit finds the visitor's copy, with their changes.
    const { index, openDocument } = useDocuments.getState()
    const saved = index.find((m) => m.name === EXAMPLE_NAME)
    if (saved) {
      openDocument(saved.id)
      if (useDocuments.getState().activeId === saved.id) return
    }
    const before = useDoc.getState().elements
    const res = await fetch(`${import.meta.env.BASE_URL}example.kgz`)
    if (!res.ok) throw new Error(`example.kgz: ${res.status}`)
    const file = await res.blob()
    // They may have started drawing meanwhile.
    if (useDoc.getState().elements !== before) return
    const result = await importDocumentContainer(file)
    if (result.status !== 'ok') throw new Error(result.message)
  } catch (e) {
    console.warn('[example] could not open', e)
  }
}
