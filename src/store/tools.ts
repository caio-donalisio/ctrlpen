// What a click on the page does (a transient UI concern, like viewport): `select` is the default
// arrow; `text` places a text and `crop` keeps what a dragged rectangle holds, then both go back to
// `select`.
import { create } from 'zustand'
import { usePreview } from './preview'

export type Tool = 'select' | 'text' | 'crop'

interface ToolsStore {
  tool: Tool
  setTool: (tool: Tool) => void
}

export const useTools = create<ToolsStore>((set) => ({
  tool: 'select',
  // Tools and the toolpath preview are mutually exclusive modes: arming any tool (by button or
  // shortcut) drops out of the read-only preview back into editing, so a tool is never a dead,
  // unusable button while previewing. Entering preview resets the tool to `select` (see Toolbar).
  setTool: (tool) => {
    if (usePreview.getState().active) usePreview.getState().exit()
    set({ tool })
  },
}))
