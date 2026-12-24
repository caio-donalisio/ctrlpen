// How long the open page and its whole print will take, beside the Plot button. Worked out again once the page has been
// left alone for a moment, since it takes planning the whole plot.
import { useEffect, useState } from 'react'
import { generationStatus } from '../api'
import { printDuration } from '../print/duration'
import { estimateMs, estimateOtherSheetsMs } from '../print/printTab'
import { useDoc } from '../store/document'

const SETTLE_MS = 600

export function PlotEstimate() {
  const elements = useDoc((s) => s.elements)
  const profile = useDoc((s) => s.profile)
  const fiducial = useDoc((s) => s.fiducial)
  const [ms, setMs] = useState<number | null>(null)
  const [allMs, setAllMs] = useState<number | null>(null)

  useEffect(() => {
    setMs(null)
    setAllMs(null)
    if (elements.length === 0) return
    let current = true
    let timer = 0
    const later = () => {
      timer = window.setTimeout(() => {
        const { busy, errors } = generationStatus()
        if (errors.length > 0) return
        if (busy) return later() // photos are still being traced
        const estimate = async () => {
          const page = await estimateMs()
          if (!current || page === null) return
          setMs(page)
          const others = await estimateOtherSheetsMs(() => current)
          if (current && others !== null) setAllMs(page + others)
        }
        estimate().catch((e) => console.warn('[plot] no estimate', e))
      }, SETTLE_MS)
    }
    later()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [elements, profile, fiducial])

  return (
    // Always there and always as wide, so the buttons stay put when the time arrives.
    <span
      data-ui="estimate"
      className="w-[14rem] shrink-0 text-right text-xs max-sm:hidden"
      title="Estimated plotting time of this page and of the whole print, without pen changes"
    >
      {ms ? printDuration(ms, allMs) : ''}
    </span>
  )
}
