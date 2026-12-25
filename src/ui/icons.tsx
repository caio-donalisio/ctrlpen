// The app's icons, in the manner of Windows 95: 16 pixels square, black outlines, the sixteen system
// colours and no smoothing. Single-colour signs (arrows, a plus) take the colour of the text.
import type { SVGProps } from 'react'

type Shape =
  | { d: string; fill: string; edge?: string }
  | { d: string; line: string; width: number; dash?: string }

const K = '#000000'
const W = '#ffffff'
const G = '#808080'
const S = '#c0c0c0'
const Y = '#ffff00'
const OLIVE = '#808000'
const MANILA = '#ffff99'
const NAVY = '#000080'
const BLUE = '#0000ff'
const TEAL = '#008080'
const CYAN = '#00ffff'
const RED = '#ff0000'
const MAROON = '#800000'
const GREEN = '#008000'
const INK = 'currentColor'

/** A filled shape, a filled one with a black outline, and a line. */
const f = (fill: string, d: string): Shape => ({ fill, d })
const o = (fill: string, d: string, edge = K): Shape => ({ fill, d, edge })
const l = (line: string, d: string, width = 1, dash?: string): Shape => ({ line, d, width, dash })

export type Icon = (props: SVGProps<SVGSVGElement> & { size?: number }) => JSX.Element

/** `size` is accepted but not followed: pixel art is only sharp at its own size. */
function icon(...shapes: Shape[]): Icon {
  return function PixelIcon({ size: _size, className, ...props }) {
    return (
      <svg
        data-ui="icon"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        fill="none"
        aria-hidden
        className={`shrink-0 ${className ?? ''}`}
        {...props}
      >
        {shapes.map((s, i) =>
          'fill' in s ? (
            <path key={i} d={s.d} fill={s.fill} stroke={s.edge} strokeWidth={s.edge ? 1 : undefined} />
          ) : (
            <path key={i} d={s.d} stroke={s.line} strokeWidth={s.width} strokeDasharray={s.dash} />
          ),
        )}
      </svg>
    )
  }
}

const PAGE = 'M2.5 1.5h7l4 4v9h-11z'
const PAGE_FOLD = 'M9.5 1.5v4h4'
const LENS = 'M4.5 1.5h4l2 2v4l-2 2h-4l-2-2v-4z'
const NODE = (x: number, y: number) => `M${x} ${y}h3v3h-3z`

// Pointing and tools
export const MousePointer2 = icon(o(W, 'M3.5 1.5v11l3-3 2 5 2-1-2-4.5h4z'))
export const Type = icon(f(NAVY, 'M7 2h2l4 10h1v2H9v-2h1l-.8-2H5.8L5 12h1v2H2v-2h1zM8 5l-1.4 3.5h2.8z'))
export const Crop = icon(l(K, 'M4 0v12h12', 2), l(G, 'M0 4h12v12', 2))
export const Image = icon(o(CYAN, 'M1.5 2.5h13v11h-13z'), f(Y, 'M10 4h3v3h-3z'), f(GREEN, 'M2 13v-3l3-4 4 5 2-2 3 3v1z'))
export const Pencil = icon(o(Y, 'M3.5 9.5l7-7 3 3-7 7-4 1z'), f(K, 'M2 12h2v2H2z'), f(RED, 'M10 2h2l2 2v2h-1l-3-3z'))
export const Scissors = icon(l(K, 'M4.5 1v2l5 7M11.5 1v2l-5 7', 1.5), l(NAVY, 'M3 10h3v4H3zM10 10h3v4h-3z', 2))
export const Search = icon(o(CYAN, LENS), l(K, 'M10 9l4 4', 3), l(Y, 'M10.5 9.5l3 3'))
export const Scan = icon(o(W, 'M3.5 3.5h9v9h-9z', G), l(RED, 'M1.5 1.5h13v13h-13z', 1, '2 2'))
const SHEET = [o(W, 'M3.5 1.5h11v11h-11z', G), f(RED, 'M2 8h2v4h4v2H2z')]
export const Corner = icon(...SHEET)
export const CornerSet = icon(...SHEET, l(GREEN, 'M6 6l3 3 5-6', 2))
export const Ruler = icon(o(Y, 'M1.5 5.5h13v6h-13z'), l(K, 'M4.5 6v2M7.5 6v3M10.5 6v2'))
export const Hourglass = icon(
  o(W, 'M4.5 2.5h7v3l-2.5 2.5 2.5 2.5v3h-7v-3l2.5-2.5-2.5-2.5z'),
  f(OLIVE, 'M6 5h4v1h-1v1h-2v-1h-1zM7 11h2v1h1v1h-4v-1h1z'),
  l(K, 'M3 1.5h10M3 14.5h10', 2),
)
export const Magnet = icon(
  o(RED, 'M2.5 1.5h4v7l1 1h1l1-1v-7h4v8l-3 4h-5l-3-4z'),
  f(S, 'M3 2h3v3H3zM10 2h3v3h-3z'),
  l(K, 'M3 5.5h3M10 5.5h3'),
)
export const Palette = icon(o(S, 'M1.5 1.5h13v10h-13z'), f(TEAL, 'M3 3h10v7H3z'), f(W, 'M5 5h4v4H5z'), o(S, 'M4.5 13.5h7v1h-7z'), f(K, 'M7 12h2v1H7z'))

