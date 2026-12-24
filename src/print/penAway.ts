// Whether the last job was cut off with the pen somewhere on the page. Every job counts from where
// the pen is, so starting one from there would run off the bed. Kept over a reload, which is one of
// the ways to cut a job off.
const KEY = 'pp-pen-away'

export function isPenAway(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function setPenAway(away: boolean): void {
  try {
    if (away) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Storage full or blocked: there will be no warning.
  }
}

export const PUT_PEN_BACK =
  'The last job was cut off, so the pen may still be somewhere on the page. Switch the plotter off, move the pen back ' +
  "to the paper's starting corner by hand, switch it on and connect again."
