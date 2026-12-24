// Per-element generation feedback banner (progress, error + retry).
import { useGeneration, regenerate } from '../../core/generation'
import { Banner } from '../primitives'

/** Per-element generation feedback: progress, or an error with
 *  retry. Generation runs in a worker; the element keeps showing its previous ink meanwhile. */
export function GenerationNote({ id }: { id: string }) {
  const status = useGeneration((s) => s.status[id])
  // A failure is a persistent, actionable state → a normal banner (it doesn't flash in and out).
  if (status?.phase === 'error') {
    return (
      <Banner
        variant="warn"
        action={
          <button
            className="shrink-0 font-medium underline underline-offset-2 hover:no-underline"
            onClick={() => regenerate(id)}
          >
            Retry
          </button>
        }
      >
        ⚠ Generation failed{status.message ? `: ${status.message}` : ''}
      </Banner>
    )
  }
  // Loading / generating flash in and out — a live re-trace fires on every edit. Keep this a
  // fixed-height, single-line slot so showing or clearing the label never reflows the inspector.
  const text =
    status?.phase === 'generating' ? '✎ Generating…' : ''
  return (
    <p className="mb-2 h-4 truncate text-xs text-muted" aria-live="polite">
      {text && <span className="animate-pulse">{text}</span>}
    </p>
  )
}
