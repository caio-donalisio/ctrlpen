// How many pens draw a colour page, and which. Only there when the page has colours.
import { useMemo } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { penChoices } from '../../print/inks'
import { useDoc } from '../../store/document'
import { choicesFor, PEN_SOURCES, usePens, type PenSource } from '../../store/pens'
import { usePlotSession } from '../../store/plotSession'
import { Button, controlClass, Field, IconButton, SectionTitle } from '../primitives'
import { PEN_PALETTE } from './controls'

export function PagePens() {
  const elements = useDoc((s) => s.elements)
  const { source, count, mine, change } = usePens()
  const idle = usePlotSession((s) => s.phase === 'idle')
  const colorful = useMemo(() => penChoices(elements).length > 1, [elements])
  const choices = useMemo(() => choicesFor(elements, { source, count, mine }), [elements, source, count, mine])
  if (!colorful) return null
  const used = Math.min(count, choices.length)

  return (
    <fieldset disabled={!idle} className="mb-3">
      <SectionTitle title="Each part of the page is drawn with the pen closest to its color.">Colors</SectionTitle>
      <Field label="Pens">
        <select
          className={controlClass}
          value={source}
          onChange={(e) => change({ source: e.target.value as PenSource })}
        >
          {Object.entries(PEN_SOURCES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {source === 'mine' && <MyPens />}
      <div role="radiogroup" aria-label="Number of pens" className="my-2 flex flex-col gap-1">
        {choices.map((pens, i) => (
          <label key={i} className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="radio" name="pen-count" checked={used === i + 1} onChange={() => change({ count: i + 1 })} />
            <span className="w-12 shrink-0">{i ? `${i + 1} pens` : '1 pen'}</span>
            <span className="flex gap-1">
              {pens.map((p) => (
                <span
                  key={p.id}
                  title={p.name}
                  className="h-4 w-4 border border-text"
                  style={{ backgroundColor: p.color }}
                />
              ))}
            </span>
          </label>
        ))}
      </div>
      {choices.length === 1 && <p className="text-xs">These pens can't tell this page's colors apart.</p>}
      {used > 1 && (
        <p className="text-xs">
          Drawn in this order: {choices[used - 1].map((p) => p.name).join(', ')}. The plotter stops for each change.
        </p>
      )}
    </fieldset>
  )
}

function MyPens() {
  const { mine, change } = usePens()
  const edit = (i: number, patch: Partial<(typeof mine)[number]>) =>
    change({ mine: mine.map((p, k) => (k === i ? { ...p, ...patch } : p)) })
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {mine.map((p, i) => (
          <li key={i} className="flex items-center gap-2">
            <input
              type="color"
              value={p.color}
              onChange={(e) => edit(i, { color: e.target.value })}
              className="h-8 w-8 shrink-0 cursor-pointer border border-border bg-surface p-0.5"
              aria-label={`Color of ${p.name}`}
            />
            <input
              type="text"
              value={p.name}
              onChange={(e) => edit(i, { name: e.target.value })}
              className={controlClass}
              aria-label="Pen name"
            />
            <IconButton
              aria-label={`Remove ${p.name}`}
              title={mine.length > 1 ? 'Remove pen' : 'Keep at least one pen'}
              disabled={mine.length <= 1}
              onClick={() => change({ mine: mine.filter((_, k) => k !== i) })}
            >
              <Trash2 size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button
        className="mt-2 h-7 px-2.5 text-xs"
        onClick={() =>
          change({ mine: [...mine, { name: `Pen ${mine.length + 1}`, color: PEN_PALETTE[mine.length % PEN_PALETTE.length] }] })
        }
      >
        <Plus size={14} /> Add pen
      </Button>
    </>
  )
}
