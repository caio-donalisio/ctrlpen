// What an element was like when it first appeared. The first time one of its settings is changed, the
// old value is kept on the element, so all of them can be put back later, also after a reload.
import { composeTransforms, effectiveTransform, invertTransform } from '../core/pipeline/place'
import { IDENTITY_TRANSFORM, type DocElement, type FirstState, type PenId, type Transform } from '../core/types'
import { sanitizeParams } from '../elements/registry'

const OPTIONAL = ['name', 'dash', 'effects', 'pressure'] as const

type Params = Record<string, unknown>
const paramsOf = (el: DocElement) => (el.params ?? {}) as Params
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

const without = (el: DocElement): DocElement => {
  if (!el.first) return el
  const { first: _first, ...rest } = el
  return rest
}

/** Where the inside of an element's container lies on the page. */
function frameOf(el: DocElement, byId: Map<string, DocElement>): Transform {
  const parent = el.parent ? byId.get(el.parent) : undefined
  return parent ? effectiveTransform(parent, byId) : IDENTITY_TRANSFORM
}

/** `after` with the replaced values noted on every element that an edit changed. */
export function rememberFirst(before: DocElement[], after: DocElement[]): DocElement[] {
  if (before === after) return after
  const was = new Map(before.map((e) => [e.id, e]))
  let is: Map<string, DocElement> | undefined
  return after.map((el) => {
    const old = was.get(el.id)
    if (old === el) return el
    if (!old || old.type !== el.type) return without(el) // new here, or made into something else

    const first: FirstState = { ...old.first }
    if (old.parent !== el.parent) {
      // Into or out of a container: it stays where it is, only its coordinates are counted differently.
      is ??= new Map(after.map((e) => [e.id, e]))
      if (first.transform)
        first.transform = composeTransforms(
          invertTransform(frameOf(el, is)),
          composeTransforms(frameOf(old, was), first.transform),
        )
    } else if (!first.transform && !same(old.transform, el.transform)) first.transform = old.transform
    if (first.pen === undefined && old.pen !== el.pen) first.pen = old.pen
    for (const key of OPTIONAL)
      if (!(key in first) && !same(old[key], el[key])) Object.assign(first, { [key]: old[key] ?? null })
    if (old.params !== el.params) {
      const [from, to] = [paramsOf(old), paramsOf(el)]
      const params: Params = { ...first.params }
      for (const key of new Set([...Object.keys(from), ...Object.keys(to)]))
        if (!(key in params) && from[key] !== to[key]) params[key] = from[key] ?? null
      if (Object.keys(params).length) first.params = params
    }
    return Object.keys(first).length ? { ...el, first } : el
  })
}

/** The element as it first appeared. Its pen stays if the first one is no longer among `pens`. */
export function firstVersion(el: DocElement, pens: PenId[]): DocElement {
  const { first } = el
  if (!first) return el
  const out: DocElement = { ...without(el) }
  if (first.transform) out.transform = first.transform
  if (first.pen !== undefined && pens.includes(first.pen)) out.pen = first.pen
  for (const key of OPTIONAL) {
    if (!(key in first)) continue
    if (first[key] === null) delete out[key]
    else Object.assign(out, { [key]: first[key] })
  }
  if (first.params) {
    const params = { ...paramsOf(el) }
    for (const [key, value] of Object.entries(first.params)) {
      if (value === null) delete params[key]
      else params[key] = value
    }
    out.params = sanitizeParams(el.type, params)
  }
  return out
}
