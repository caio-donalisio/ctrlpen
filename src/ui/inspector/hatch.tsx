// Fill (hatch) controls: the pattern palette, the editor for one shape, and the one for the whole page.
import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Modal, SectionTitle, Field, controlClass } from '../primitives'
import { Num, SliderNum } from './controls'
import { HATCH_PATTERNS, rectFill, type Hatch, type HatchPattern } from '../../elements/shapes'
import { MAX_DARKNESS, MIN_DARKNESS, useFills } from '../../store/fills'
import { DEFAULT_FILL, restyle } from '../../print/fills'

const NAMES: Record<HatchPattern, string> = {
  none: 'No fill',
  lines: 'Lines',
  cross: 'Cross-hatch',
  grid: 'Grid',
  concentric: 'Concentric',
  fermat: 'Fermat spiral',
  hilbert: 'Hilbert curve',
  gradient: 'Gradient hatch',
  scribble: 'Scribble',
  stipple: 'Dots',
  voronoi: 'Voronoi',
  truchet: 'Truchet tiles',
  spiral: 'Spiral',
  maze: 'Maze',
}

const SWATCH_MM = 12
const swatches = new Map<HatchPattern, string>()

/** The pattern as the plotter would draw it in a small square, as an SVG path. */
function swatch(pattern: HatchPattern): string {
  let d = swatches.get(pattern)
  if (d === undefined) {
    const [w, h] = [SWATCH_MM, SWATCH_MM]
    const square = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: 0, y: 0 }]
    d = rectFill(w, h, square, { pattern, spacing: 1.6, angle: 45, stroke: false })
      .map((s) => 'M' + s.points.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('L'))
      .join('')
    swatches.set(pattern, d)
  }
  return d
}

const hasAngle = (p: HatchPattern) => p === 'lines' || p === 'cross'

function PatternPalette({
  value,
  onChange,
  patterns,
}: {
  value: HatchPattern
  onChange: (p: HatchPattern) => void
  patterns: HatchPattern[]
}) {
  return (
    <div className="mb-2">
      <div role="radiogroup" aria-label="Fill pattern" className="grid grid-cols-7 gap-1">
        {patterns.map((p) => (
          <button
            key={p}
            role="radio"
            data-ui="swatch"
            aria-checked={value === p}
            aria-label={NAMES[p]}
            title={NAMES[p]}
            onClick={() => onChange(p)}
            className="aspect-square cursor-pointer p-1"
          >
            <svg viewBox={`0 0 ${SWATCH_MM} ${SWATCH_MM}`} className="block h-full w-full" aria-hidden>
              <path d={swatch(p)} fill="none" stroke="#000" strokeWidth="0.45" strokeLinecap="round" />
              {p === 'none' && <rect x="0.3" y="0.3" width="11.4" height="11.4" fill="none" stroke="#000" strokeWidth="0.45" />}
            </svg>
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs">{NAMES[value]}</p>
    </div>
  )
}

/** The button in the panel and the dialog it opens. */
export function FillOptions() {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <Button className="mb-2 w-full" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Page fill options…
      </Button>
      {open &&
        // Outside the panel, which on small screens is a drawer that would hold the dialog inside it.
        createPortal(
          <Modal title="Page fill options" onClose={close} className="max-w-[20rem]" aside>
            <PageFills />
            <div className="mt-4 flex justify-end">
              <Button variant="primary" onClick={close}>
                OK
              </Button>
            </div>
          </Modal>,
          document.body,
        )}
    </>
  )
}

/** Every filled area of the page at once, and of the prints to come. */
function PageFills() {
  const { style, change } = useFills()
  return (
    <>
      <PatternPalette value={style.pattern} patterns={HATCH_PATTERNS} onChange={(pattern) => change({ pattern })} />
      {style.pattern !== 'none' && (
        <>
          <SliderNum label="Darkness (%)" title="How close the lines are. Dark areas stay closer than light ones."
            min={MIN_DARKNESS} max={MAX_DARKNESS} step={5} int hardMax value={style.darkness}
            onChange={(darkness) => change({ darkness })} />
          {hasAngle(style.pattern) && (
            <Num label="Angle (°)" value={style.angle} step={5} onChange={(angle) => change({ angle })} />
          )}
          <Field label="Outline" title="Also draw the edge of areas that were printed without one.">
            <input type="checkbox" checked={style.outline} onChange={(e) => change({ outline: e.target.checked })} />
          </Field>
        </>
      )}
      <p className="my-2 text-xs">Changes every filled area on this page and in the next prints. Areas whose fill you set in their own properties keep it.</p>
      <Button onClick={() => change(DEFAULT_FILL)}>Back to default</Button>
    </>
  )
}

/** The three valid stroke/fill combinations (never both off → no marks). */
type FillStyle = 'stroke' | 'both' | 'fill'
const fillStyle = (h: Hatch): FillStyle =>
  h.pattern === 'none' ? 'stroke' : h.stroke ? 'both' : 'fill'

/** Fill (hatch) controls shared by all closed shapes. Style picks stroke / stroke+fill / fill;
 *  "neither" is unrepresentable. */
export function HatchControls({ hatch, onChange }: { hatch: Hatch; onChange: (h: Hatch) => void }) {
  const set = (patch: Partial<Hatch>) => onChange({ ...hatch, ...patch, own: true })
  const style = fillStyle(hatch)
  const setStyle = (s: FillStyle) => {
    if (s === 'stroke') return set({ stroke: true, pattern: 'none' })
    // Entering a fill style needs a real pattern; revive 'lines' if there isn't one.
    set({ stroke: s === 'both', pattern: hatch.pattern === 'none' ? 'lines' : hatch.pattern })
  }
  return (
    <>
      <SectionTitle>Fill</SectionTitle>
      <Field label="Style">
        <select className={controlClass} value={style} onChange={(e) => setStyle(e.target.value as FillStyle)}>
          <option value="stroke">Stroke</option>
          <option value="both">Stroke + Fill</option>
          <option value="fill">Fill</option>
        </select>
      </Field>
      {style !== 'stroke' && (
        <>
          <PatternPalette
            value={hatch.pattern}
            patterns={HATCH_PATTERNS.filter((p) => p !== 'none')}
            onChange={(pattern) => set({ pattern })}
          />
          {/* min matches sanitizeHatch's floor; the max is soft — type a larger spacing freely. */}
          <SliderNum label="Density (mm)" min={0.3} max={10} step={0.1} value={hatch.spacing}
            onChange={(v) => set({ spacing: v })} />
          {hasAngle(hatch.pattern) && (
            <Num label="Angle (°)" value={hatch.angle} step={5} onChange={(v) => set({ angle: v })} />
          )}
        </>
      )}
      {hatch.own && hatch.original && (
        <Button
          className="mt-2 w-full"
          title="Fill this area like the rest of the page again"
          onClick={() => onChange(restyle({ ...hatch, own: undefined }, useFills.getState().style))}
        >
          Use page fill
        </Button>
      )}
    </>
  )
}
