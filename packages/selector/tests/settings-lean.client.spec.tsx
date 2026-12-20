// @vitest-environment jsdom
/**
 * G 组契约（plan cci-breakpoint-hot-compression Phase 6, task_63 / spec F6）。
 *
 * Four rules that must not regress:
 *   1. Every lean key is editable here (surface tri-state, ratio, three
 *      switches, deny list) and writes through the shared patch path.
 *   2. The ratio field refuses an out-of-range value and names the key.
 *   3. The deny list is parsed, deduped and capped; per-name badges come from
 *      the live read-back, and a blocked name never renders as done.
 *   4. Both timing hints exist (row config = restart, tool mask/prompts = next).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseDenyList, SettingsLean, type LeanValues } from '../src/client/settings-lean.tsx'

afterEach(cleanup)

const t = (key: string): string => key

const VALUES: LeanValues = {
  leanSurface: 'auto',
  leanPromptFree: true,
  leanToolDeny: ['context_compression_probe', 'context_compression_shallow', 'context_compression_discard'],
  leanCompactRatio: 0.25,
  leanCompactImmediate: false,
  leanNoPtc: true,
}

function renderLean(overrides: Partial<Parameters<typeof SettingsLean>[0]> = {}) {
  const save = vi.fn(() => Promise.resolve())
  const settle = (operation: () => Promise<void>): void => { void operation().catch(() => undefined) }
  const props = { values: VALUES, disabled: false, save, settle, t, ...overrides }
  render(<SettingsLean {...props} />)
  return { save }
}

describe('SettingsLean (G 组)', () => {
  it('renders every lean control and both timing hints', () => {
    renderLean()
    expect(screen.getByLabelText('lean.surfaceLabel')).toBeTruthy()
    expect(screen.getByLabelText('lean.ratioLabel')).toBeTruthy()
    expect(screen.getByLabelText('lean.promptFreeLabel')).toBeTruthy()
    expect(screen.getByLabelText('lean.immediateLabel')).toBeTruthy()
    expect(screen.getByLabelText('lean.noPtcLabel')).toBeTruthy()
    expect(screen.getByLabelText('lean.denyLabel')).toBeTruthy()
    expect(screen.getByText('lean.restartHint')).toBeTruthy()
    expect(screen.getByText('lean.notSidecar')).toBeTruthy()
  })

  it('writes the surface tri-state and the three switches', () => {
    const { save } = renderLean()
    fireEvent.change(screen.getByLabelText('lean.surfaceLabel'), { target: { value: 'on' } })
    expect(save).toHaveBeenCalledWith({ leanSurface: 'on' })
    fireEvent.click(screen.getByLabelText('lean.promptFreeLabel'))
    expect(save).toHaveBeenCalledWith({ leanPromptFree: false })
    fireEvent.click(screen.getByLabelText('lean.immediateLabel'))
    expect(save).toHaveBeenCalledWith({ leanCompactImmediate: true })
    fireEvent.click(screen.getByLabelText('lean.noPtcLabel'))
    expect(save).toHaveBeenCalledWith({ leanNoPtc: false })
  })

  it('refuses an out-of-range ratio on blur and names the key', () => {
    const { save } = renderLean()
    const ratio = screen.getByLabelText('lean.ratioLabel')
    fireEvent.change(ratio, { target: { value: '0.9' } })
    fireEvent.blur(ratio)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('lean.ratioLabel')
  })

  it('parses, dedupes and commits the deny list', () => {
    const { save } = renderLean()
    const deny = screen.getByLabelText('lean.denyLabel')
    fireEvent.change(deny, { target: { value: 'alpha, beta\ngamma, alpha' } })
    fireEvent.blur(deny)
    // The textarea IS the whole list: the edit replaces it, deduped and ordered.
    expect(save).toHaveBeenCalledWith({ leanToolDeny: ['alpha', 'beta', 'gamma'] })
  })

  it('refuses a deny list over the cap', () => {
    const { save } = renderLean()
    const deny = screen.getByLabelText('lean.denyLabel')
    fireEvent.change(deny, { target: { value: Array.from({ length: 17 }, (_, i) => `t${String(i)}`).join('\n') } })
    fireEvent.blur(deny)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('lean.denyLabel')
  })

  it('reports the live mask per name instead of guessing', () => {
    renderLean({
      mask: {
        trimmed: ['a'],
        blocked: ['b'],
        skipped: ['c'],
      },
      values: { ...VALUES, leanToolDeny: ['a', 'b', 'c', 'd'] },
    })
    expect(screen.getByText(/— lean\.masked$/u)).toBeTruthy()
    expect(screen.getByText(/— lean\.unmaskable$/u)).toBeTruthy()
    expect(screen.getByText(/— lean\.unknown$/u)).toBeTruthy()
    expect(screen.getByText(/— lean\.pending$/u)).toBeTruthy()
  })

  it('says the read-back is unavailable when there is none', () => {
    renderLean({ values: { ...VALUES, leanToolDeny: ['only'] } })
    expect(screen.getByText(/— lean\.maskUnavailable$/u)).toBeTruthy()
  })
})

describe('parseDenyList', () => {
  it('splits on commas and whitespace, dedupes, and drops empties', () => {
    expect(parseDenyList('a, b ,,  c\n a ')).toEqual(['a', 'b', 'c'])
    expect(parseDenyList('')).toEqual([])
  })
})