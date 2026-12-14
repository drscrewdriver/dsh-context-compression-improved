// @vitest-environment jsdom
/**
 * Cluster-G gaps: the settings building blocks extracted out of the god module.
 *
 * Each block keeps the contract its orchestrator depends on: the collapsible
 * group remembers its state per title, the profile groups keep the 4/3/3 split
 * with the experimental row collapsed, the status header formats the four
 * chips (including the route-pending tone), the routing block explains a
 * missing fold route, and the estimator card gates every control on the
 * tokenpilot-inspired profile while writing only the field it changed.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CompressionProfileControls } from '../src/client/CompressionProfileControls.tsx'
import type { CompressionProfileSelectorProps } from '../src/client/CompressionProfileSelector.tsx'
import { SettingsGroup } from '../src/client/SettingsGroup.tsx'
import { PROFILE_GROUPS, SettingsProfiles } from '../src/client/settings-profiles.tsx'
import { SettingsStatusHeader } from '../src/client/settings-status-header.tsx'
import { SettingsRouting } from '../src/client/settings-routing.tsx'
import { EstimatorControls, EstimatorInactiveNotice } from '../src/client/EstimatorControls.tsx'
import { planPresetOptionsOps, presetOptionsOpsAccepted } from '../src/client/preset-options.ts'
import { COMPRESSION_PROFILES, DEFAULT_CUSTOM_COMPRESSION_POLICY } from '../src/profiles.ts'
import type { PresetOptionsSettings, SedimentSettings, CompressionProfile } from '../src/profiles.ts'

const t = (key: string): string => key
const tt = t as never

const SEDIMENT: SedimentSettings = {
  enabled: true,
  mode: 'llm-first',
  granularity: 'turn',
  minClosingTokens: 120,
  rewriteGuardRatio: 3,
  maxTurnSpanTokens: 32_000,
} as SedimentSettings

afterEach(cleanup)
beforeEach(() => { try { localStorage.clear() } catch { /* jsdom always has one */ } })

describe('SettingsGroup: collapsible section with persistence and modified badge', () => {
  it('opens by default, collapses on click, and remembers the state per title', () => {
    const view = render(<SettingsGroup title="Advanced Settings" defaultOpen>body-copy</SettingsGroup>)
    expect(screen.getByText('body-copy')).not.toBeNull()
    expect(localStorage.getItem('cci-group-advanced-settings')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Advanced Settings/ }))
    expect(screen.queryByText('body-copy')).toBeNull()
    expect(localStorage.getItem('cci-group-advanced-settings')).toBe('0')
    view.unmount()
    render(<SettingsGroup title="Advanced Settings" defaultOpen>body-copy</SettingsGroup>)
    // Stored '0' wins over defaultOpen: the user's collapse survives a remount.
    expect(screen.queryByText('body-copy')).toBeNull()
  })

  it('shows the badge and the modified count only when they carry information', () => {
    render(<SettingsGroup title="Routing" badge="D" defaultOpen modifiedCount={3}>x</SettingsGroup>)
    expect(screen.getByText('[D]')).not.toBeNull()
    expect(screen.getByText('3 项已修改')).not.toBeNull()
  })
})

