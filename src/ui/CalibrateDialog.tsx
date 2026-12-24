// Calibration, opened from the toolbar's ... menu: draw a test, look at the paper, answer one question.
// It steps aside while the plotter draws, and comes back with the question.
import { useMemo, useState } from 'react'
import { planGrblTape } from '../core/pipeline/grblTape'
import type { GrblProfile } from '../core/types'
import { validateProfile } from '../core/profileValidation'
import { estimateGrblMs } from '../print/autoPlot'
import {
  CALIBRATION_FITS,
  correctedStretch,
  safeSpeed,
  SIDE_MM,
  STRIP_SPEEDS,
  testDrawing,
  type CalibrationTest,
} from '../print/calibration'
import { duration } from '../print/duration'
import { isPenAway, PUT_PEN_BACK } from '../print/penAway'
import { saveCalibration } from '../print/saveCalibration'
import { useDoc } from '../store/document'
import { usePlotSession } from '../store/plotSession'
import { useSerial } from '../store/serial'
import { toast } from '../store/toast'
import { Num } from './inspector/controls'
import { Banner, Button, Modal, SectionTitle } from './primitives'

export function CalibrateDialog({ onClose }: { onClose: () => void }) {
  const profile = useDoc((s) => s.profile)
  const [step, setStep] = useState<'choose' | 'drawing' | CalibrationTest>('choose')
  if (profile.kind !== 'grbl' || step === 'drawing') return null

  const draw = async (test: CalibrationTest) => {
    setStep('drawing')
    const result = await usePlotSession.getState().calibrate(test)
    setStep(result === 'done' ? test : 'choose')
  }
  if (step === 'choose') return <Choose profile={profile} onDraw={(t) => void draw(t)} onAnswer={setStep} onClose={onClose} />
  const Question = step === 'speed' ? SpeedQuestion : SizeQuestion
  return <Question profile={profile} onBack={() => setStep('choose')} onClose={onClose} />
}

