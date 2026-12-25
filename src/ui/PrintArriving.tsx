// Says that a print has arrived while its pages are turned into pen lines, which takes seconds for each
// scanned page. The app stays in use behind it.
import { useArriving } from '../store/arriving'
import { Hourglass } from './icons'

export function PrintArriving() {
  const print = useArriving((s) => s.print)
  if (!print) return null
  const { page, pages } = print
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-4">
      <div
        role="status"
        data-ui="arriving"
        className="w-[min(21rem,92vw)] border border-border bg-surface p-4 text-sm shadow-panel"
      >
        <p className="mb-3 flex items-center gap-3">
          <Hourglass data-ui="hourglass" />
          <span>
            <strong className="block">Your print has arrived</strong>
            {pages > 1 ? `Turning page ${page} of ${pages} into pen lines…` : 'Turning it into pen lines…'}
          </span>
        </p>
        {/* Pages can take very different times, so the bar only fills with whole ones. */}
        <div data-ui="progress" data-running={pages > 1 ? undefined : ''} aria-hidden>
          <div className="h-full" style={pages > 1 ? { width: `${((page - 0.5) / pages) * 100}%` } : undefined} />
        </div>
      </div>
    </div>
  )
}
