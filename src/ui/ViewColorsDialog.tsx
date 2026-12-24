// Colours of the paper and the background, opened from the toolbar's ... menu.
import { DEFAULT_VIEW_COLORS, useViewColors } from '../store/viewColors'
import { Button, Field, Modal } from './primitives'

export function ViewColorsDialog({ onClose }: { onClose: () => void }) {
  const { paper, background, change } = useViewColors()
  const picker = (label: string, value: string, set: (color: string) => void) => (
    <Field label={label}>
      <input
        type="color"
        value={value}
        onChange={(e) => set(e.target.value)}
        className="h-8 w-full cursor-pointer border border-border bg-surface p-0.5"
      />
    </Field>
  )
  return (
    <Modal title="Paper and background" onClose={onClose} className="max-w-[20rem]" aside>
      {picker('Paper', paper, (paper) => change({ paper }))}
      {picker('Background', background, (background) => change({ background }))}
      <p className="my-2 text-xs">Only how the page looks on screen. Nothing extra is drawn.</p>
      <div className="mt-4 flex justify-between gap-2">
        <Button onClick={() => change(DEFAULT_VIEW_COLORS)}>Back to default</Button>
        <Button variant="primary" onClick={onClose}>
          OK
        </Button>
      </div>
    </Modal>
  )
}
