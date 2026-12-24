// The window title bar: the app's name and the open document.
import { useDocuments } from '../store/documents'
import { LogoMark, Wordmark } from './Brand'

export function TitleBar() {
  const name = useDocuments((s) => s.activeName)
  return (
    <div data-ui="titlebar" className="col-span-full flex min-w-0 items-center gap-2">
      <LogoMark className="shrink-0" />
      <Wordmark className="shrink-0" />
      <span className="truncate">- {name.trim() || 'Untitled'}</span>
    </div>
  )
}
