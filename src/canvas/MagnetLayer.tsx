// The places suggested for magnets while the Place magnets window is open: true to size and numbered,
// with a dashed ring for the space the pen holder needs. A click has the pen show the place.
import { Circle, Group, Text } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { toMachine } from '../core/pipeline/toMachine'
import { useDoc } from '../store/document'
import { useMagnets } from '../store/magnets'
import { useViewTurn } from '../store/viewTurn'

const setCursor = (e: KonvaEventObject<MouseEvent>, cursor: string) => {
  const stage = e.target.getStage()
  if (stage) stage.container().style.cursor = cursor
}

export function MagnetLayer({ pxPerMm }: { pxPerMm: number }) {
  const { places, target, pick, options } = useMagnets()
  const profile = useDoc((s) => s.profile)
  const turn = useViewTurn((s) => s.turn)
  const { radius, room } = options
  const size = 13 / pxPerMm
  return places.map((place, i) => {
    const { x, y } = toMachine(place, profile) // the flip is its own inverse
    return (
      <Group key={i} x={x} y={y} rotation={-turn}>
        <Circle radius={radius + room} stroke="#808080" strokeWidth={1 / pxPerMm} dash={[4 / pxPerMm, 4 / pxPerMm]} listening={false} />
        <Circle
          radius={radius}
          fill={target === i ? '#ffff00' : '#c0c0c0'}
          stroke="#000000"
          strokeWidth={1.5 / pxPerMm}
          hitStrokeWidth={12 / pxPerMm}
          // Not the start of a selection on the page.
          onPointerDown={(e) => (e.cancelBubble = true)}
          onClick={() => pick(i)}
          onTap={() => pick(i)}
          onMouseEnter={(e) => setCursor(e, 'pointer')}
          onMouseLeave={(e) => setCursor(e, '')}
        />
        <Text
          text={String(i + 1)}
          fontSize={size}
          fontStyle="bold"
          fill="#000000"
          width={size * 2}
          height={size * 2}
          offsetX={size}
          offsetY={size}
          align="center"
          verticalAlign="middle"
          listening={false}
        />
      </Group>
    )
  })
}
