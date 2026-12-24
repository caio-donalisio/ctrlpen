// The window title bar: the app's name and the open document.
import { useDocuments } from '../store/documents'
import { Wordmark } from './Brand'

export function TitleBar() {
  const name = useDocuments((s) => s.activeName)
  return (
    <div data-ui="titlebar" className="col-span-full flex min-w-0 items-center gap-2">
      <Wordmark className="ml-1 shrink-0" />
      <span className="truncate">- {name.trim() || 'Untitled'}</span>
    </div>
  )
}
