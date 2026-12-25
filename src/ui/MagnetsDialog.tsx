// Place magnets, opened from the toolbar's ... menu: shows on the page where magnets can hold the sheet
// without ever being in the pen's way, and has the raised pen point at each. The page stays in use behind it.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GrblTape } from '../core/pipeline/grblTape'
import { validateProfile } from '../core/profileValidation'
import { inTheWay, magnetPlaces } from '../print/magnets'
import { paperOf, placePaper } from '../print/paper'
import { isPenAway, PUT_PEN_BACK } from '../print/penAway'
import { printTapes } from '../print/printTab'
import { confirmDialog } from '../store/dialogs'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { useMagnets } from '../store/magnets'
import { usePlotSession } from '../store/plotSession'
import { useSerial } from '../store/serial'
import { toast } from '../store/toast'
import { Num } from './inspector/controls'
import { Banner, Button, Modal } from './primitives'

const SETTLE_MS = 400

/** Bring the pen back from the place it shows. */
function leave() {
  const { phase, confirmPrompt, cancel } = usePlotSession.getState()
  if (phase === 'waiting') confirmPrompt(true)
  else cancel()
}

export function MagnetsDialog({ onClose }: { onClose: () => void }) {
  const elements = useDoc((s) => s.elements)
  const profile = useDoc((s) => s.profile)
  const fiducial = useDoc((s) => s.fiducial)
  const docId = useDocuments((s) => s.activeId)
  const phase = usePlotSession((s) => s.phase)
  const connected = useSerial((s) => s.connected)
  const corner = useSerial((s) => s.corner)
  const setCorner = useSerial((s) => s.setCorner)
  const { options, change, places, target } = useMagnets()
  const [tapes, setTapes] = useState<GrblTape[] | 'working' | 'failed'>('working')
  /** Shown since the window opened, so there may be a magnet by now. */
  const shown = useRef(new Set<number>())
  const queued = useRef<number | null>(null)

  useEffect(() => {
    setTapes('working')
    let current = true
    const timer = window.setTimeout(() => {
      printTapes(() => current).then(
        (t) => current && setTapes(t ?? 'failed'),
        (e) => {
          console.warn('[magnets] could not plan the page', e)
          if (current) setTapes('failed')
        },
      )
    }, SETTLE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [elements, profile, fiducial, docId])

  useEffect(() => {
    shown.current.clear()
    useMagnets.setState({ places: Array.isArray(tapes) ? magnetPlaces(tapes, placePaper(paperOf(docId), profile.bed), options) : [] })
  }, [tapes, options, docId, profile])

  const problem = !connected
    ? 'Connect the plotter in the side panel to have the pen show the places.'
    : validateProfile(profile).length > 0
      ? 'Fix the machine profile first.'
      : !corner && profile.kind === 'grbl' && !profile.homing && isPenAway()
        ? `${PUT_PEN_BACK} Then press Set corner.`
        : null

  const pick = async (first: number) => {
    if (problem) return void toast.info(problem)
    const session = usePlotSession.getState()
    if (session.phase !== 'idle') {
      // Already showing one: go there next, by way of the corner.
      if (session.phase !== 'waiting' || useMagnets.getState().target === null) return
      if (first !== useMagnets.getState().target) queued.current = first
      return leave()
    }
    for (let next: number | null = first; next !== null; next = queued.current) {
      queued.current = null
      const all = useMagnets.getState().places
      const remove = inTheWay(all, next, options.radius + options.room)
      if (shown.current.has(next)) remove.push(next)
      if (remove.length > 0) {
        const which = remove.sort((a, b) => a - b).map((i) => i + 1).join(', ')
        const ok = await confirmDialog({
          title: `Show place ${next + 1}`,
          message: `The pen would hit a magnet at place ${which}. Take it off first if there is one.`,
          confirmLabel: 'It is clear',
        })
        if (!ok) return
      }
      if (!all[next]) return
      shown.current.add(next)
      useMagnets.setState({ target: next })
      const result = await usePlotSession.getState().pointAt(all[next])
      useMagnets.setState({ target: null })
      if (result !== 'done') return
    }
  }
  // Handed to the page once: storing it on every render would cause the next one.
  const latestPick = useRef(pick)
  latestPick.current = pick
  useEffect(() => {
    useMagnets.setState({ pick: (i) => void latestPick.current(i) })
    return () => useMagnets.setState({ places: [], pick: () => {} })
  }, [])

  const close = useCallback(() => {
    queued.current = null
    if (useMagnets.getState().target !== null) leave()
    onClose()
  }, [onClose])

  if (profile.kind !== 'grbl') return null
  const busy = phase !== 'idle'
  const missing = options.count - places.length
  return (
    <Modal title="Place magnets" onClose={close} className="max-w-[21rem]" aside keepOnOutsideClick pageInUse>
      <p className="mb-2 text-sm">
        The gray disks on the page show where magnets can hold the paper. The pen never passes over them, not even
        raised, so they can be tall. Check that the plotter&apos;s arm clears them too.
      </p>
      <fieldset disabled={busy} className="mb-3">
        <Num label="Magnet radius (mm)" value={options.radius} step={0.5} onChange={(radius) => change({ radius })} />
        <Num
          label="Gap for the pen holder (mm)"
          value={options.room}
          onChange={(room) => change({ room })}
          title="From the pen's tip to the farthest side of its holder, plus a little"
        />
        <Num label="How many" value={options.count} onChange={(count) => change({ count })} />
      </fieldset>
      {tapes === 'working' && <p className="text-sm">Looking for places…</p>}
      {tapes === 'failed' && <Banner variant="warn">The pen&apos;s path could not be worked out, so no place is safe to suggest.</Banner>}
      {Array.isArray(tapes) && (
        <>
          {missing > 0 && (
            <Banner variant="warn">
              {places.length === 0 ? 'There is no safe place' : `Only ${places.length} safe ${places.length === 1 ? 'place' : 'places'}`}.
              For more, use smaller magnets or leave a wider margin around the drawing.
            </Banner>
          )}
          {places.length > 0 && (
            <>
              <p className="mb-1.5 text-sm">
                Click a disk or its number, and the raised pen goes there and waits. Mark the place, send the pen back,
                then put the magnet down.
              </p>
              <div className="mb-2 flex flex-wrap gap-2">
                {places.map((p, i) => (
                  <Button
                    key={i}
                    disabled={!!problem || (busy && phase !== 'waiting')}
                    aria-pressed={target === i}
                    aria-label={`Show place ${i + 1} with the pen`}
                    title={`${Math.round(p.x)} mm along and ${Math.round(p.y)} mm across from the paper's starting corner`}
                    onClick={() => void pick(i)}
                  >
                    {i + 1}
                  </Button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {target !== null && (
        <p className="mb-2 text-sm" role="status">
          {phase === 'waiting' ? `The pen is above place ${target + 1}.` : 'The pen is moving…'}
        </p>
      )}
      {problem && !busy && <Banner variant="warn">{problem}</Banner>}
      <p className="text-xs">
        Changing the page changes the places. Take the magnets off before Trace paper outline and Calibrate.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        {target !== null ? (
          <Button variant="primary" onClick={leave} disabled={phase !== 'waiting'}>
            Send the pen back
          </Button>
        ) : (
          !profile.homing && (
            <Button disabled={!connected || busy} onClick={() => void setCorner()}>
              {corner ? 'Set corner again' : 'Set corner'}
            </Button>
          )
        )}
        <Button onClick={close}>Close</Button>
      </div>
    </Modal>
  )
}