// Files
export const FileText = icon(o(W, PAGE), l(K, PAGE_FOLD), l(NAVY, 'M4 7.5h6M4 9.5h8M4 11.5h8'))
export const FilePlus = icon(o(W, PAGE), l(K, PAGE_FOLD))
export const Folder = icon(o(MANILA, 'M1.5 13.5v-10l1-1h4l1 2h7v9z'), l(W, 'M2.5 12.5v-7h11'))
export const FolderOpen = icon(o(OLIVE, 'M1.5 13.5v-10l1-1h4l1 2h5v3'), o(MANILA, 'M1.5 13.5l3-6h11l-3 6z'))
export const Save = icon(o(TEAL, 'M1.5 1.5h13v13h-12l-1-1z'), f(W, 'M4 2h8v6H4z'), f(K, 'M4 10h8v4H4z'), f(S, 'M5 11h3v3H5z'), l(G, 'M5 4.5h6M5 6.5h6'))
export const Copy = icon(o(W, 'M1.5 1.5h6l2 2v7h-8z'), l(NAVY, 'M3 4.5h4M3 6.5h4'), o(W, 'M6.5 5.5h6l2 2v7h-8z'), l(NAVY, 'M8 9.5h5M8 11.5h5'))
export const ClipboardCopy = Copy
export const ClipboardPaste = icon(o(OLIVE, 'M1.5 2.5h10v11h-10z'), o(S, 'M4.5 1.5h4v2h-4z'), o(W, 'M6.5 6.5h8v8h-8z'), l(NAVY, 'M8 9.5h5M8 11.5h5'))
export const Trash2 = icon(l(MAROON, 'M3 3l10 10M13 3L3 13', 2.5))
export const Upload = icon(o(S, 'M1.5 9.5h13v5h-13z'), f(GREEN, 'M12 12h1v1h-1z'), f(NAVY, 'M7 1h2v4h3L8 9 4 5h3z'))
export const Download = icon(o(S, 'M1.5 9.5h13v5h-13z'), f(GREEN, 'M12 12h1v1h-1z'), f(NAVY, 'M7 8h2V5h3L8 1 4 5h3z'))
export const Printer = icon(o(W, 'M4.5 1.5h7v5h-7z'), l(G, 'M6 3.5h4M6 5.5h4'), o(S, 'M1.5 6.5h13v6h-13z'), f(G, 'M2 10h12v2H2z'), o(W, 'M3.5 11.5h9v3h-9z'), f(Y, 'M11 8h2v1h-2z'))
export const BookOpen = icon(o(NAVY, 'M1.5 3.5h13v10h-13z'), f(W, 'M3 2h4l1 1 1-1h4v10H9l-1 1-1-1H3z'), l(K, 'M8 3v10'), l(G, 'M4 5h3M4 7h3M9 5h3M9 7h3'))

