// The Preferences tab: app-wide (not per-document) settings — appearance and automatic
// plotting.
import { AppWindow, Moon, Monitor, Sun } from 'lucide-react'
import { useTheme, type Theme } from '../../store/theme'
import { useAutoPlot } from '../../store/autoPlot'
import { Field, SectionTitle, cx } from '../primitives'
import { Num } from './controls'

// App-wide preferences (not document state) — currently just appearance. Lives in its own inspector
// tab so it's discoverable without crowding the per-element / per-machine panels.
const THEME_OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: 'win95', label: 'Windows 95', Icon: AppWindow },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'system', label: 'System', Icon: Monitor },
  { value: 'dark', label: 'Dark', Icon: Moon },
]

/** What happens after a print from another Windows app. */
function PrintingPrefs() {
  const { enabled, seconds, setEnabled, setSeconds } = useAutoPlot()
  return (
    <>
      <SectionTitle title="Applies to pages printed to the plotter from other apps.">Printing</SectionTitle>
      <Field label="Plot automatically">
        <input
          type="checkbox"
          className="h-4 w-4 justify-self-start"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
      </Field>
      {enabled && (
        <>
          <Num label="Countdown (s)" title="Time to cancel before the pen moves. 0 starts at once."
            value={seconds} step={1} onChange={setSeconds} />
          <p className="text-xs text-muted">
            {seconds === 0
              ? 'Prints start at once, with no time to cancel. '
              : `Prints start after ${seconds} seconds. `}
            Always leave paper in place and the pen on its starting corner.
          </p>
        </>
      )}
    </>
  )
}

export function PreferencesSection() {
  const theme = useTheme((s) => s.theme)
  const setTheme = useTheme((s) => s.setTheme)
  return (
    <>
      <SectionTitle>Appearance</SectionTitle>
      <Field label="Theme" full>
        <div
          role="radiogroup"
          aria-label="Theme"
          className="grid grid-cols-2 gap-0.5 rounded-md border border-border bg-bg p-0.5"
        >
          {THEME_OPTIONS.map(({ value, label, Icon }) => (
            <button
              key={value}
              role="radio"
              aria-checked={theme === value}
              title={`${label} theme`}
              onClick={() => setTheme(value)}
              className={cx(
                'flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-medium',
                'transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/45',
                theme === value
                  ? 'bg-surface text-text shadow-panel'
                  : 'text-muted hover:text-text',
              )}
            >
              <Icon size={14} aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </Field>
      <PrintingPrefs />
    </>
  )
}
