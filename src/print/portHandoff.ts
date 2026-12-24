// Every print opens a new tab, but only one tab can hold the plotter's USB port. A tab that is
// about to plot asks the others to let go; one that is plotting refuses.
const CHANNEL = 'pp-port'

export function answerPortRequests(tab: { isBusy(): boolean; release(): Promise<void> }): () => void {
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = async (e: MessageEvent) => {
    if (e.data !== 'ask') return
    if (tab.isBusy()) channel.postMessage('busy')
    else await tab.release()
  }
  return () => channel.close()
}

/** Resolves after `waitMs`, which gives the other tab time to close the port. */
export function askForPort(waitMs = 700): Promise<'free' | 'busy'> {
  const channel = new BroadcastChannel(CHANNEL)
  return new Promise((resolve) => {
    const finish = (result: 'free' | 'busy') => {
      clearTimeout(timer)
      channel.close()
      resolve(result)
    }
    const timer = setTimeout(() => finish('free'), waitMs)
    channel.onmessage = (e: MessageEvent) => {
      if (e.data === 'busy') finish('busy')
    }
    channel.postMessage('ask')
  })
}
