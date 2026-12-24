// Choosing by eye where Resume goes on. What was saved while plotting can be ahead of the ink: the pen
// ran dry, the paper moved, or the board restarted and drew in the wrong place.
import { runPipeline } from '../core/pipeline'
import { useDoc } from '../store/document'
import { useDocuments } from '../store/documents'
import { usePreview } from '../store/preview'
import { saveProgress, tapeSignature } from './resume'

/** Let Resume go on from this distance (mm) along the open page's path, and close the preview. */
export async function resumeAt(dist: number): Promise<void> {
  const { elements, profile, fiducial } = useDoc.getState()
  const docId = useDocuments.getState().activeId
  const out = await runPipeline(elements, profile, fiducial)
  if (out.kind !== 'grbl') return
  saveProgress(docId, { dist, total: out.tape.totalDist, signature: tapeSignature(out.tape) })
  usePreview.getState().exit()
}
