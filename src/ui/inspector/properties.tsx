// The Properties dialog of one element, opened with its pencil. Changes show on the page at once.
import { useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { elementLabel } from '../../elements/registry'
import { useDoc } from '../../store/document'
import { useUI } from '../../store/ui'
import { Button, Field, Modal, controlClass } from '../primitives'
import { ElementControls } from './elementSection'

export function PropertiesDialog() {
  const id = useUI((s) => s.propertiesOf)
  // The controls act on the selection, so the dialog lasts only as long as its element is selected:
  // deleting or duplicating it, or removing a crop, closes it.
  const element = useDoc((s) =>
    id && s.selectedIds.length === 1 && s.selectedIds[0] === id ? s.elements.find((e) => e.id === id) : undefined,
  )
  const setElementName = useDoc((s) => s.setElementName)
  const restoreFirst = useDoc((s) => s.restoreFirst)
  const close = useCallback(() => useUI.getState().setPropertiesOf(null), [])
  const gone = id !== null && !element
  useEffect(() => {
    if (gone) close()
  }, [gone, close])

  if (!element) return null
  return createPortal(
    <Modal title="Properties" onClose={close} className="max-w-[22rem]" aside>
      <div className="max-h-[70vh] overflow-y-auto pr-2">
        <Field label="Title">
          <input
            type="text"
            className={controlClass}
            value={element.name ?? ''}
            placeholder={elementLabel({ ...element, name: undefined })}
            onChange={(e) => setElementName(element.id, e.target.value)}
            onBlur={(e) => setElementName(element.id, e.target.value.trim())}
          />
        </Field>
        <ElementControls />
      </div>
      <div className="mt-4 flex justify-between gap-2">
        <Button
          disabled={!element.first}
          title="Put everything back as it was when this first appeared on the page"
          onClick={() => restoreFirst(element.id)}
        >
          Restore default
        </Button>
        <Button variant="primary" onClick={close}>
          OK
        </Button>
      </div>
    </Modal>,
    document.body,
  )
}
