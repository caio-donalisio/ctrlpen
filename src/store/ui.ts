// Transient chrome UI state that isn't part of the authoritative document. The mobile inspector
// drawer (on narrow viewports the inspector slides in over the canvas, toggled from the toolbar;
// on desktop it's always docked and the flag is ignored), and the Help/About dialog.
import { create } from 'zustand'

interface UIStore {
  /** Inspector drawer open (only meaningful below the `md` breakpoint). */
  inspectorOpen: boolean
  toggleInspector: () => void
  setInspectorOpen: (open: boolean) => void
  /** The element whose Properties dialog is open. */
  propertiesOf: string | null
  setPropertiesOf: (id: string | null) => void
  /** Help / About dialog open. */
  helpOpen: boolean
  toggleHelp: () => void
  setHelpOpen: (open: boolean) => void
  /** True while the pointer is over an order-sensitive combine control (clip, boolean subtract):
   *  the canvas then outlines the last-selected element — the mask/cutter that op will act on — so
   *  the button explains its own operand. Purely a hover cue; nothing reads it at click time. */
  operandHint: boolean
  setOperandHint: (on: boolean) => void
}

export const useUI = create<UIStore>((set) => ({
  inspectorOpen: false,
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  propertiesOf: null,
  setPropertiesOf: (id) => set({ propertiesOf: id }),
  helpOpen: false,
  toggleHelp: () => set((s) => ({ helpOpen: !s.helpOpen })),
  setHelpOpen: (open) => set({ helpOpen: open }),
  operandHint: false,
  setOperandHint: (on) => set({ operandHint: on }),
}))
