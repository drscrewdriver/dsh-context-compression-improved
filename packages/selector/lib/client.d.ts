import { C as SedimentSettingsPatch } from "./types.js";
import { i as PresetOptionsSettings, n as ContextCompressionSettings, r as CustomCompressionPolicy, t as CompressionProfile } from "./profiles.js";
import { Context } from "@deepseek-ai/cordis";
import "@deepseek-ai/dsh-settings/types";
import { InjectFace, PropsLocale } from "@deepseek-ai/dsh-client-ui-slots";
//#region src/client/preset-options.d.ts
/** One partial edit of `presetOptions`; `undefined` clears the named field. */
type PresetOptionsPatch = { readonly [K in keyof PresetOptionsSettings]?: PresetOptionsSettings[K] | undefined; };
//#endregion
//#region src/client/locales.d.ts
/** Simplified Chinese copy for the context-compression selector. */
declare const zh: {
  nav: string;
  'settings.title': string;
  'settings.description': string;
  label: string;
  'status.loading': string;
  'status.unavailable': string;
  'status.presetUnavailable': string;
  'status.minimalUnavailable': string;
  'status.saveFailed': string;
  'llm.title': string;
  'llm.recommend': string;
  'llm.status': string;
  'llm.route.off': string;
  'llm.route.host': string;
  'llm.route.direct': string;
  'llm.hostWarning': string;
  'llm.foldHint': string;
  'estimator.hostWarning': string;
  'pricing.disclosure': string;
  'profile.balanced': string;
  'profile.cache-strict': string;
  'profile.savings': string;
  'profile.adaptive': string;
  'profile.tokenpilot-inspired': string;
  'profile.ptc': string;
  'detail.ptc': string;
  'estimator.title': string;
  'estimator.description': string;
  'estimator.mode': string;
  'estimator.mode.off': string;
  'estimator.mode.host': string;
  'estimator.mode.direct': string;
  'estimator.inactive': string;
  'estimator.provider': string;
  'estimator.provider.placeholder': string;
  'estimator.model.placeholder': string;
  'estimator.hostReuse': string;
  'estimator.hostRoute': string;
  'estimator.hostUnresolved': string;
  'estimator.baseUrl': string;
  'estimator.model': string;
  'estimator.apiKey': string;
  'estimator.apiKey.placeholder': string;
  'estimator.apiKey.set': string;
  'estimator.apiKey.clear': string;
  'estimator.apiKey.overwrite': string;
  'detail.tokenpilot-inspired': string;
  'profile.custom': string;
  'profile.native': string;
  'profile.off': string;
  'profile.current': string;
  'detail.balanced': string;
  'detail.cache-strict': string;
  'detail.savings': string;
  'detail.adaptive': string;
  'detail.custom': string;
  'detail.native': string;
  'detail.off': string;
  'profile.flash-tuned': string;
  'detail.flash-tuned': string;
  'autoCompact.title': string;
  'autoCompact.description': string;
  'autoCompact.inputLabel': string;
  'autoCompact.sliderLabel': string;
  'autoCompact.quick': string;
  'autoCompact.riskLow': string;
  'autoCompact.riskHigh': string;
  'autoCompact.invalid': string;
  'autoCompact.save': string;
  'autoCompact.summaryHint': string;
  'codeSkeleton.title': string;
  'codeSkeleton.description': string;
  'codeSkeleton.enabled': string;
  'codeSkeleton.enabled.on': string;
  'codeSkeleton.enabled.off': string;
  'sediment.title': string;
  'sediment.description': string;
  'sediment.enabled': string;
  'sediment.enabled.on': string;
  'sediment.enabled.off': string;
  'monitor.fab.title': string;
  'monitor.panel.title': string;
  'monitor.panel.net': string;
  'monitor.panel.gross': string;
  'monitor.panel.offsets': string;
  'monitor.panel.totalNet': string;
  'monitor.panel.totalGross': string;
  'monitor.panel.totalOffsets': string;
  'monitor.panel.compositionBackfill': string;
  'monitor.panel.cumulative': string;
  'monitor.panel.money': string;
  'monitor.panel.composition': string;
  'monitor.panel.compositionScope': string;
  'monitor.panel.context': string;
  'monitor.panel.suggest': string;
  'monitor.panel.cacheHit': string;
  'monitor.panel.cost': string;
  'monitor.panel.sedimentCuts': string;
  'monitor.panel.sedimentConservative': string;
  'monitor.panel.stale': string;
  'monitorPanel.title': string;
  'monitorPanel.description': string;
  'monitorPanel.enabled': string;
  'monitorPanel.enabled.on': string;
  'monitorPanel.enabled.off': string;
  'custom.title': string;
  'custom.settingsHint': string;
  'custom.sessionScope': string;
  'custom.measurement': string;
  'custom.unit': string;
  'custom.unit.tokens': string;
  'custom.unit.contextPercent': string;
  'custom.enabled': string;
  'custom.enabled.on': string;
  'custom.enabled.off': string;
  'custom.fresh.enabled': string;
  'custom.fresh.trigger': string;
  'custom.fresh.target': string;
  'custom.aggregate.enabled': string;
  'custom.aggregate.trigger': string;
  'custom.aggregate.target': string;
  'custom.history.enabled': string;
  'custom.history.trigger': string;
  'custom.history.keepRecentToolCalls': string;
  'custom.history.keepRecentTokens': string;
  'custom.history.minReclaim': string;
  'custom.prefixPolicy': string;
  'custom.prefixPolicy.preserve': string;
  'custom.prefixPolicy.pressureBreak': string;
  'custom.experimental': string;
  'custom.tailTrim.enabled': string;
  'custom.tailTrim.trigger': string;
  'custom.tailTrim.warning': string;
  'custom.save': string;
  'custom.reset': string;
  'custom.invalid': string;
  'savings.title': string;
  'savings.netExact': string;
  'savings.netEstimated': string;
  'savings.gross': string;
  'savings.offsets': string;
  'savings.empty': string;
  'savings.basisExact': string;
  'savings.basisEstimated': string;
  'savings.basisNote': string;
  'savings.requests': string;
  'savings.cacheHit': string;
  'savings.actualCost': string;
  'savings.savedMoney': string;
  'savings.perSession': string;
  'savings.focus': string;
  'savings.degraded': string;
  'savings.persisted': string;
  'savings.pageNext': string;
  'savings.pagePrev': string;
  'savings.sessions': string;
  'savings.money': string;
  'savings.cumulative': string;
  'statusHeader.title': string;
  'statusHeader.profile': string;
  'statusHeader.threshold': string;
  'statusHeader.netSaved': string;
  'statusHeader.mode': string;
  'statusHeader.routePending': string;
  'sediment.mode': string;
  'sediment.mechanical': string;
  'sediment.llmFirst': string;
  'sediment.modeNeedsRoute': string;
  'sediment.goRouting': string;
  'group.profiles': string;
  'group.threshold': string;
  'group.capabilities': string;
  'group.routing': string;
  'group.advanced': string;
  'group.collapse': string;
  'group.expand': string;
  'group.takeover': string;
  'takeover.title': string;
  'takeover.description': string;
  'takeover.digestLabel': string;
  'takeover.digestHint': string;
  'takeover.switchLabel': string;
  'takeover.dangerConfirm': string;
  'takeover.switchHint': string;
  'takeover.triggerLabel': string;
  'takeover.urgentLabel': string;
  'takeover.upgradeLabel': string;
  'takeover.upgradeDanger': string;
  'takeover.upgradeRequired': string;
  'takeover.urgentAboveTrigger': string;
  'takeover.retainLabel': string;
  'takeover.headroomLabel': string;
  'takeover.ratioLabel': string;
  'takeover.ratioFollow': string;
  'takeover.snapLabel': string;
  'takeover.snap.natural': string;
  'takeover.snap.round': string;
  'takeover.snap.off': string;
  'takeover.coverageLabel': string;
  'takeover.coverageHint': string;
  'takeover.throttleLabel': string;
  'takeover.maxPerTurnLabel': string;
  'takeover.restartHint': string;
  'takeover.notSidecar': string;
  'profileGroup.main': string;
  'profileGroup.advanced': string;
  'profileGroup.experimental': string;
  'capabilities.title': string;
  'capabilities.capability': string;
  'capabilities.impact': string;
  'capabilities.state': string;
  'capabilities.locked': string;
  'capabilities.on': string;
  'capabilities.off': string;
  'capabilities.cardMergeKnobs': string;
  'capabilities.code-skeleton': string;
  'capabilities.code-skeleton.impact': string;
  'capabilities.code-skeleton.hint': string;
  'capabilities.sediment': string;
  'capabilities.sediment.impact': string;
  'capabilities.sediment.hint': string;
  'capabilities.forward': string;
  'capabilities.forward.impact': string;
  'capabilities.forward.hint': string;
  'capabilities.forward.note': string;
  'capabilities.monitor-panel': string;
  'capabilities.monitor-panel.impact': string;
  'capabilities.monitor-panel.hint': string;
  'capabilities.dedupe': string;
  'capabilities.dedupe.impact': string;
  'capabilities.dedupe.hint': string;
  'capabilities.summary-locator': string;
  'capabilities.summary-locator.impact': string;
  'capabilities.summary-locator.hint': string;
  'capabilities.prefix-stabilizer': string;
  'capabilities.prefix-stabilizer.impact': string;
  'capabilities.prefix-stabilizer.hint': string;
  'capabilities.read-state': string;
  'capabilities.read-state.impact': string;
  'capabilities.read-state.hint': string;
  'capabilities.card-merge': string;
  'capabilities.card-merge.impact': string;
  'capabilities.card-merge.hint': string;
  'routing.title': string;
  'routing.description': string;
  'routing.foldRoute': string;
  'routing.estimatorRoute': string;
  'routing.estimatorNote': string;
  'routing.costNote': string;
  'routing.foldMissing': string;
  'autoCompact.effective': string;
  'custom.resetConfirm': string;
  'intentRetired.title': string;
  'intentRetired.description': string;
  'intentRetired.goRouting': string;
  'intentRetired.dismiss': string;
  'group.lean': string;
  'lean.title': string;
  'lean.description': string;
  'lean.surfaceLabel': string;
  'lean.surface.auto': string;
  'lean.surface.on': string;
  'lean.surface.off': string;
  'lean.surfaceHint': string;
  'lean.ratioLabel': string;
  'lean.promptFreeLabel': string;
  'lean.promptFreeHint': string;
  'lean.immediateLabel': string;
  'lean.immediateHint': string;
  'lean.noPtcLabel': string;
  'lean.noPtcHint': string;
  'lean.denyLabel': string;
  'lean.denyHint': string;
  'lean.restartHint': string;
  'group.segment': string;
  'segment.title': string;
  'segment.description': string;
  'segment.precomputeLabel': string;
  'segment.precomputeHint': string;
  'segment.applyAtLabel': string;
  'segment.applyAt.turn-end': string;
  'segment.applyAt.pre-step': string;
  'segment.applyAt.off': string;
  'segment.applyAtHint': string;
  'segment.minTokensLabel': string;
  'segment.maxPerTurnLabel': string;
  'segment.ttlLabel': string;
  'segment.cacheMaxLabel': string;
  'segment.diskCacheLabel': string;
  'segment.diskCacheHint': string;
  'segment.gateLabel': string;
  'segment.gate.strict': string;
  'segment.gate.off': string;
  'segment.gateHint': string;
  'segment.restartHint': string;
  'segment.notSidecar': string;
  'lean.notSidecar': string;
  'lean.masked': string;
  'lean.unmaskable': string;
  'lean.unknown': string;
  'lean.pending': string;
  'lean.maskUnavailable': string;
};
/** Locale keys that every context-compression selector dictionary must provide. */
type ContextCompressionLocaleKey = keyof typeof zh;
//#endregion
//#region src/client/scope-face.d.ts
/**
 * 0.1.7-rc.2 stopped exporting `SettingsScope` from
 * `@deepseek-ai/dsh-client-ui-settings/client`; the structural face the
 * selector consumes lives here instead (getSnapshot shape mirrors the 0.1.7
 * `ConfigFormSnapshot` minus the parts the components never read).
 */
