// @vitest-environment jsdom
/**
 * C group contract (task_34): exactly NINE rows in the spec's order, the four
 * tokenpilot-only rows locked off profile, the sediment row driving
 * `saveSedimentMode` inline, and the forward row driving `saveForward`.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsCapabilities } from '../src/client/settings-capabilities.tsx'

afterEach(cleanup)

const t = (key: string): string => key
const settle = (operation: () => Promise<void>): void => { void operation() }

function renderMatrix(overrides: Partial<Parameters<typeof SettingsCapabilities>[0]> = {}) {
  const handlers = {
    saveCodeSkeleton: vi.fn(() => Promise.resolve()),
    saveSediment: vi.fn(() => Promise.resolve()),
    saveSedimentMode: vi.fn(() => Promise.resolve()),
    saveForward: vi.fn(() => Promise.resolve()),
    saveMonitorPanel: vi.fn(() => Promise.resolve()),
    savePresetOptions: vi.fn(() => Promise.resolve()),
  }
  const props = {
    profile: 'tokenpilot-inspired',
    codeSkeleton: false,
    sedimentEnabled: true,
    sedimentMode: 'mechanical' as const,
    sedimentRouteConfigured: true,
    forwardEnabled: true,
    monitorPanel: false,
    presetOptions: {},
    cardMerge: { enabled: false, mergeMaxCards: 3, mergeMinTokens: 1000, mergeBreakEven: 2 },
    disabled: false,
    ...handlers,
    settle,
    t,
    ...overrides,
  }
  render(<SettingsCapabilities {...props} />)
  return handlers
}

describe('SettingsCapabilities (C group matrix)', () => {
  it('renders exactly the nine spec rows in order', () => {
    renderMatrix()
    const rows = screen.getAllByRole('row').slice(1) // drop the header row
    expect(rows.map(row => row.getAttribute('data-row') ?? row.querySelector('th')?.textContent)).toEqual([
      'capabilities.code-skeleton',
      'capabilities.sediment',
      'capabilities.forward',
      'capabilities.monitor-panel',
      'capabilities.dedupe',
      'capabilities.summary-locator',
      'capabilities.prefix-stabilizer',
      'capabilities.read-state',
      'capabilities.card-merge',
    ])
  })

  it('the forward row drives saveForward and shows the board precondition', () => {
    const handlers = renderMatrix({ forwardEnabled: false })
    const toggle = screen.getByRole('switch', { name: 'capabilities.forward' }) as HTMLInputElement
    expect(toggle.checked).toBe(false)
    fireEvent.click(toggle)
    expect(handlers.saveForward).toHaveBeenCalledWith(true)
    expect(screen.getByText('capabilities.forward.note')).toBeTruthy()
  })

  it('locks the four tokenpilot-only rows off that profile, and unlocks them on it', () => {
    renderMatrix({ profile: 'balanced' })
    for (const id of ['dedupe', 'summary-locator', 'prefix-stabilizer', 'read-state']) {
      expect((screen.getByRole('switch', { name: `capabilities.${id}` }) as HTMLInputElement).disabled).toBe(true)
    }
    cleanup()
    renderMatrix({ profile: 'tokenpilot-inspired' })
    expect((screen.getByRole('switch', { name: 'capabilities.dedupe' }) as HTMLInputElement).disabled).toBe(false)
  })

  it('the sediment row switch and mode select write through their own handlers', () => {
    const handlers = renderMatrix()
    fireEvent.click(screen.getByRole('switch', { name: 'capabilities.sediment' }))
    expect(handlers.saveSediment).toHaveBeenCalledWith(false)
    fireEvent.change(screen.getByRole('combobox', { name: 'sediment.mode' }), { target: { value: 'llm-first' } })
    expect(handlers.saveSedimentMode).toHaveBeenCalledWith('llm-first')
  })

  it('warns and links to the routing group when llm-first has no route', () => {
    renderMatrix({ sedimentMode: 'llm-first', sedimentRouteConfigured: false })
    expect(screen.getByRole('link', { name: 'sediment.goRouting' }).getAttribute('href')).toBe('#context-compression-routing')
    expect(screen.getByRole('note').textContent).toContain('sediment.modeNeedsRoute')
  })

  it('shows the CardMerge knobs read-only (no switch)', () => {
    const handlers = renderMatrix()
    expect(screen.queryByRole('switch', { name: 'capabilities.card-merge' })).toBeNull()
    expect(handlers.savePresetOptions).not.toHaveBeenCalled()
  })
})
