// The window title bar of the Windows 95 look. The other looks carry the name in the toolbar.
import { useDocuments } from '../store/documents'
import { useTheme } from '../store/theme'
import { LogoMark, Wordmark } from './Brand'

export function TitleBar() {
  const theme = useTheme((s) => s.theme)
  const name = useDocuments((s) => s.activeName)
  // Still a grid row, only empty: the app's rows are counted with it.
  if (theme !== 'win95') return <div className="col-span-full" />
  return (
    <div data-ui="titlebar" className="col-span-full flex min-w-0 items-center gap-2">
      <LogoMark className="shrink-0" />
      <Wordmark className="shrink-0" />
      <span className="truncate">- {name.trim() || 'Untitled'}</span>
    </div>
  )
}
