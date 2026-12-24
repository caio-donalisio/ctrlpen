function inWords(min: number): string {
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}

/** An estimated plotting time in words. */
export function duration(ms: number): string {
  const min = Math.round(ms / 60_000)
  return min < 1 ? 'less than a minute' : `about ${inWords(min)}`
}

/** The time for this page and, if there is more to plot, for the whole print. */
export function printDuration(pageMs: number, allMs: number | null): string {
  if (allMs === null || allMs <= pageMs) return duration(pageMs)
  return `${duration(pageMs)} (all: ${inWords(Math.max(1, Math.round(allMs / 60_000)))})`
}
