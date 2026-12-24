// Laying one page of a print over another, on the same sheet. The other page comes as a group of
// copies marked with the document it is from, so it can be hidden, cropped or edited like anything
// else, and taken off again.
import { IDENTITY_TRANSFORM, type DocElement, type MachineProfile, type Pen } from '../core/types'
import type { GroupParams } from '../elements/group'
import { cloneElementList } from '../store/document'
import { luminance } from './inks'

const layerOf = (el: DocElement) => (el.type === 'group' ? (el.params as GroupParams).page : undefined)

/** The documents whose pages lie over this one. */
export const layersOn = (elements: DocElement[]): Set<string> =>
  new Set(elements.flatMap((e) => layerOf(e) ?? []))

/** The elements without the pages laid over them: one of them, or all. */
export function withoutLayer(elements: DocElement[], docId?: string): DocElement[] {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const isLayer = (e: DocElement) => layerOf(e) !== undefined && (!docId || layerOf(e) === docId)
  const inLayer = (e: DocElement | undefined): boolean => !!e && (isLayer(e) || inLayer(byId.get(e.parent ?? '')))
  return elements.filter((e) => !inLayer(e))
}

interface Page {
  id: string
  elements: DocElement[]
  profile: MachineProfile
}

/** This page with a copy of another one over it, and the pens both need. */
export function withLayer(
  elements: DocElement[],
  profile: MachineProfile,
  other: Page,
  name: string,
): { elements: DocElement[]; profile: MachineProfile; layerId: string } {
  const layerId = crypto.randomUUID()
  const { clones } = cloneElementList(withoutLayer(other.elements), 0, 0)

  // The same number can be another colour on the other page.
  const pens: Pen[] = [...profile.pens]
  const penFor = new Map<number, number>()
  for (const id of new Set(clones.map((e) => e.pen))) {
    const pen = other.profile.pens.find((p) => p.id === id)
    if (!pen) continue
    let mine = pens.find((p) => p.color.toLowerCase() === pen.color.toLowerCase())
    if (!mine && clones.some((e) => e.pen === id && e.type !== 'group' && e.type !== 'clip')) {
      mine = { ...pen, id: Math.max(-1, ...pens.map((p) => p.id)) + 1 }
      pens.push(mine)
    }
    if (mine) penFor.set(id, mine.id)
  }
  // Light pens first, so dark ink doesn't smudge into them.
  if (pens.length > profile.pens.length) pens.sort((a, b) => luminance(b.color) - luminance(a.color))

  const copies = clones.map(({ first: _first, ...e }) => ({
    ...e,
    pen: penFor.get(e.pen) ?? profile.pens[0]?.id ?? 0,
    parent: e.parent ?? layerId,
  }))
  const layer: DocElement = {
    id: layerId, type: 'group', name, pen: 0, transform: { ...IDENTITY_TRANSFORM }, params: { page: other.id },
  }
  return {
    elements: [...elements, ...copies, layer],
    profile: pens.length > profile.pens.length ? { ...profile, pens } : profile,
    layerId,
  }
}
