/** An estimated plotting time in words. */
export function duration(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return 'less than a minute'
  if (min < 60) return `about ${min} min`
  return `about ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`
}
