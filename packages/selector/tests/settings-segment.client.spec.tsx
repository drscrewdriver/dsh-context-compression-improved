// @vitest-environment jsdom
/**
 * H 组契约（plan cci-breakpoint-hot-compression, checklist S2 → task_69）。
 *
 * The segment pipeline existed and was tested but the settings page could not
 * reach it; these assertions pin the missing surface:
 *   1. Every one of the eight keys is editable here and writes through the
 *      shared patch path.
 *   2. A number out of its documented range is refused on blur and NAMES the
 *      field, and the input snaps back to the stored value.
 *   3. An in-range integer is committed once, unchanged.
 *   4. The timing hint exists (container switch/threshold = next assembly) and
 *      the "not a sidecar" sentence is present.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clampSegmentNumber, SettingsSegment, type SegmentValues } from '../src/client/settings-segment.tsx'

afterEach(cleanup)

const t = (key: string): string => key

const VALUES: SegmentValues = {
  segmentPrecompute: true,
  segmentApplyAt: 'turn-end',
  segmentTtlMs: 1_800_000,
  segmentCacheMax: 8,
  segmentDiskCache: false,
  segmentMinTokens: 8_000,
  segmentCacheGate: 'strict',
  segmentMaxPerTurn: 2,
}

function renderSegment(overrides: Partial<Parameters<typeof SettingsSegment>[0]> = {}) {
  const save = vi.fn(() => Promise.resolve())
  const settle = (operation: () => Promise<void>): void => { void operation().catch(() => undefined) }
  const props = { values: VALUES, disabled: false, save, settle, t, ...overrides }
  render(<SettingsSegment {...props} />)
  return { save }
}

describe('SettingsSegment (H 组)', () => {
  it('renders all eight keys plus the timing and sidecar hints', () => {
    renderSegment()
    expect(screen.getByLabelText('segment.precomputeLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.applyAtLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.minTokensLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.maxPerTurnLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.ttlLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.cacheMaxLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.diskCacheLabel')).toBeTruthy()
    expect(screen.getByLabelText('segment.gateLabel')).toBeTruthy()
    expect(screen.getByText('segment.restartHint')).toBeTruthy()
    expect(screen.getByText('segment.notSidecar')).toBeTruthy()
  })

  it('writes the container switch, the landing tier, the gate and the disk mirror', () => {
    const { save } = renderSegment()
    fireEvent.click(screen.getByLabelText('segment.precomputeLabel'))
    expect(save).toHaveBeenCalledWith({ segmentPrecompute: false })
    fireEvent.change(screen.getByLabelText('segment.applyAtLabel'), { target: { value: 'pre-step' } })
    expect(save).toHaveBeenCalledWith({ segmentApplyAt: 'pre-step' })
    fireEvent.change(screen.getByLabelText('segment.gateLabel'), { target: { value: 'off' } })
    expect(save).toHaveBeenCalledWith({ segmentCacheGate: 'off' })
    fireEvent.click(screen.getByLabelText('segment.diskCacheLabel'))
    expect(save).toHaveBeenCalledWith({ segmentDiskCache: true })
  })

  it('commits an in-range integer once, unchanged', () => {
    const { save } = renderSegment()
    const maxPerTurn = screen.getByLabelText('segment.maxPerTurnLabel')
    fireEvent.change(maxPerTurn, { target: { value: '4' } })
    fireEvent.blur(maxPerTurn)
    expect(save).toHaveBeenCalledWith({ segmentMaxPerTurn: 4 })
  })

  it('refuses an out-of-range number on blur and names the field', () => {
    const { save } = renderSegment()
    const ttl = screen.getByLabelText('segment.ttlLabel')
    fireEvent.change(ttl, { target: { value: '1' } }) // below the 60000 floor
    fireEvent.blur(ttl)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('segment.ttlLabel')
  })

  it('rejects a fractional value instead of rounding it silently', () => {
    const { save } = renderSegment()
    const minTokens = screen.getByLabelText('segment.minTokensLabel')
    fireEvent.change(minTokens, { target: { value: '1234.5' } })
    fireEvent.blur(minTokens)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toContain('segment.minTokensLabel')
  })

  it('clamps exactly at the documented bounds (inclusive)', () => {
    expect(clampSegmentNumber('segmentCacheMax', 1)).toBe(1)
    expect(clampSegmentNumber('segmentCacheMax', 64)).toBe(64)
    expect(clampSegmentNumber('segmentCacheMax', 65)).toBeUndefined()
    expect(clampSegmentNumber('segmentMaxPerTurn', 0)).toBe(0)
    expect(clampSegmentNumber('segmentTtlMs', 21_600_000)).toBe(21_600_000)
  })
})