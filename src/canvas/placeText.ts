// The text tool: a click on the page (in page mm) puts a new text there and returns to Select.
import { useDoc } from '../store/document'
import { useTools } from '../store/tools'
import { defaultTextParams } from '../elements/text'
import { snap, type Pt } from './snap'

export function placeText(p: Pt, bypassSnap: boolean): void {
  useDoc.getState().addElement('text', defaultTextParams(), snap(p, bypassSnap))
  useTools.getState().setTool('select')
}