// Windows and view
export const PanelRight = icon(o(W, 'M1.5 2.5h13v11h-13z'), f(NAVY, 'M2 3h12v2H2z'), f(S, 'M10 5h4v8h-4z'), l(K, 'M9.5 5v8'))
export const Maximize = icon(o(W, 'M1.5 2.5h13v11h-13z'), f(NAVY, 'M2 3h12v2H2z'), f(K, 'M4 9l2-2v4zM12 9l-2-2v4zM6 8.5h4v1H6z'))
export const Focus = icon(l(NAVY, 'M1.5 1.5h9v9h-9z', 1, '2 1'), o(CYAN, 'M6.5 5.5h3l2 2v2l-2 2h-3l-2-2v-2z'), l(K, 'M11 11l4 4', 2))
export const TurnView = icon(o(W, 'M6.5 6.5h8v8h-8z'), l(NAVY, 'M8 9.5h5M8 11.5h5'), l(GREEN, 'M10 3H5L3 5v5', 2), f(GREEN, 'M0 8h6l-3 4z'))
export const Layers = icon(o(S, 'M1.5 1.5h8v7h-8z'), f(NAVY, 'M2 2h7v2H2z'), o(S, 'M3.5 4.5h8v7h-8z'), f(NAVY, 'M4 5h7v2H4z'), o(W, 'M5.5 7.5h9v7h-9z'), f(NAVY, 'M6 8h8v2H6z'))
export const Eye = icon(o(W, 'M1.5 8.5l3-3h1l1-1h3l1 1h1l3 3-3 3h-1l-1 1h-3l-1-1h-1z'), f(BLUE, 'M6 6h4v5H6z'), f(K, 'M7 7h2v3H7z'))
export const EyeOff = icon(o(S, 'M1.5 8.5l3-3h1l1-1h3l1 1h1l3 3-3 3h-1l-1 1h-3l-1-1h-1z', G), l(MAROON, 'M2 14L14 2', 2))
export const CircleHelp = icon(o(W, 'M4.5 1.5h7l3 3v5l-3 3h-3l-3 3v-3h-1l-3-3v-5z'), l(BLUE, 'M6 5V4h4v3H8v1.5M8 10v1', 2))
export const Info = icon(o(W, 'M4.5 1.5h7l3 3v5l-3 3h-3l-3 3v-3h-1l-3-3v-5z'), f(BLUE, 'M7 3h2v2H7zM6 6h3v4h1v1H6v-1h1V7H6z'))
export const AlertTriangle = icon(o(Y, 'M8 1.5l6.5 13h-13z'), f(K, 'M7 5h2v5H7zM7 11h2v2H7z'))
export const CheckCircle2 = icon(o(W, 'M4.5 1.5h7l3 3v7l-3 3h-7l-3-3v-7z'), l(GREEN, 'M4 8l3 3 5-6', 2))

// Going, undoing, repeating
export const Undo2 = icon(l(NAVY, 'M4 6h6l3 3v2l-2 2H6', 2), f(NAVY, 'M6 1v10L1 6z'))
export const Redo2 = icon(l(NAVY, 'M12 6H6L3 9v2l2 2h5', 2), f(NAVY, 'M10 1v10l5-5z'))
export const RotateCw = icon(l(GREEN, 'M11 4H6L3 7v3l3 3h4l3-3', 2), f(GREEN, 'M10 0v8l5-4z'))
export const RefreshCw = RotateCw
export const RotateCcw = icon(l(GREEN, 'M5 4h5l3 3v3l-3 3H6l-3-3', 2), f(GREEN, 'M6 0v8L1 4z'))
export const ChevronDown = icon(f(INK, 'M4 6h8v1h-1v1h-1v1H9v1H7V9H6V8H5V7H4z'))
export const ChevronRight = icon(f(INK, 'M6 4h1v1h1v1h1v1h1v2H9v1H8v1H7v1H6z'))
export const ChevronLeft = icon(f(INK, 'M10 4H9v1H8v1H7v1H6v2h1v1h1v1h1v1h1z'))
export const ArrowUp = icon(f(INK, 'M7 14V7H4V6h1V5h1V4h1V3h2v1h1v1h1v1h1v1H9v7z'))
export const ArrowDown = icon(f(INK, 'M7 2v7H4v1h1v1h1v1h1v1h2v-1h1v-1h1v-1h1V9H9V2z'))
export const Play = icon(f(INK, 'M4 3h2v1h2v1h2v1h2v1h2v2h-2v1h-2v1H8v1H6v1H4z'))
export const Pause = icon(f(INK, 'M4 3h3v10H4zM9 3h3v10H9z'))
export const Stop = icon(f(INK, 'M3 3h10v10H3z'))
export const StepForward = icon(f(INK, 'M1 3h2v1h2v1h2v1h2v1h2v2H9v1H7v1H5v1H3v1H1zM12 3h3v10h-3z'))
export const MoreHorizontal = icon(f(INK, 'M2 7h2v2H2zM7 7h2v2H7zM12 7h2v2h-2z'))
export const Check = icon(f(INK, 'M3 7h1v1h1v1h1v1h1V9h1V8h1V7h1V6h1V5h1V4h1v3h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4v-1H3z'))
export const X = icon(l(INK, 'M4 4l8 8M12 4l-8 8', 2))
export const Plus = icon(f(INK, 'M7 3h2v4h4v2H9v4H7V9H3V7h4z'))
export const Cable = icon(l(K, 'M1 8h4M11 8h4', 2), o(S, 'M4.5 4.5h4v7h-4z'), o(Y, 'M8.5 5.5h3v5h-3z'))

