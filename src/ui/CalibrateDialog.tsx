// Calibration, opened from the toolbar's ... menu: draw a test, look at the paper, answer one question.
// It steps aside while the plotter draws, and comes back with the question.
import { useMemo, useState } from 'react'
import type { GrblProfile } from '../core/types'
import { validateProfile } from '../core/profileValidation'
import { estimateGrblMs } from '../print/autoPlot'
import {
  calibrationTape,
  correctedStretch,
  FILL_GAPS,
  LIFT_WAITS,
  PAIR_GAPS,
  safeSpeed,
  safeWait,
  sheetFor,
  SIDE_MM,
  STRIP_SPEEDS,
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
  const Question = { speed: SpeedQuestion, size: SizeQuestion, line: LineQuestion, lift: LiftQuestion }[step]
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
    const of = (test: CalibrationTest) => duration(estimateGrblMs(calibrationTape(test, profile), profile))
    return { speed: of('speed'), size: of('size'), line: of('line'), lift: of('lift') }
  }, [profile])

  const sheet = sheetFor(profile.bed)
  const problem = !connected
    ? 'Connect the plotter in the side panel first.'
    : validateProfile(profile).length > 0
      ? 'Fix the machine profile first.'
      : !sheet
        ? 'This bed is too small for the tests.'
        : !corner && !profile.homing && isPenAway()
          ? `${PUT_PEN_BACK} Then press Set corner.`
          : null
  const test = (kind: CalibrationTest, title: string, text: string) => (
    <div className="mb-3">
      <SectionTitle>{title}</SectionTitle>
      <p className="mb-1.5 text-sm">{text}</p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!!problem} onClick={() => onDraw(kind)}>
          Draw it ({time[kind]})
        </Button>
        <Button onClick={() => onAnswer(kind)}>Enter result</Button>
      </div>
    </div>
  )
  return (
    <Modal title="Calibrate" onClose={onClose} className="max-w-[34rem]" keepOnOutsideClick>
      <p className="mb-3 text-sm">
        {sheet === 'each'
          ? 'Use a new sheet for each test, and put the pen above its starting corner.'
          : `Each test has its own place on one A4 sheet. Lay it ${sheet === 'upright' ? 'upright' : 'sideways'}, put the pen above its ` +
            'starting corner, press Set corner, and leave the sheet there.'}
      </p>
      {problem && <Banner variant="warn">{problem}</Banner>}
      <div className="gap-x-6 sm:grid sm:grid-cols-2">
      {test('speed', '1. Speed', `Draws ${STRIP_SPEEDS.length} strips, each faster than the one before, to find how fast your plotter can draw well.`)}
      {test('size', '2. Size', `Draws a ${SIDE_MM} mm square twice, to check that sizes are true and nothing slips. Have a ruler ready.`)}
      {test('line', '3. Line thickness', 'Draws pairs of lines and filled blocks, to find how thick your pen draws and how fine a detail it can show.')}
      {profile.pen.mode === 'servo' &&
        test('lift', '4. Pen lift', 'Draws rows of dashes with shorter and shorter waits for the pen, to find how little time each line can take.')}
      </div>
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

function LineQuestion({ onBack, onClose }: QuestionProps) {
  const [pair, setPair] = useState<number | null>(null)
  const [block, setBlock] = useState<number | null>(null)
  const save = () => {
    if (pair === null || block === null) return
    const lineMm = FILL_GAPS[block]
    saved(
      `Line thickness set to ${lineMm} mm. Lines need ${PAIR_GAPS[pair]} mm from middle to middle to stay apart.`,
      saveCalibration({ lineMm }),
    )
    onBack()
  }
  return (
    <Modal title="Calibrate: line thickness" onClose={onClose} className="max-w-[26rem]" keepOnOutsideClick>
      <p className="mb-2 text-sm">Pairs of lines: which is the lowest number with paper showing all the way between its two lines?</p>
      <Numbers name="Closest pair" count={PAIR_GAPS.length} chosen={pair} onChoose={setPair} />
      <p className="mb-2 text-sm">Filled blocks: which is the highest number that is solid, with no paper showing?</p>
      <Numbers name="Last solid block" count={FILL_GAPS.length} chosen={block} onChoose={setBlock} />
      <p className="text-sm text-muted">
        {pair === null || block === null
          ? 'Look closely, or take a photo and zoom in. Let the ink dry first.'
          : `Lines are about ${FILL_GAPS[block]} mm thick. Details closer than ${PAIR_GAPS[pair]} mm run together. It is for this pen and paper: do it again when you change them.`}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" disabled={pair === null || block === null} onClick={save}>
          Save thickness
        </Button>
      </div>
    </Modal>
  )
}

function LiftQuestion({ profile, onBack, onClose }: QuestionProps) {
  const [lower, setLower] = useState<number | null>(null)
  const [raise, setRaise] = useState<number | null>(null)
  const waits =
    lower === null || raise === null ? null : { lowerMs: safeWait(LIFT_WAITS[lower]), raiseMs: safeWait(LIFT_WAITS[raise]) }
  const [first, second] = sheetFor(profile.bed) === 'upright' ? ['Upper', 'Lower'] : ['Left', 'Right']
  const now = profile.pen.mode === 'servo' ? profile.pen.lowerMs + profile.pen.raiseMs : 0
  const save = () => {
    if (!waits) return
    saved(`The pen now waits ${waits.lowerMs} ms after lowering and ${waits.raiseMs} ms after raising.`, saveCalibration({ waits }))
    onBack()
  }
  return (
    <Modal title="Calibrate: pen lift" onClose={onClose} className="max-w-[26rem]" keepOnOutsideClick>
      <p className="mb-2 text-sm">
        {first} group: which is the highest number whose dashes are all as long as those in row 1, with no start missing?
      </p>
      <Numbers name="Last row with whole dashes" count={LIFT_WAITS.length} chosen={lower} onChoose={setLower} />
      <p className="mb-2 text-sm">{second} group: which is the highest number with clean gaps, and no line dragged between the dashes?</p>
      <Numbers name="Last row with clean gaps" count={LIFT_WAITS.length} chosen={raise} onChoose={setRaise} />
      <p className="text-sm text-muted">
        {waits
          ? `Waits ${waits.lowerMs} ms after lowering and ${waits.raiseMs} ms after raising, a little longer to be safe. ` +
            `That is ${waits.lowerMs + waits.raiseMs} ms for each line. It is ${now} now.`
          : 'If even row 1 looks bad, waiting is not the problem: check the height of the pen and that it moves freely.'}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" disabled={!waits} onClick={save}>
          Save waits
        </Button>
      </div>
    </Modal>
  )
}

/** One choice among numbers written on the paper. */
function Numbers({ name, count, chosen, onChoose }: {
  name: string
  count: number
  chosen: number | null
  onChoose: (i: number) => void
}) {
  return (
    <div role="radiogroup" aria-label={name} className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
      {Array.from({ length: count }, (_, i) => (
        <label key={i} className="flex items-center gap-1.5 text-sm">
          <input type="radio" name={name} checked={chosen === i} onChange={() => onChoose(i)} /> {i + 1}
        </label>
      ))}
    </div>
  )
}
