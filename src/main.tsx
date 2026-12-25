import './core/randomUUID' // shim crypto.randomUUID for insecure (LAN-IP HTTP) origins — must be first
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { initWasm } from './core/wasm'
import { initDocuments } from './store/documents'
import { openExample } from './store/example'
import { installApi } from './api'
import { printJobId } from './print/inbox'
import { initPrintTab } from './print/printTab'
import { offerToOpenTab } from './print/tabHandoff'
import { Button } from './ui/primitives'
import './index.css'
import './win95.css'

// Instantiate WASM before the first render. After this resolves, the crate's exported
// functions are synchronous, so element generation and the canvas stay synchronous.
const root = createRoot(document.getElementById('root')!)

initWasm().then(
  async () => {
    const print = printJobId(location.search)
    if (print && (await offerToOpenTab(print))) {
      // Browsers let a tab close itself while it has no history. If one refuses, say what happened.
      window.close()
      root.render(
        <p className="p-6 text-sm text-text">This print opened in your other CtrlPen tab. You can close this one.</p>,
      )
      return
    }
    // Restore this tab's document (or start a blank one) + start autosave before first paint.
    initDocuments()
    initPrintTab(location.search)
    void openExample(location.search)
    // Drop ?print= so a reload doesn't import the same print again, and ?example with it.
    const params = new URLSearchParams(location.search)
    if (params.has('print') || params.has('example')) history.replaceState(null, '', location.pathname)
    installApi() // the public window.kurvengefahr surface (userscripts)
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  },
  (err) => {
    // The app never rendered — a small self-contained failure screen (index.css is loaded, so the
    // theme tokens and the pre-paint dark class apply).
    root.render(
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-6 text-center text-text">
        <h1 className="text-lg font-semibold">CtrlPen couldn't start</h1>
        <p className="max-w-md text-sm text-muted">
          The geometry engine (WebAssembly) failed to load — usually a network hiccup, sometimes a
          very old browser.
        </p>
        <Button variant="primary" onClick={() => location.reload()}>
          Reload
        </Button>
        <code className="max-w-md break-all text-xs text-faint">{String(err)}</code>
      </div>,
    )
  },
)