describe('SettingsProfiles: the 4/3/3 split and the collapsed experimental row', () => {
  it('hides the experimental members until expanded, then selects the clicked profile', () => {
    expect(PROFILE_GROUPS.map(g => [g.key, g.members.length])).toEqual([['main', 4], ['advanced', 3], ['experimental', 3]])
    const select = vi.fn()
    render(<SettingsProfiles current={'balanced' as CompressionProfile} disabled={false} select={select} t={tt} />)
    expect(screen.getByText('profile.cache-strict')).not.toBeNull()
    expect(screen.queryByText('profile.ptc')).toBeNull()
    expect(screen.getByText('profile.current')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'group.expand' }))
    fireEvent.click(screen.getByText('profile.ptc'))
    expect(select).toHaveBeenCalledWith('ptc')
    expect(screen.getByRole('button', { name: 'group.collapse' })).not.toBeNull()
  })

  it('disables every card while the panel is not writable', () => {
    render(<SettingsProfiles current={'off' as CompressionProfile} disabled select={() => {}} t={tt} />)
    const cards = screen.getAllByRole('button').filter(el => el.hasAttribute('aria-pressed'))
    expect(cards.length).toBe(7)
    for (const card of cards) expect((card as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('SettingsStatusHeader: four chips, formatted values, warn tone', () => {
  it('formats token counts and marks a pending route', () => {
    render(<SettingsStatusHeader profileLabel="Balanced" thresholdPercent={80} mode="llm-first" routeConfigured={false} t={tt} />)
    expect(screen.getByText('Balanced')).not.toBeNull()
    expect(screen.getByText('80%')).not.toBeNull()
    expect(screen.getByText('—')).not.toBeNull()
    expect(screen.getByText('sediment.llmFirst · statusHeader.routePending')).not.toBeNull()
  })

  it('renders K/M compact figures and mechanical mode without a pending note', () => {
    render(<SettingsStatusHeader profileLabel="Savings" thresholdPercent={75} netSavedTokens={1_500} mode="mechanical" routeConfigured t={tt} />)
    expect(screen.getByText('1.5K')).not.toBeNull()
    expect(screen.getByText('sediment.mechanical')).not.toBeNull()
    cleanup()
    render(<SettingsStatusHeader profileLabel="Savings" thresholdPercent={75} netSavedTokens={2_000_000} mode="llm-first" routeConfigured t={tt} />)
    expect(screen.getByText('2.0M')).not.toBeNull()
    expect(screen.queryByText(/statusHeader.routePending/)).toBeNull()
  })
})

describe('SettingsRouting: the cost surface and the estimator gate', () => {
  it('explains the inactive estimator for any non-tokenpilot profile', () => {
    render(<SettingsRouting profile="balanced" presetOptions={undefined} sediment={SEDIMENT} mode="mechanical" disabled={false} savePresetOptions={vi.fn()} settle={op => { void op() }} t={tt} />)
    expect(screen.getByText(/estimator.inactive/)).not.toBeNull()
    // mechanical mode never claims a missing route.
    expect(screen.queryByText('routing.foldMissing')).toBeNull()
  })

  it('warns when llm-first has no fold route and mounts the estimator card for tokenpilot', () => {
    render(<SettingsRouting profile="tokenpilot-inspired" presetOptions={{} as PresetOptionsSettings} sediment={SEDIMENT} mode="llm-first" disabled={false} savePresetOptions={vi.fn()} settle={op => { void op() }} t={tt} />)
    expect(screen.getByText('routing.foldMissing')).not.toBeNull()
    // The card (not the notice) owns the estimator heading when the profile matches.
    expect(screen.getAllByText('estimator.title').length).toBe(1)
    expect(screen.getByText(/estimator.hostRoute|estimator.mode.off|estimator.mode'/)).not.toBeNull()
  })
})

describe('EstimatorControls: channel switch writes one field, key is write-only', () => {
  it('commits only estimatorMode when the channel changes', () => {
    const save = vi.fn(() => Promise.resolve())
    render(<EstimatorControls options={{} as PresetOptionsSettings} disabled={false} save={save} settle={op => { void op() }} t={tt} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'direct' } })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith({ estimatorMode: 'direct' })
  })

  it('renders the direct-channel fields and clears a stored key without echoing it', () => {
    const save = vi.fn(() => Promise.resolve())
    render(<EstimatorControls options={{ estimatorMode: 'direct', estimatorBaseUrl: 'http://127.0.0.1:8000/v1', estimatorApiKey: 'sk-live' } as PresetOptionsSettings} disabled={false} save={save} settle={op => { void op() }} t={tt} />)
    expect((screen.getByDisplayValue('http://127.0.0.1:8000/v1') as HTMLInputElement).value).toBe('http://127.0.0.1:8000/v1')
    const key = document.querySelector('input[type="password"]') as HTMLInputElement
    expect(key.value).toBe('')
    expect(key.getAttribute('placeholder')).toBe('estimator.apiKey.set')
    fireEvent.click(screen.getByRole('button', { name: 'estimator.apiKey.clear' }))
    expect(save).toHaveBeenCalledWith({ estimatorApiKey: undefined })
  })

  it('keeps the heading and names the unlocking profile when gated', () => {
    render(<EstimatorInactiveNotice profile="平衡模式" t={tt} />)
    expect(screen.getByText('estimator.title')).not.toBeNull()
    // {profile} is replaced by the caller-supplied localized label.
    expect(document.body.textContent).not.toContain('{profile}')
  })
})

describe('preset-options: path-addressed writes that survive sibling fields', () => {
  it('emits one op per changed field and never rewrites an equal value', () => {
    const ops = planPresetOptionsOps(
      { estimatorMode: 'host', estimatorProvider: 'openai', dedupeToolResults: true } as PresetOptionsSettings,
      { estimatorProvider: 'openai', estimatorMode: 'direct', estimatorModel: 'gpt-4o' },
    )
    expect(ops).toEqual([
      { op: 'set', path: ['presetOptions', 'estimatorMode'], value: 'direct' },
      { op: 'set', path: ['presetOptions', 'estimatorModel'], value: 'gpt-4o' },
    ])
  })

  it('clears with unset, skips absent and undefined fields, and verifies the write', () => {
    const ops = planPresetOptionsOps(
      { estimatorApiKey: 'sk-live', estimatorBaseUrl: 'http://x/v1' } as PresetOptionsSettings,
      { estimatorApiKey: undefined },
    )
    expect(ops).toEqual([{ op: 'unset', path: ['presetOptions', 'estimatorApiKey'] }])
    expect(planPresetOptionsOps(undefined, { estimatorApiKey: undefined })).toEqual([])
    expect(presetOptionsOpsAccepted({ estimatorApiKey: undefined } as unknown as PresetOptionsSettings, ops)).toBe(true)
    expect(presetOptionsOpsAccepted({ estimatorApiKey: 'sk-live' } as PresetOptionsSettings, ops)).toBe(false)
    expect(presetOptionsOpsAccepted(undefined, ops)).toBe(false)
    expect(presetOptionsOpsAccepted(undefined, [])).toBe(true)
  })
})

describe('CompressionProfileControls: loading/ready/unavailable faces and one pick', () => {
  function controlsProps(status: 'ready' | 'loading' | 'unavailable') {
    const snapshot = {
      status: status as 'ready' | 'loading' | 'unavailable',
      value: { profile: 'balanced', custom: structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY) },
      writable: status === 'ready',
    }
    const useCompression = <U,>(selector: (s: typeof snapshot) => U): U =>
      useSyncExternalStore(
        () => () => {},
        () => selector(snapshot),
        () => selector(snapshot),
      )
    const noop = () => Promise.resolve()
    return {
      useCompression,
      select: vi.fn(noop), saveCustom: vi.fn(noop), resetCustom: vi.fn(noop),
      savePtcCustom: vi.fn(noop), resetPtcCustom: vi.fn(noop), saveAutoCompact: vi.fn(noop),
      saveCodeSkeleton: vi.fn(noop), saveSediment: vi.fn(noop), saveSedimentMode: vi.fn(noop),
      saveForward: vi.fn(noop), saveMonitorPanel: vi.fn(noop), savePresetOptions: vi.fn(noop),
      t: tt, showCustomEditor: false,
    }
  }

  it('shows the active profile and commits only a different pick from the menu', () => {
    const props = controlsProps('ready')
    render(<CompressionProfileControls {...(props as unknown as CompressionProfileSelectorProps & { showCustomEditor: boolean })} />)
    expect(screen.getByText('label')).not.toBeNull()
    expect(screen.getByText('profile.balanced')).not.toBeNull()
    expect(screen.queryAllByRole('menuitem').length).toBe(0)
    fireEvent.click(document.querySelector('button[aria-haspopup="menu"]')!)
    const items = screen.queryAllByRole('menuitem')
    expect(items.length).toBe(COMPRESSION_PROFILES.length)
    // COMPRESSION_PROFILES order: off, native, balanced, cache-strict, savings, …
    fireEvent.click(items[4]!)
    expect(props.select).toHaveBeenCalledTimes(1)
    expect(props.select).toHaveBeenCalledWith('savings')
  })

  it('reports loading on the button and renders nothing when the host has no capability', () => {
    const loading = controlsProps('loading')
    render(<CompressionProfileControls {...(loading as unknown as CompressionProfileSelectorProps & { showCustomEditor: boolean })} />)
    expect(screen.getByText('status.loading')).not.toBeNull()
    expect((document.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    const unavailable = controlsProps('unavailable')
    const view = render(<CompressionProfileControls {...(unavailable as unknown as CompressionProfileSelectorProps & { showCustomEditor: boolean })} />)
    expect(view.container.innerHTML).toBe('')
  })
})
