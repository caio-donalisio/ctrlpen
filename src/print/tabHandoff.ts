// One tab for all prints. The print helper can only ask the browser to open an address, which makes
// a new tab. That tab offers its print to one that is already open and closes itself if it is taken.
const CHANNEL = 'pp-prints'
const QUEUE_KEY = 'pp-queue'
const RETRY_MS = 500

type Message =
  | { type: 'who' }
  | { type: 'here'; tab: string }
  | { type: 'take'; tab: string; job: string }
  | { type: 'taken'; job: string }

/** Receive prints from newly opened tabs. */
export function takePrints(onJob: (id: string) => void): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  const tab = crypto.randomUUID()
  const post = (m: Message) => channel.postMessage(m)
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === 'who') post({ type: 'here', tab })
    else if (data.type === 'take' && data.tab === tab) {
      post({ type: 'taken', job: data.job })
      onJob(data.job)
    }
  }
  return () => channel.close()
}

/** Resolves true once another tab has the print. A tab the browser has put to sleep doesn't answer
 *  in time, so the print then opens here. */
export function offerToOpenTab(job: string, waitMs = 600): Promise<boolean> {
  const channel = new BroadcastChannel(CHANNEL)
  const post = (m: Message) => channel.postMessage(m)
  return new Promise((resolve) => {
    let asked = false
    const finish = (taken: boolean) => {
      clearTimeout(timer)
      channel.close()
      resolve(taken)
    }
    const timer = setTimeout(() => finish(false), waitMs)
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type === 'here' && !asked) {
        asked = true
        post({ type: 'take', tab: data.tab, job })
      } else if (data.type === 'taken' && data.job === job) finish(true)
    }
    post({ type: 'who' })
  })
}

/** Prints that arrived in this tab, opened one at a time and never while the plotter is in use.
 *  Kept in sessionStorage, so a reload doesn't lose the ones still waiting. */
export function printQueue(tab: { isBusy(): boolean; open(id: string): Promise<void>; onWait(): void }) {
  let waiting: string[] = []
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(QUEUE_KEY) ?? '[]')
    if (Array.isArray(saved)) waiting = saved.filter((id) => typeof id === 'string')
  } catch {
    // Nothing usable saved.
  }
  const save = () => {
    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(waiting))
    } catch {
      // Storage blocked: the queue lasts until a reload.
    }
  }

  let running = false
  const resume = async () => {
    if (running) return
    running = true
    while (waiting.length > 0) {
      if (tab.isBusy()) {
        await new Promise((r) => setTimeout(r, RETRY_MS))
        continue
      }
      await tab.open(waiting[0])
      waiting.shift() // only now: opening can take a while, and a reload must not lose it
      save()
    }
    running = false
  }

  return {
    resume: () => void resume(),
    add(id: string) {
      waiting.push(id)
      save()
      if (tab.isBusy()) tab.onWait()
      void resume()
    },
  }
}
