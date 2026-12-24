// Single source of truth for keyboard shortcuts. Shared by three places so they never drift:
//   • `useShortcuts` — the global key handler (TOOL_KEYS, derived below)
//   • `Toolbar` — the tool buttons (TOOLS) and their `(key)` tooltips
//   • `HelpDialog` — the discoverable reference table (SHORTCUT_GROUPS)
import { MousePointer2, Type } from 'lucide-react'
import type { ComponentType } from 'react'
import type { Tool } from '../store/tools'

/** The modifier key glyph, platform-aware (⌘ on Apple, Ctrl elsewhere). Display-only. */
const isApple =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)
export const MOD_KEY = isApple ? '⌘' : 'Ctrl'

export interface ToolDef {
  tool: Tool
  icon: ComponentType<{ size?: number | string }>
  label: string
  key: string
}

/** What a click on the page does. */
export const TOOLS: ToolDef[] = [
  { tool: 'select', icon: MousePointer2, label: 'Select', key: 'V' },
  { tool: 'text', icon: Type, label: 'Text', key: 'Y' },
]

/** Lower-cased single key → tool, derived from TOOLS so the binding can't drift from the label. */
export const TOOL_KEYS: Record<string, Tool> = Object.fromEntries(
  TOOLS.map((t) => [t.key.toLowerCase(), t.tool]),
)

/** Grouped, human-readable reference for the Help dialog. `keys` are display tokens (chips). */
export interface ShortcutItem {
  keys: string[]
  label: string
}
export const SHORTCUT_GROUPS: { title: string; items: ShortcutItem[] }[] = [
  {
    title: 'Tools',
    items: TOOLS.map((t) => ({ keys: [t.key], label: t.label })),
  },
  {
    title: 'Edit',
    items: [
      { keys: [MOD_KEY, 'Z'], label: 'Undo' },
      { keys: [MOD_KEY, 'Shift', 'Z'], label: 'Redo' },
      { keys: [MOD_KEY, 'A'], label: 'Select all' },
      { keys: [MOD_KEY, 'C'], label: 'Copy' },
      { keys: [MOD_KEY, 'X'], label: 'Cut' },
      { keys: [MOD_KEY, 'V'], label: 'Paste (across documents)' },
      { keys: [MOD_KEY, 'D'], label: 'Duplicate selection' },
      { keys: ['Del'], label: 'Delete selection' },
      { keys: ['↑ ↓ ← →'], label: 'Nudge 1 mm' },
      { keys: ['Shift', '↑ ↓ ← →'], label: 'Nudge 10 mm' },
      { keys: ['Esc'], label: 'Deselect' },
    ],
  },
  {
    title: 'Arrange',
    items: [
      { keys: ['Shift', 'H'], label: 'Flip horizontal' },
      { keys: ['Shift', 'V'], label: 'Flip vertical' },
    ],
  },
  {
    title: 'Node editing (selected path)',
    items: [
      { keys: ['Click', 'node'], label: 'Select a node' },
      { keys: ['Shift', 'Click'], label: 'Add / remove a node from the selection' },
      { keys: ['Drag', 'empty'], label: 'Rubber-band select nodes (Shift adds)' },
      { keys: ['Drag', 'node'], label: 'Move the selected node(s)' },
      { keys: ['Click', 'midpoint'], label: 'Insert a node on a segment' },
      { keys: ['Del'], label: 'Delete the selected node(s)' },
      { keys: ['Double-click', 'node'], label: 'Toggle corner / smooth' },
      { keys: ['Alt', 'drag handle'], label: 'Break handle symmetry (cusp)' },
      { keys: ['Click', 'path body'], label: 'Toggle control points / whole-path box' },
      { keys: ['Right-click', 'node'], label: 'Node actions menu (insert, smooth, delete)' },
    ],
  },
  {
    title: 'View',
    items: [
      { keys: [MOD_KEY, 'K'], label: 'Command palette' },
      { keys: ['Shift', '1'], label: 'Fit everything in view' },
      { keys: ['Shift', '2'], label: 'Fit selection in view' },
    ],
  },
  {
    title: 'Output',
    items: [
      { keys: [MOD_KEY, 'S'], label: 'Generate & download G-code (G-code machines)' },
      { keys: [MOD_KEY, 'P'], label: 'Print at true scale' },
      { keys: ['Space'], label: 'Play / pause preview' },
    ],
  },
  {
    title: 'Help',
    items: [{ keys: ['?'], label: 'Shortcuts & about' }],
  },
  {
    title: 'Touch',
    items: [
      { keys: ['Long-press'], label: 'Context menu (element or background)' },
      { keys: ['Two fingers'], label: 'Pan / pinch to zoom' },
      { keys: ['Double-tap', 'element'], label: 'Open the inspector' },
      { keys: ['Double-tap', 'node'], label: 'Toggle corner / smooth' },
    ],
  },
]
