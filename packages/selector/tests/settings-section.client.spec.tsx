// @vitest-environment jsdom
/**
 * Section orchestration contract (task_36 + task_24).
 *
 * The first screen must read: status header → A profiles → B threshold →
 * C capabilities → D routing → E advanced, and the retired intent-summary
 * notice must show once and then remember its dismissal.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsCompressionProfileControls, INTENT_RETIRED_FLAG } from '../src/client/settings-section.tsx'
import type { CompressionProfileSelectorProps } from '../src/client/CompressionProfileSelector.tsx'
import { DEFAULT_CUSTOM_COMPRESSION_POLICY } from '../src/profiles.ts'

afterEach(cleanup)
beforeEach(() => { try { localStorage.clear() } catch { /* jsdom always has one */ } })

const t = (key: string): string => key

function stubProps(overrides: Record<string, unknown> = {}) {
  const snapshot = {
    status: 'ready' as const,
    value: {
      profile: 'balanced',
      custom: structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY),
      autoCompact: { thresholdPercent: 80 },
      codeSkeleton: { enabled: true },
      monitorPanel: { enabled: false },
      sediment: { enabled: true, mode: 'llm-first', granularity: 'turn', minClosingTokens: 120, rewriteGuardRatio: 3, maxTurnSpanTokens: 32_000 },
    },
    base: undefined, user: undefined, revision: 1, writable: true, mode: 'host' as const,
  }
  const listeners = new Set<() => void>()
  const useCompression = <U,>(selector: (s: typeof snapshot) => U): U =>
    useSyncExternalStore(
      (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      () => selector(snapshot),
      () => selector(snapshot),
    )
  const noop = () => Promise.resolve()
  return {
    useCompression,
    select: vi.fn(noop), saveCustom: vi.fn(noop), resetCustom: vi.fn(noop),
    savePtcCustom: vi.fn(noop), resetPtcCustom: vi.fn(noop), saveAutoCompact: vi.fn(noop),
    saveCodeSkeleton: vi.fn(noop), saveSediment: vi.fn(noop), saveSedimentMode: vi.fn(noop),
    saveForward: vi.fn(noop),
    saveMonitorPanel: vi.fn(noop), savePresetOptions: vi.fn(noop), t,
    ...overrides,
  }
}

describe('settings section orchestration', () => {
  it('renders the six blocks in the plan-A order', () => {
    render(<SettingsCompressionProfileControls {...(stubProps() as unknown as CompressionProfileSelectorProps)} />)
    // innerHTML, not textContent: the status header's group label is an
    // aria-label and never appears as text.
    const text = document.body.innerHTML
    const order = [
      'statusHeader.title',
      'group.profiles',
      'group.threshold',
      'group.capabilities',
      'group.routing',
      'group.advanced',
    ]
    const positions = order.map(key => text.indexOf(key))
    for (const position of positions) expect(position).toBeGreaterThanOrEqual(0)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('shows the retired intent-summary notice once and remembers the dismissal', () => {
    render(<SettingsCompressionProfileControls {...(stubProps() as unknown as CompressionProfileSelectorProps)} />)
    expect(screen.getByText('intentRetired.title')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'intentRetired.dismiss' }))
    expect(localStorage.getItem(INTENT_RETIRED_FLAG)).toBe('1')
    cleanup()
    render(<SettingsCompressionProfileControls {...(stubProps() as unknown as CompressionProfileSelectorProps)} />)
    expect(screen.queryByText('intentRetired.title')).toBeNull()
  })

  it('the status header shows llm-first as route-pending when no fold route exists', () => {
    const props = stubProps()
    render(<SettingsCompressionProfileControls {...(props as unknown as CompressionProfileSelectorProps)} />)
    // sediment.mode = llm-first and foldMode is absent in the fixture.
    expect(screen.getByText(new RegExp('statusHeader.routePending'))).not.toBeNull()
  })

  it('renders the star invitation row inside the active settings section', () => {
    render(<SettingsCompressionProfileControls {...(stubProps() as unknown as CompressionProfileSelectorProps)} />)
    const foot = document.querySelector('.dsh-star-foot')
    expect(foot).not.toBeNull()
    // The row is mounted through a ref (plain DOM), not React children.
    const star = foot!.querySelector<HTMLAnchorElement>('a.dsh-star-btn')
    expect(star?.getAttribute('href')).toBe('https://github.com/drscrewdriver/dsh-context-compression-improved')
    expect(foot!.textContent).toContain('GitHub')
    expect(foot!.querySelector('a[href$="/issues/new"]')).not.toBeNull()
    const support = foot!.querySelector<HTMLButtonElement>('button.dsh-star-support')
    expect(support).not.toBeNull()
    fireEvent.click(support!)
    expect(localStorage.getItem('dsh.star.context-compression.v4.supported')).toBe('1')
    expect(document.querySelector('.dsh-star-foot-collapsed')).not.toBeNull()
  })
})
