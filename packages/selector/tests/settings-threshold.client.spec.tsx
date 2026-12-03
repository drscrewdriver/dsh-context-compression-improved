// @vitest-environment jsdom
/**
 * B group contract (task_33): ONE writable slider, a 600ms debounce (D8), an
 * effective-value chip that tracks the draft, and a rollback when the write
 * fails.
 */
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsThreshold } from '../src/client/settings-threshold.tsx'

afterEach(cleanup)
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

const t = (key: string): string => key

function renderThreshold(overrides: Partial<Parameters<typeof SettingsThreshold>[0]> = {}) {
  const save = vi.fn(() => Promise.resolve())
  const settle = (operation: () => Promise<void>): void => { void operation().catch(() => undefined) }
  const props = { value: 80, disabled: false, save, settle, t, ...overrides }
  render(<SettingsThreshold {...props} />)
  return { save }
}

describe('SettingsThreshold (B group)', () => {
  it('renders exactly one range input (the only writable threshold control)', () => {
    renderThreshold()
    const sliders = screen.getAllByRole('slider')
    expect(sliders).toHaveLength(1)
    expect((sliders[0] as HTMLInputElement).type).toBe('range')
    expect((sliders[0] as HTMLInputElement).min).toBe('50')
    expect((sliders[0] as HTMLInputElement).max).toBe('90')
  })

  it('debounces a drag into ONE write after 600ms (D8)', () => {
    const { save } = renderThreshold()
    const slider = screen.getByRole('slider') as HTMLInputElement
    fireEvent.change(slider, { target: { value: '70' } })
    fireEvent.change(slider, { target: { value: '74' } })
    fireEvent.change(slider, { target: { value: '78' } })
    act(() => { vi.advanceTimersByTime(599) })
    expect(save).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(2) })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(78)
  })

  it('does not write when the drag returns to the persisted value', () => {
    const { save } = renderThreshold()
    const slider = screen.getByRole('slider') as HTMLInputElement
    fireEvent.change(slider, { target: { value: '62' } })
    fireEvent.change(slider, { target: { value: '80' } })
    act(() => { vi.advanceTimersByTime(700) })
    expect(save).not.toHaveBeenCalled()
  })

  it('quick presets commit through the same debounced path', () => {
    const { save } = renderThreshold()
    fireEvent.click(screen.getByRole('button', { name: '85%' }))
    act(() => { vi.advanceTimersByTime(700) })
    expect(save).toHaveBeenCalledWith(85)
  })

  it('rolls the draft back to the confirmed value when the write rejects', async () => {
    const save = vi.fn(() => Promise.reject(new Error('nope')))
    renderThreshold({ save })
    const slider = screen.getByRole('slider') as HTMLInputElement
    fireEvent.change(slider, { target: { value: '66' } })
    await act(async () => { vi.advanceTimersByTime(700); await Promise.resolve() })
    expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('80')
  })
})