// Shapes and arranging
export const Square = icon(o(CYAN, 'M2.5 3.5h11v9h-11z'))
export const Circle = icon(o(CYAN, 'M5.5 2.5h5l3 3v5l-3 3h-5l-3-3v-5z'))
export const Hexagon = icon(o(CYAN, 'M4.5 2.5h7l3 5.5-3 5.5h-7L1.5 8z'))
export const Star = icon(o(Y, 'M8 1.5l2 4.5h4.5l-3.5 3.5 1.5 5L8 11.5l-4.5 3 1.5-5L1.5 6H6z'))
export const Spline = icon(l(K, 'M3 13V8l3-4h7'), f(BLUE, NODE(1, 12)), f(BLUE, NODE(12, 2)), f(RED, NODE(2, 4)))
export const Link2 = icon(l(NAVY, 'M2 5h6v5H2z', 2), l(TEAL, 'M8 7h6v5H8z', 2))
export const Group = icon(o(CYAN, 'M3.5 3.5h6v5h-6z'), o(Y, 'M7.5 6.5h5v6h-5z'), f(K, 'M0 0h3v3H0zM13 0h3v3h-3zM0 13h3v3H0zM13 13h3v3h-3z'))
export const Ungroup = icon(o(CYAN, 'M1.5 1.5h6v5h-6z'), o(Y, 'M8.5 9.5h6v5h-6z'), l(K, 'M10 3.5h4v4M2 9v3.5h4', 1, '1 1'))
export const BoxSelect = icon(l(K, 'M2.5 2.5h11v11h-11z', 1, '2 1'))
export const CirclePlus = icon(o(W, 'M5.5 1.5h5l4 4v5l-4 4h-5l-4-4v-5z'), f(NAVY, 'M7 4h2v3h3v2H9v3H7V9H4V7h3z'))
export const FlipHorizontal = icon(o(CYAN, 'M1.5 13.5v-10l4 10z'), o(W, 'M14.5 13.5v-10l-4 10z'), l(K, 'M8 1v14', 1, '2 1'))
export const FlipVertical = icon(o(CYAN, 'M2.5 1.5h10l-10 4z'), o(W, 'M2.5 14.5h10l-10-4z'), l(K, 'M1 8h14', 1, '2 1'))
export const AlignStartVertical = icon(l(K, 'M1.5 1v14'), o(CYAN, 'M3.5 3.5h10v3h-10z'), o(Y, 'M3.5 9.5h6v3h-6z'))
export const AlignCenterVertical = icon(l(K, 'M8.5 1v14'), o(CYAN, 'M2.5 3.5h12v3h-12z'), o(Y, 'M5.5 9.5h6v3h-6z'))
export const AlignEndVertical = icon(l(K, 'M14.5 1v14'), o(CYAN, 'M2.5 3.5h10v3h-10z'), o(Y, 'M6.5 9.5h6v3h-6z'))
export const AlignStartHorizontal = icon(l(K, 'M1 1.5h14'), o(CYAN, 'M3.5 3.5h3v10h-3z'), o(Y, 'M9.5 3.5h3v6h-3z'))
export const AlignCenterHorizontal = icon(l(K, 'M1 8.5h14'), o(CYAN, 'M3.5 2.5h3v12h-3z'), o(Y, 'M9.5 5.5h3v6h-3z'))
export const AlignEndHorizontal = icon(l(K, 'M1 14.5h14'), o(CYAN, 'M3.5 2.5h3v10h-3z'), o(Y, 'M9.5 6.5h3v6h-3z'))
export const Dices = icon(o(W, 'M2.5 2.5h11v11h-11z'), f(MAROON, 'M4 4h2v2H4zM10 4h2v2h-2zM7 7h2v2H7zM4 10h2v2H4zM10 10h2v2h-2z'))
export const Stamp = icon(o(MAROON, 'M6.5 1.5h3v6h3v3h-9v-3h3z'), f(K, 'M2 12h12v2H2z'))
