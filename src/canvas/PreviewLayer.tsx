// The preview overlay: draws the toolpath revealed up to the playhead distance. Ink (pen
// down) is stroked segment-by-segment with width ∝ pressure so line weight is visible; travel
// (pen up) is thin dashed gray. A turtle marker leads at the playhead — filled when the pen is
// down, hollow when up. While a machine is moving, the marker is larger with a cross through it, and a
// pen-up job (the paper outline) shows its whole route. Rendered inside the mm-scaled layer, so all coordinates/widths are mm.
import { Shape, Circle, Group, Line } from 'react-konva'
import type Konva from 'konva'
import { usePreview } from '../store/preview'
import { useDoc } from '../store/document'
import { pressureEnabled } from '../core/types'
import { sampleAt } from '../core/preview/toolpath'
import { displayPenWidthMm } from './penWidth'

const PEN_UP = '#ea580c'
const PEN_DOWN = '#2563eb'

/** Where the machine's pen is: a cross in a ring, white-edged so it shows over any drawing.
 *  Orange ring = pen up, blue disc = pen down. `px` is one screen pixel in mm. */
function MachinePen({ x, y, down, px }: { x: number; y: number; down: boolean; px: number }) {
  const color = down ? PEN_DOWN : PEN_UP
  const arms = [
    [-20 * px, 0, 20 * px, 0],
    [0, -20 * px, 0, 20 * px],
  ]
  return (
    <Group x={x} y={y} listening={false}>
      {arms.map((points, i) => (
        <Line key={`halo${i}`} points={points} stroke="#ffffff" strokeWidth={5 * px} />
      ))}
      <Circle radius={10 * px} stroke="#ffffff" strokeWidth={6 * px} />
      {arms.map((points, i) => (
        <Line key={i} points={points} stroke={color} strokeWidth={2 * px} />
      ))}
      <Circle radius={10 * px} fill={down ? color : undefined} stroke={color} strokeWidth={3 * px} />
    </Group>
  )
}

interface Props {
  pxPerMm: number
}

export function PreviewLayer({ pxPerMm }: Props) {
  const toolpath = usePreview((s) => s.toolpath)
  const dist = usePreview((s) => s.dist)
  const driven = usePreview((s) => s.driven)
  const pens = useDoc((s) => s.profile.pens)
  const pressureOn = useDoc((s) => pressureEnabled(s.profile))
  if (!toolpath) return null

  const colorFor = (pen?: number) => pens.find((p) => p.id === pen)?.color ?? '#1a1a1a'

  const inkless = driven && toolpath.moves.every((m) => m.kind === 'travel' || m.len === 0)

  const drawRoute = (ctx: Konva.Context) => {
    ctx.setLineDash([6 / pxPerMm, 5 / pxPerMm])
    ctx.strokeStyle = PEN_UP
    ctx.lineWidth = 1.5 / pxPerMm
    ctx.beginPath()
    for (const m of toolpath.moves) {
      if (m.kind !== 'travel') continue
      ctx.moveTo(m.pts[0].x, m.pts[0].y)
      ctx.lineTo(m.pts[1].x, m.pts[1].y)
    }
    ctx.stroke()
  }

  const draw = (ctx: Konva.Context, shape: Konva.Shape) => {
    void shape
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const m of toolpath.moves) {
      if (m.start > dist) break
      const avail = Math.min(m.len, dist - m.start)
      if (avail <= 0 && m.len > 0) continue

      if (m.kind === 'travel') {
        const a = m.pts[0]
        const b = m.pts[1]
        const t = m.len > 0 ? avail / m.len : 1
        ctx.save()
        if (inkless) {
          ctx.strokeStyle = PEN_UP // the part already traced: solid over the dashed route
          ctx.lineWidth = 3.5 / pxPerMm
        } else {
          ctx.setLineDash([1.4, 1.4])
          ctx.strokeStyle = '#c4c4c8'
          ctx.lineWidth = 0.12
        }
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
        ctx.stroke()
        ctx.restore()
        continue
      }

      // Draw move: stroke each segment up to `avail`, width from average pressure.
      ctx.strokeStyle = colorFor(m.pen)
      let acc = 0
      for (let i = 1; i < m.pts.length; i++) {
        const a = m.pts[i - 1]
        const b = m.pts[i]
        const segLen = Math.hypot(b.x - a.x, b.y - a.y)
        let bx = b.x
        let by = b.y
        if (acc + segLen > avail) {
          const frac = segLen > 0 ? (avail - acc) / segLen : 0
          bx = a.x + (b.x - a.x) * frac
          by = a.y + (b.y - a.y) * frac
        }
        const pressure = (a.pressure + b.pressure) / 2
        ctx.lineWidth = displayPenWidthMm(pressure, pressureOn)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(bx, by)
        ctx.stroke()
        acc += segLen
        if (acc >= avail) break
      }
    }
  }

  const head = sampleAt(toolpath, dist)
  const r = 4 / pxPerMm // ~4px marker regardless of zoom

  return (
    <>
      {inkless && <Shape sceneFunc={drawRoute} listening={false} perfectDrawEnabled={false} />}
      <Shape sceneFunc={draw} listening={false} perfectDrawEnabled={false} />
      {head && driven && (
        <MachinePen x={head.x} y={head.y} down={head.penDown} px={1 / pxPerMm} />
      )}
      {head && !driven && (
        <Circle
          x={head.x}
          y={head.y}
          radius={head.penDown && pressureOn ? r * (0.6 + 0.8 * head.pressure) : r}
          fill={head.penDown ? '#2563eb' : '#ffffff'}
          stroke={head.penDown ? '#1e3a8a' : '#9ca3af'}
          strokeWidth={1 / pxPerMm}
          strokeScaleEnabled={false}
          listening={false}
        />
      )}
    </>
  )
}
