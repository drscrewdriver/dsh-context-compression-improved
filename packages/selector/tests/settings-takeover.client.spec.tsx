// @vitest-environment jsdom
/**
 * F 组契约（plan cci-breakpoint-hot-compression Phase 4, task_35 / D4）。
 *
 * The group owns ONE row's worth of settings: the digest master switch and the
 * eleven takeover keys. The three rules that must not regress:
 *   1. Turning the takeover on asks once with the danger copy; declining writes
 *      nothing.
 *   2. An urgent band above 400000 is refused until the confirmation bit is on,
 *      and the refusal names the key (the same wording the boundary throws).
 *   3. The restart hint exists because ratio/headroom land in the composition
 *      row, while the bands are live.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsTakeover, type TakeoverValues } from '../src/client/settings-takeover.tsx'

afterEach(cleanup)

const t = (key: string): string => key

const VALUES: TakeoverValues = {
  compactTakeover: false,
  compactTriggerTokens: 350_000,
  compactUrgentTokens: 400_000,
  compactUpgradeConfirmed: false,
  compactRetainTokens: 20_000,
  compactHeadroomTokens: 20_000,
  compactThresholdPercent: null,
  compactBoundarySnap: 'natural',
  compactEarlyRequiresCoverage: true,
  takeoverThrottleMs: 15_000,
  takeoverMaxPerTurn: 2,
}

function renderTakeover(overrides: Partial<Parameters<typeof SettingsTakeover>[0]> = {}) {
  const save = vi.fn(() => Promise.resolve())
  const settle = (operation: () => Promise<void>): void => { void operation().catch(() => undefined) }
  const props = { digestEnabled: false, values: VALUES, disabled: false, save, settle, t, ...overrides }
  render(<SettingsTakeover {...props} />)
  return { save }
}

describe('SettingsTakeover (F 组)', () => {
  it('renders the digest switch plus every takeover control', () => {
    renderTakeover()
    expect(screen.getByLabelText('takeover.digestLabel')).toBeTruthy()
    expect(screen.getByLabelText('takeover.switchLabel')).toBeTruthy()
    for (const label of [
      'takeover.triggerLabel',
      'takeover.urgentLabel',
      'takeover.retainLabel',
      'takeover.headroomLabel',
      'takeover.ratioLabel',
      'takeover.throttleLabel',
      'takeover.maxPerTurnLabel',
    ]) {
      expect(screen.getByLabelText(label)).toBeTruthy()
    }
    expect(screen.getByLabelText('takeover.snapLabel')).toBeTruthy()
    expect(screen.getByLabelText('takeover.coverageLabel')).toBeTruthy()
    expect(screen.getByLabelText('takeover.upgradeLabel')).toBeTruthy()
    expect(screen.getByText('takeover.restartHint')).toBeTruthy()
    expect(screen.getByText('takeover.notSidecar')).toBeTruthy()
  })

  it('digest switch writes the master key through the shared patch path', () => {
    const { save } = renderTakeover()
    fireEvent.click(screen.getByLabelText('takeover.digestLabel'))
    expect(save).toHaveBeenCalledWith({ digestEnabled: true })
  })

  it('asks once before taking over, and a declined confirm writes nothing', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const { save } = renderTakeover()
    const toggle = screen.getByLabelText('takeover.switchLabel')

    fireEvent.click(toggle)
    expect(confirm).toHaveBeenCalledWith('takeover.dangerConfirm')
    expect(save).not.toHaveBeenCalled()

    fireEvent.click(toggle)
    expect(save).toHaveBeenCalledWith({ compactTakeover: true })
    confirm.mockRestore()
  })

  it('refuses an urgent band above 400000 until the confirmation bit is on', () => {
    const { save } = renderTakeover()
    const urgent = screen.getByLabelText('takeover.urgentLabel') as HTMLInputElement
    fireEvent.change(urgent, { target: { value: '450000' } })
    fireEvent.blur(urgent)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('takeover.upgradeRequired')
  })

  it('accepts an urgent band above 400000 once the bit is on', () => {
    const { save } = renderTakeover({ values: { ...VALUES, compactUpgradeConfirmed: true } })
    const urgent = screen.getByLabelText('takeover.urgentLabel') as HTMLInputElement
    fireEvent.change(urgent, { target: { value: '450000' } })
    fireEvent.blur(urgent)
    expect(save).toHaveBeenCalledWith({ compactUrgentTokens: 450_000 })
  })

  it('refuses an urgent band that is not above the pressure band', () => {
    // Both ends of the band are inside their own bounds (trigger may reach
    // 400000, urgent may start there), so only the cross-field rule can fire.
    const { save } = renderTakeover({ values: { ...VALUES, compactTriggerTokens: 400_000 } })
    const urgent = screen.getByLabelText('takeover.urgentLabel') as HTMLInputElement
    fireEvent.change(urgent, { target: { value: '400000' } })
    fireEvent.blur(urgent)
    expect(save).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('takeover.urgentAboveTrigger')
  })

  it('commits an in-range numeric field and the snap selector', () => {
    const { save } = renderTakeover()
    const trigger = screen.getByLabelText('takeover.triggerLabel') as HTMLInputElement
    fireEvent.change(trigger, { target: { value: '320000' } })
    fireEvent.blur(trigger)
    expect(save).toHaveBeenCalledWith({ compactTriggerTokens: 320_000 })

    fireEvent.change(screen.getByLabelText('takeover.snapLabel'), { target: { value: 'round' } })
    expect(save).toHaveBeenCalledWith({ compactBoundarySnap: 'round' })
  })

  it('treats an empty ratio field as "follow the slider" (null, not 0)', () => {
    const { save } = renderTakeover({ values: { ...VALUES, compactThresholdPercent: 30 } })
    const ratio = screen.getByLabelText('takeover.ratioLabel') as HTMLInputElement
    fireEvent.change(ratio, { target: { value: '' } })
    fireEvent.blur(ratio)
    expect(save).toHaveBeenCalledWith({ compactThresholdPercent: null })
  })

  it('disables every control while a write is in flight', () => {
    renderTakeover({ disabled: true })
    for (const label of ['takeover.digestLabel', 'takeover.switchLabel', 'takeover.triggerLabel']) {
      expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true)
    }
  })
})
