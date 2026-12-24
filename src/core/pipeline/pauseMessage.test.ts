import { expect, it } from 'vitest'
import { pauseLines } from './emit'

it('keeps a pen name from adding commands of its own', () => {
  const lines = pauseLines('M0 ({message})\nM117 {message}', 'Change to Red\r\nG0 X999\u2028) M3 S999 ; $X')
  expect(lines).toHaveLength(2)
  expect(lines.join('\n').split(/[\r\n\u2028]/)).toHaveLength(2)
  // Still one comment, closed only by the template's own bracket.
  expect(lines[0]).toMatch(/^M0 \([^()]*\)$/)
  expect(lines[1]).not.toMatch(/[;()]/)
})

it('leaves an ordinary name as it is', () => {
  expect(pauseLines('M0 ({message})', 'Change to Azul nº 2')).toEqual(['M0 (Change to Azul nº 2)'])
})
