// Moving a dialog by its title bar.
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

/** How much of the title bar always stays on the screen, in px. */
const GRAB_WIDTH = 80
const TITLE_HEIGHT = 30

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

/** The closest place to the wanted one where the window can still be grabbed. */
export function keepReachable(
  wanted: { left: number; top: number; width: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  return {
    left: clamp(wanted.left, GRAB_WIDTH - wanted.width, screen.width - GRAB_WIDTH),
    top: clamp(wanted.top, 0, screen.height - TITLE_HEIGHT),
  }
}

/** `style` goes on the window, `handle` on its title bar. */
export function useWindowDrag(panel: RefObject<HTMLElement | null>) {
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const grab = useRef<{ dx: number; dy: number; homeLeft: number; homeTop: number; width: number } | null>(null)

  // A smaller browser window could leave it outside: put it back where it opened.
  useEffect(() => {
    const home = () => setOffset({ x: 0, y: 0 })
    window.addEventListener('resize', home)
    return () => window.removeEventListener('resize', home)
  }, [])

  const drop = () => {
    grab.current = null
  }
  return {
    style: { transform: `translate(${offset.x}px, ${offset.y}px)` },
    handle: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0 || !panel.current || (e.target as HTMLElement).closest('button')) return
        const box = panel.current.getBoundingClientRect()
        grab.current = {
          dx: e.clientX - box.left,
          dy: e.clientY - box.top,
          homeLeft: box.left - offset.x,
          homeTop: box.top - offset.y,
          width: box.width,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const g = grab.current
        if (!g) return
        const { left, top } = keepReachable(
          { left: e.clientX - g.dx, top: e.clientY - g.dy, width: g.width },
          { width: window.innerWidth, height: window.innerHeight },
        )
        setOffset({ x: left - g.homeLeft, y: top - g.homeTop })
      },
      onPointerUp: drop,
      onPointerCancel: drop,
    },
  }
}
