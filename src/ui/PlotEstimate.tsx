// How long the open page will take, beside the Plot button. Worked out again once the page has been
// left alone for a moment, since it takes planning the whole plot.
import { useEffect, useState } from 'react'
import { generationStatus } from '../api'
import { duration } from '../print/duration'
import { estimateMs } from '../print/printTab'
import { useDoc } from '../store/document'

const SETTLE_MS = 600

export function PlotEstimate() {
  const elements = useDoc((s) => s.elements)
  const profile = useDoc((s) => s.profile)
  const fiducial = useDoc((s) => s.fiducial)
  const [ms, setMs] = useState<number | null>(null)

  useEffect(() => {
    setMs(null)
    if (elements.length === 0) return
    let current = true
    let timer = 0
    const later = () => {
      timer = window.setTimeout(() => {
        const { busy, errors } = generationStatus()
        if (errors.length > 0) return
        if (busy) return later() // photos are still being traced
        estimateMs().then(
          (value) => current && setMs(value),
          (e) => console.warn('[plot] no estimate', e),
        )
      }, SETTLE_MS)
    }
    later()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [elements, profile, fiducial])

  if (!ms) return null
  return (
    <span className="whitespace-nowrap text-xs max-sm:hidden" title="Estimated plotting time, without pen changes">
      {duration(ms)}
    </span>
  )
}
