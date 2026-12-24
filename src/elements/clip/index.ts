// The `clip` element: a container whose displayed/plotted geometry is its member elements clipped to
// a mask member, computed in the pipeline (core/pipeline/clipGeometry.ts) and on the canvas by
// ContainerNode — NOT here. Its registered `generate` is empty so it's treated as a plain sync type
// (no worker, never "dirty"); `multiPen` keeps its members' pens through clipping. Members are normal
// elements tagged `parent`; the mask additionally tagged `clipRole: 'mask'`.
import { registerElement } from '../registry'

export interface ClipParams {
  /** Made with the Crop tool: its mask is only the crop's edge and goes away with it. */
  crop?: true
}

export const defaultClipParams = (): ClipParams => ({})

registerElement('clip', {
  label: 'Clip',
  generate: () => [],
  multiPen: true,
  container: true,
  isLocked: () => false,
  sanitizeParams: (raw) => ((raw as ClipParams | null)?.crop === true ? { crop: true } : {}),
})
