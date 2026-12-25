// Low-level localStorage / sessionStorage access for documents. Pure leaf module (no store imports)
// so both the documents store and the boot/sync controller can use it without import cycles. All
// reads go through the tolerant schema loaders and never throw.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { loadStoredDoc, serializeDoc, sanitizeProfile, type StoredDoc } from './schema'
import type { MachineProfile } from '../../core/types'

export interface DocMeta {
  id: string
  name: string
  updatedAt: number
}

export const INDEX_KEY = 'kg-docs'
export const ACTIVE_KEY = 'kg-active' // sessionStorage: this tab's active document id
export const docKey = (id: string) => `kg-doc:${id}`
export const DEFAULT_PROFILE_KEY = 'kg-default-profile' // last-used profile, seeds new documents

/** Remember the last-edited machine profile so new documents start from it instead of the preset. */
export function writeDefaultProfile(profile: MachineProfile): void {
  try {
    localStorage.setItem(DEFAULT_PROFILE_KEY, JSON.stringify(profile))
  } catch {
    /* storage full / unavailable — new docs just fall back to the preset */
  }
}

/** The remembered default profile (sanitized), or null if none stored / unreadable. */
export function readDefaultProfile(): MachineProfile | null {
  try {
    const raw = localStorage.getItem(DEFAULT_PROFILE_KEY)
    return raw ? sanitizeProfile(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

// The browser keeps about five million characters for the whole app, and one page of traced sheet music
// is a million as JSON. Large documents are therefore compressed, 15 bits to a character: the characters
// from PACK_BASE on are all ordinary ones, with no surrogates among them.
const PACKED = 'z1:'
const PACK_FROM = 20_000
const PACK_BASE = 0x4e00

function pack(payload: string): string {
  if (payload.length < PACK_FROM) return payload
  const bytes = deflateSync(strToU8(payload), { level: 1 })
  const codes = new Uint16Array(Math.ceil((bytes.length * 8) / 15))
  let [bits, held, n] = [0, 0, 0]
  for (const byte of bytes) {
    bits = (bits << 8) | byte
    held += 8
    if (held < 15) continue
    held -= 15
    codes[n++] = PACK_BASE + (bits >> held)
    bits &= (1 << held) - 1
  }
  if (held > 0) codes[n++] = PACK_BASE + (bits << (15 - held))
  const parts = [`${PACKED}${bytes.length}:`]
  for (let i = 0; i < n; i += 8192) parts.push(String.fromCharCode(...codes.subarray(i, i + 8192)))
  return parts.join('')
}

function unpack(stored: string): string {
  if (!stored.startsWith(PACKED)) return stored
  const start = stored.indexOf(':', PACKED.length) + 1
  const bytes = new Uint8Array(Number(stored.slice(PACKED.length, start - 1)))
  let [bits, held, n] = [0, 0, 0]
  for (let i = start; i < stored.length; i++) {
    bits = (bits << 15) | (stored.charCodeAt(i) - PACK_BASE)
    held += 15
    while (held >= 8 && n < bytes.length) {
      held -= 8
      bytes[n++] = bits >> held
      bits &= (1 << held) - 1
    }
  }
  return strFromU8(inflateSync(bytes))
}

/** Once per start: compress what earlier versions saved as it was, and forget listed documents that
 *  were never saved because there was no room. */
export function packDocs(): void {
  try {
    const index = readIndex()
    const kept = index.filter(({ id }) => localStorage.getItem(docKey(id)) !== null)
    if (kept.length < index.length) writeIndex(kept)
    for (const { id } of kept) {
      const raw = localStorage.getItem(docKey(id))
      if (raw && raw.length >= PACK_FROM && !raw.startsWith(PACKED)) localStorage.setItem(docKey(id), pack(raw))
    }
  } catch (e) {
    console.warn('[kg] could not compress saved documents', e)
  }
}

export function readDoc(id: string): StoredDoc | null {
  try {
    const raw = localStorage.getItem(docKey(id))
    if (!raw) return null
    const res = loadStoredDoc(JSON.parse(unpack(raw)))
    if (res.status === 'ok') return res.value
    if (res.status === 'unsupported') console.warn(`[kg] doc ${id}: ${res.message}; leaving stored bytes untouched`)
    else console.warn(`[kg] doc ${id}: ${res.message}`)
    return null
  } catch {
    return null
  }
}

/** Serialize a doc to its canonical storage string (without writing). */
export function docPayload(doc: StoredDoc): string {
  return JSON.stringify(serializeDoc(doc))
}

/** False if there was no room for it. */
export function writeDocRaw(id: string, payload: string): boolean {
  try {
    localStorage.setItem(docKey(id), pack(payload))
    return true
  } catch (e) {
    console.warn('[kg] failed to persist document', e)
    return false
  }
}

export function removeDoc(id: string): void {
  try {
    localStorage.removeItem(docKey(id))
  } catch {
    /* ignore */
  }
}

export function readIndex(): DocMeta[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr
      .filter((m) => m && typeof m.id === 'string')
      .map((m) => ({
        id: m.id,
        name: typeof m.name === 'string' ? m.name : '',
        updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : 0,
      }))
  } catch {
    return []
  }
}

export function writeIndex(index: DocMeta[]): void {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(index))
  } catch (e) {
    console.warn('[kg] failed to persist document index', e)
  }
}

export function getActiveId(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

export function setActiveId(id: string): void {
  try {
    sessionStorage.setItem(ACTIVE_KEY, id)
  } catch {
    /* ignore */
  }
}