function Choose({ profile, onDraw, onAnswer, onClose }: {
  profile: GrblProfile
  onDraw: (test: CalibrationTest) => void
  onAnswer: (test: CalibrationTest) => void
  onClose: () => void
}) {
  const connected = useSerial((s) => s.connected)
  const corner = useSerial((s) => s.corner)
  const setCorner = useSerial((s) => s.setCorner)
  const time = useMemo(() => {
    const of = (test: CalibrationTest) => duration(estimateGrblMs(planGrblTape(testDrawing(test, profile), profile), profile))
    return { speed: of('speed'), size: of('size') }
  }, [profile])

  const { width, height } = CALIBRATION_FITS
  const problem = !connected
    ? 'Connect the plotter in the side panel first.'
    : validateProfile(profile).length > 0
      ? 'Fix the machine profile first.'
      : profile.bed.width < width || profile.bed.height < height
        ? `The tests need a bed of at least ${width} × ${height} mm.`
        : !corner && !profile.homing && isPenAway()
          ? `${PUT_PEN_BACK} Then press Set corner.`
          : null
  const test = (kind: CalibrationTest, title: string, text: string) => (
    <>
      <SectionTitle>{title}</SectionTitle>
      <p className="mb-2 text-sm">{text}</p>
      <div className="mb-3 flex gap-2">
        <Button variant="primary" disabled={!!problem} onClick={() => onDraw(kind)}>
          Draw it ({time[kind]})
        </Button>
        <Button onClick={() => onAnswer(kind)}>I have it on paper</Button>
      </div>
    </>
  )
  return (
    <Modal title="Calibrate" onClose={onClose} className="max-w-[26rem]" keepOnOutsideClick>
      <p className="mb-3 text-sm">
        Use a clean sheet, A5 or larger, and put the pen above its starting corner. Use a new sheet for each test.
      </p>
      {problem && <Banner variant="warn">{problem}</Banner>}
      {test('speed', '1. Speed', `Draws ${STRIP_SPEEDS.length} strips, each faster than the one before, to find how fast your plotter can draw well.`)}
      {test('size', '2. Size', `Draws a ${SIDE_MM} mm square twice, to check that sizes are true and nothing slips. Have a ruler ready.`)}
      <div className="mt-4 flex justify-end gap-2">
        {!profile.homing && (
          <Button disabled={!connected} onClick={() => void setCorner()}>
            {corner ? 'Set corner again' : 'Set corner'}
          </Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </div>
    </Modal>
  )
}

interface QuestionProps {
  profile: GrblProfile
  onBack: () => void
  onClose: () => void
}

const saved = (what: string, name: string) =>
  toast.success(`${what} Saved in the profile "${name}" for this page and new prints. Pages already open keep their settings.`)

function SpeedQuestion({ profile, onBack, onClose }: QuestionProps) {
  const [strip, setStrip] = useState<number | null>(null)
  const speed = strip === null ? null : safeSpeed(STRIP_SPEEDS[strip])
  const save = () => {
    if (speed === null) return
    saved(`Draw speed set to ${speed} mm/min.`, saveCalibration({ feeds: { ...profile.feeds, draw: speed } }))
    onBack()
  }
  return (
    <Modal title="Calibrate: speed" onClose={onClose} className="max-w-[26rem]" keepOnOutsideClick>
      <p className="mb-2 text-sm">
        Which is the highest number that still looks good? Look for straight lines, sharp corners, closed circles
        and no gaps in the ink.
      </p>
      <div role="radiogroup" aria-label="Best strip" className="mb-3 grid grid-cols-2 gap-1">
        {STRIP_SPEEDS.map((v, i) => (
          <label key={v} className="flex items-center gap-2 text-sm">
            <input type="radio" name="strip" checked={strip === i} onChange={() => setStrip(i)} />
            <span>
              <strong>{i + 1}</strong> ({v} mm/min)
            </span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted">
        {speed === null
          ? 'If even number 1 looks bad, speed is not the problem: check the pen, its holder and the belts.'
          : `Sets the draw speed to ${speed} mm/min, a little slower to be safe. It is ${profile.feeds.draw} now.`}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" disabled={speed === null} onClick={save}>
          Save speed
        </Button>
      </div>
    </Modal>
  )
}

function SizeQuestion({ profile, onBack, onClose }: QuestionProps) {
  const [same, setSame] = useState<boolean | null>(null)
  const [a, setA] = useState(SIDE_MM)
  const [b, setB] = useState(SIDE_MM)
  const stretch = correctedStretch(profile.stretch, { a, b })
  const exact = a === SIDE_MM && b === SIDE_MM
  const save = () => {
    if (!stretch) return
    if (exact) toast.success('Sizes are true, so nothing had to change.')
    else saved('Sizes corrected. Draw the square again to check.', saveCalibration({ stretch }))
    onBack()
  }
  return (
    <Modal title="Calibrate: size" onClose={onClose} className="max-w-[26rem]" keepOnOutsideClick>
      <p className="mb-2 text-sm">The square was drawn twice. Do both lie exactly on each other?</p>
      <div role="radiogroup" aria-label="Both squares match" className="mb-3 flex gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="same" checked={same === true} onChange={() => setSame(true)} /> Yes, one line
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="same" checked={same === false} onChange={() => setSame(false)} /> No, two lines
        </label>
      </div>
      {same === false && (
        <Banner variant="warn">
          Something slipped, so measuring would not help yet. Tape the paper down, check that the pen sits firmly in
          its holder, tighten the belts, and draw the square again.
        </Banner>
      )}
      {same && (
        <>
          <p className="mb-2 text-sm">Measure the two sides marked A and B, from the middle of one line to the middle of the other.</p>
          <Num label="Side A (mm)" value={a} step={0.1} onChange={setA} />
          <Num label="Side B (mm)" value={b} step={0.1} onChange={setB} />
          {!stretch && (
            <Banner variant="warn">
              That is too far from {SIDE_MM} mm to correct here. Measure again. If it is right, the plotter's own steps
              per mm ($100 and $101) are wrong.
            </Banner>
          )}
        </>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" disabled={!same || !stretch} onClick={save}>
          Save size
        </Button>
      </div>
    </Modal>
  )
}