/** The projected snapshot shape (identity-stable between changes — React #185). */
interface ScopeSnapshot<T> {
  status: 'loading' | 'ready' | 'unavailable';
  value: T | undefined;
  revision: number | undefined;
  writable: boolean;
  base: unknown;
  user: unknown;
  mode: 'host' | 'memory';
}
interface SettingsScope<T> {
  getSnapshot(): ScopeSnapshot<T>;
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<boolean>;
  unset(field: string): Promise<boolean>;
  mutate?(ops: readonly {
    path: readonly string[];
    op: string;
    value?: unknown;
  }[]): Promise<boolean>;
}
//#endregion
//#region src/client/CompressionProfileSelector.d.ts
interface CompressionSelectorInjected {
  hooks: {
    compression: SettingsScope<ContextCompressionSettings>;
  };
  select: (profile: CompressionProfile) => Promise<void>;
  saveCustom: (custom: CustomCompressionPolicy) => Promise<void>;
  resetCustom: () => Promise<void>;
  savePtcCustom: (custom: CustomCompressionPolicy) => Promise<void>;
  resetPtcCustom: () => Promise<void>;
  saveAutoCompact: (thresholdPercent: number) => Promise<void>;
  saveCodeSkeleton: (enabled: boolean) => Promise<void>;
  saveSediment: (enabled: boolean) => Promise<void>;
  /**
   * Patch of `sediment` members written in ONE transaction (plan
   * cci-breakpoint-hot-compression phase 4, group F): the digest master switch
   * plus the eleven takeover keys share this path so a half-written band can
   * never exist.
   */
  saveSedimentPatch: (patch: SedimentSettingsPatch) => Promise<void>;
  saveSedimentMode: (mode: 'mechanical' | 'llm-first') => Promise<void>;
  /** `sediment.forwardEnabled`: read the progress board's forward view. */
  saveForward: (enabled: boolean) => Promise<void>;
  saveMonitorPanel: (enabled: boolean) => Promise<void>;
  /** Patch of `presetOptions` members; an explicit `undefined` clears that field. */
  savePresetOptions: (options: PresetOptionsPatch) => Promise<void>;
}
/**
 * Owner-agnostic panel props: the same component registers under the 0.1.5
 * `settings.plugins.tab` card (no owner props) and the legacy
 * `settings.section` page (whose shell supplies `close`), so the section
 * owner share stays optional.
 */
type CompressionProfileSelectorProps = {
  close?: () => void;
} & PropsLocale<'context-compression'> & InjectFace<CompressionSelectorInjected>;
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'context-compression': ContextCompressionLocaleKey;
  }
}
//#endregion
//#region src/client/index.d.ts
/**
 * Harness 0.1.5 mounts the web core's `slots` service on the client context
 * but no longer ships a public type for it; declare the face this plugin
 * consumes (same shape dsh-thinking-levels and dsh-prime-memory rely on).
 * `inject` factories may be sync (return a disposer) or generator (yield the
 * registration); slot options are validated at runtime per slot kind, which
 * lets one entry supply both `id` (Desktop, list) and `key` (CLI, keyed).
 */
interface SlotsService {
  inject(slot: string, register: () => (() => void) | Generator<() => void>): () => void;
  register(options: Record<string, unknown>, component: unknown): () => void;
}
declare module '@deepseek-ai/cordis' {
  interface Context {
    slots: SlotsService;
  }
}
declare const inject: string[];
declare function apply(ctx: Context): void;
//#endregion
export { type CompressionProfile, type CompressionProfileSelectorProps, type CompressionSelectorInjected, type ContextCompressionSettings, apply, inject };