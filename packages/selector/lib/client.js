window.__ModuleLoader__.load({
	id: "dsh-context-compression-improved",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		require("@deepseek-ai/dsh-client-ui-primitives");
		//#region src/profiles.ts
		/** Public context-compression choices shared by the Host schema and browser selector. */
		const COMPRESSION_PROFILES = [
			"off",
			"native",
			"balanced",
			"cache-strict",
			"savings",
			"adaptive",
			"tokenpilot-inspired",
			"ptc",
			"flash-tuned",
			"custom"
		];
		/** Browser-safe mirror of the Host's Balanced-equivalent Custom default. */
		const DEFAULT_CUSTOM_COMPRESSION_POLICY = {
			version: 3,
			unit: "tokens",
			fresh: {
				enabled: true,
				trigger: 8192,
				target: 3072
			},
			aggregate: {
				enabled: true,
				trigger: 32768,
				target: 12288
			},
			history: {
				enabled: true,
				trigger: 5e5,
				keepRecentToolCalls: 10,
				keepRecentTokens: 64e3,
				minReclaim: 96e3
			},
			prefixPolicy: "pressure-break",
			tailTrim: {
				enabled: false,
				trigger: 7e5
			}
		};
		/** Browser-safe mirror of the runtime PTC default policy (absolute, window-independent). */
		const DEFAULT_PTC_COMPRESSION_POLICY = {
			version: 3,
			unit: "tokens",
			fresh: {
				enabled: true,
				trigger: 4096,
				target: 1536
			},
			aggregate: {
				enabled: true,
				trigger: 16384,
				target: 4096
			},
			history: {
				enabled: true,
				trigger: 2e4,
				keepRecentToolCalls: 8,
				keepRecentTokens: 8e3,
				minReclaim: 6e3
			},
			prefixPolicy: "pressure-break",
			tailTrim: {
				enabled: false,
				trigger: 7e5
			}
		};
		/** Concrete (non-optional) digest defaults for the browser mirror. */
		const DIGEST_FALLBACKS = Object.freeze({
			digestEnabled: false,
			digestProviderKind: "aux",
			digestChunkMaxTokens: 3500,
			digestConcurrency: 2,
			digestCoverageMin: .6,
			digestBudgetMs: 2e4
		});
		/** Concrete (non-optional) segment-card defaults for the browser mirror. */
		const SEGMENT_FALLBACKS = Object.freeze({
			segmentPrecompute: true,
			segmentApplyAt: "turn-end",
			segmentTtlMs: 18e5,
			segmentCacheMax: 8,
			segmentDiskCache: false,
			segmentMinTokens: 8e3,
			segmentCacheGate: "strict",
			segmentMaxPerTurn: 2,
			segmentAnchorKinds: Object.freeze([
				"failure",
				"user",
				"write",
				"stub"
			])
		});
		/** Concrete (non-optional) takeover defaults for the browser mirror. */
		const TAKEOVER_FALLBACKS = Object.freeze({
			compactTakeover: false,
			compactTriggerTokens: 35e4,
			compactUrgentTokens: 4e5,
			compactUpgradeConfirmed: false,
			compactRetainTokens: 2e4,
			compactHeadroomTokens: 2e4,
			compactThresholdPercent: null,
			compactBoundarySnap: "natural",
			compactEarlyRequiresCoverage: true,
			takeoverThrottleMs: 15e3,
			takeoverMaxPerTurn: 2
		});
		/**
		* Concrete (non-optional) lean defaults for the browser mirror. `auto` means the
		* tier follows the `savings` profile, so mirroring the shipped defaults cannot
		* light it up for anyone else.
		*/
		const LEAN_FALLBACKS = Object.freeze({
			leanSurface: "auto",
			leanPromptFree: true,
			leanToolDeny: Object.freeze([
				"context_compression_probe",
				"context_compression_shallow",
				"context_compression_discard"
			]),
			leanCompactRatio: .25,
			leanCompactImmediate: false,
			leanNoPtc: true
		});
		/** Concrete (non-optional) denoise defaults for the browser mirror. */
		const DENOISE_FALLBACKS = Object.freeze({
			denoiseEnabled: false,
			denoiseTailWaitMs: 2500,
			denoiseConcurrency: 2,
			denoiseMaxSegmentsPerTurn: 12,
			denoiseProviderKind: "aux",
			denoiseChunkTokens: 8e3,
			denoiseMaxChunks: 4,
			denoiseReasoningTokens: 2e3
		});
		/** Off-defaults mirrored browser-safe from the runtime sediment section. */
		const DEFAULT_SEDIMENT_SETTINGS = {
			enabled: false,
			mode: "mechanical",
			granularity: "turn",
			minClosingTokens: 120,
			rewriteGuardRatio: 3,
			maxTurnSpanTokens: 32e3,
			tailRoundsKept: 0,
			floorFraction: 0,
			floorCapTokens: 0,
			noiseProgressNotice: true,
			noiseKeepRecentNotices: 1,
			noiseRuntimeContext: true,
			noiseKeepRecentRuntimeContext: 1,
			noiseProgressBoard: false,
			forwardEnabled: true,
			digestEnabled: false,
			digestProviderKind: "aux",
			digestChunkMaxTokens: 3500,
			digestConcurrency: 2,
			digestCoverageMin: .6,
			digestBudgetMs: 2e4,
			denoiseEnabled: false,
			denoiseTailWaitMs: 2500,
			denoiseConcurrency: 2,
			denoiseMaxSegmentsPerTurn: 12,
			denoiseProviderKind: "aux",
			denoiseChunkTokens: 8e3,
			denoiseMaxChunks: 4,
			denoiseReasoningTokens: 2e3,
			segmentPrecompute: true,
			segmentApplyAt: "turn-end",
			segmentTtlMs: 18e5,
			segmentCacheMax: 8,
			segmentDiskCache: false,
			segmentMinTokens: 8e3,
			segmentCacheGate: "strict",
			segmentMaxPerTurn: 2,
			segmentAnchorKinds: [
				"failure",
				"user",
				"write",
				"stub"
			],
			compactTakeover: false,
			compactTriggerTokens: 35e4,
			compactUrgentTokens: 4e5,
			compactUpgradeConfirmed: false,
			compactRetainTokens: 2e4,
			compactHeadroomTokens: 2e4,
			compactThresholdPercent: null,
			compactBoundarySnap: "natural",
			compactEarlyRequiresCoverage: true,
			takeoverThrottleMs: 15e3,
			takeoverMaxPerTurn: 2,
			leanSurface: "auto",
			leanPromptFree: true,
			leanToolDeny: [
				"context_compression_probe",
				"context_compression_shallow",
				"context_compression_discard"
			],
			leanCompactRatio: .25,
			leanCompactImmediate: false,
			leanNoPtc: true
		};
		/**
		* Browser-safe mirror of the runtime sediment section (absent inherits the off
		* defaults). Strict like the other gates: unknown keys, wrong types, or an
		* unparseable extra pattern invalidate the whole section — never coerced.
		*/
		function decodeSedimentSettings(value) {
			if (value === void 0) return { ...DEFAULT_SEDIMENT_SETTINGS };
			if (!isPlainRecord$1(value)) return void 0;
			const allowed = /* @__PURE__ */ new Set([
				"enabled",
				"granularity",
				"minClosingTokens",
				"rewriteGuardRatio",
				"maxTurnSpanTokens",
				"extraSignalPatterns",
				"tailRoundsKept",
				"floorFraction",
				"floorCapTokens",
				"noiseProgressNotice",
				"noiseKeepRecentNotices",
				"noiseRuntimeContext",
				"noiseKeepRecentRuntimeContext",
				"noiseProgressBoard",
				"forwardEnabled",
				"mode",
				"foldMode",
				"foldBaseUrl",
				"foldBaseUrlKey",
				"foldStrataProvider",
				"foldStrataModel",
				"foldLocal35Provider",
				"foldLocal35Model",
				"digestEnabled",
				"digestProviderKind",
				"digestChunkMaxTokens",
				"digestConcurrency",
				"digestCoverageMin",
				"digestBudgetMs",
				"denoiseEnabled",
				"denoiseTailWaitMs",
				"denoiseConcurrency",
				"denoiseMaxSegmentsPerTurn",
				"denoiseProviderKind",
				"denoiseChunkTokens",
				"denoiseMaxChunks",
				"denoiseReasoningTokens",
				"segmentPrecompute",
				"segmentApplyAt",
				"segmentTtlMs",
				"segmentCacheMax",
				"segmentDiskCache",
				"segmentMinTokens",
				"segmentCacheGate",
				"segmentMaxPerTurn",
				"segmentAnchorKinds",
				"compactTakeover",
				"compactTriggerTokens",
				"compactUrgentTokens",
				"compactUpgradeConfirmed",
				"compactRetainTokens",
				"compactHeadroomTokens",
				"compactThresholdPercent",
				"compactBoundarySnap",
				"compactEarlyRequiresCoverage",
				"takeoverThrottleMs",
				"takeoverMaxPerTurn",
				"leanSurface",
				"leanPromptFree",
				"leanToolDeny",
				"leanCompactRatio",
				"leanCompactImmediate",
				"leanNoPtc"
			]);
			if (Object.keys(value).some((key) => !allowed.has(key))) return void 0;
			if (value.enabled !== void 0 && typeof value.enabled !== "boolean") return void 0;
			if (value.granularity !== void 0 && value.granularity !== "turn" && value.granularity !== "span") return void 0;
			if (value.mode !== void 0 && value.mode !== "mechanical" && value.mode !== "llm-first") return void 0;
			if (value.foldMode !== void 0 && value.foldMode !== "" && value.foldMode !== "host" && value.foldMode !== "direct") return void 0;
			for (const key of [
				"foldBaseUrl",
				"foldBaseUrlKey",
				"foldStrataProvider",
				"foldStrataModel",
				"foldLocal35Provider",
				"foldLocal35Model"
			]) if (value[key] !== void 0 && typeof value[key] !== "string") return void 0;
			const bounded = [
				[
					value.minClosingTokens,
					40,
					2e3
				],
				[
					value.rewriteGuardRatio,
					1,
					10
				],
				[
					value.maxTurnSpanTokens,
					4e3,
					64e3
				]
			];
			for (const [entry, min, max] of bounded) if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < min || entry > max)) return void 0;
			if (value.extraSignalPatterns !== void 0) {
				if (!Array.isArray(value.extraSignalPatterns) || value.extraSignalPatterns.some((entry) => typeof entry !== "string" || !isSafeSignalPattern(entry))) return void 0;
			}
			for (const key of [
				"tailRoundsKept",
				"noiseKeepRecentNotices",
				"noiseKeepRecentRuntimeContext"
			]) {
				const entry = value[key];
				if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < 0 || entry > 3)) return void 0;
			}
			if (value.floorFraction !== void 0 && (typeof value.floorFraction !== "number" || !Number.isFinite(value.floorFraction) || value.floorFraction < 0 || value.floorFraction > 1)) return void 0;
			if (value.floorCapTokens !== void 0 && (typeof value.floorCapTokens !== "number" || !Number.isSafeInteger(value.floorCapTokens) || value.floorCapTokens < 0)) return void 0;
			if (value.noiseProgressNotice !== void 0 && typeof value.noiseProgressNotice !== "boolean") return void 0;
			if (value.noiseRuntimeContext !== void 0 && typeof value.noiseRuntimeContext !== "boolean") return void 0;
			if (value.noiseProgressBoard !== void 0 && typeof value.noiseProgressBoard !== "boolean") return void 0;
			if (value.forwardEnabled !== void 0 && typeof value.forwardEnabled !== "boolean") return void 0;
			if (value.digestEnabled !== void 0 && typeof value.digestEnabled !== "boolean") return void 0;
			if (value.digestProviderKind !== void 0 && value.digestProviderKind !== "aux" && value.digestProviderKind !== "main") return void 0;
			for (const [entry, min, max] of [
				[
					value.digestChunkMaxTokens,
					1e3,
					8e3
				],
				[
					value.digestConcurrency,
					1,
					4
				],
				[
					value.digestBudgetMs,
					2e3,
					6e4
				]
			]) if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < min || entry > max)) return void 0;
			if (value.digestCoverageMin !== void 0 && (typeof value.digestCoverageMin !== "number" || !Number.isFinite(value.digestCoverageMin) || value.digestCoverageMin < .3 || value.digestCoverageMin > 1)) return void 0;
			if (value.denoiseEnabled !== void 0 && typeof value.denoiseEnabled !== "boolean") return void 0;
			if (value.denoiseProviderKind !== void 0 && value.denoiseProviderKind !== "aux" && value.denoiseProviderKind !== "main") return void 0;
			for (const [entry, min, max] of [
				[
					value.denoiseTailWaitMs,
					0,
					5e3
				],
				[
					value.denoiseConcurrency,
					1,
					4
				],
				[
					value.denoiseMaxSegmentsPerTurn,
					1,
					16
				],
				[
					value.denoiseChunkTokens,
					1e3,
					16e3
				],
				[
					value.denoiseMaxChunks,
					1,
					8
				],
				[
					value.denoiseReasoningTokens,
					0,
					8e3
				]
			]) if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < min || entry > max)) return void 0;
			if (value.segmentPrecompute !== void 0 && typeof value.segmentPrecompute !== "boolean") return void 0;
			if (value.segmentDiskCache !== void 0 && typeof value.segmentDiskCache !== "boolean") return void 0;
			if (value.segmentApplyAt !== void 0 && value.segmentApplyAt !== "turn-end" && value.segmentApplyAt !== "pre-step" && value.segmentApplyAt !== "off") return;
			if (value.segmentCacheGate !== void 0 && value.segmentCacheGate !== "strict" && value.segmentCacheGate !== "off") return void 0;
			for (const [entry, min, max] of [
				[
					value.segmentTtlMs,
					6e4,
					216e5
				],
				[
					value.segmentCacheMax,
					1,
					64
				],
				[
					value.segmentMinTokens,
					1e3,
					1e5
				],
				[
					value.segmentMaxPerTurn,
					0,
					8
				]
			]) if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < min || entry > max)) return void 0;
			if (value.segmentAnchorKinds !== void 0) {
				const kinds = value.segmentAnchorKinds;
				if (!Array.isArray(kinds) || kinds.some((entry) => entry !== "failure" && entry !== "user" && entry !== "write" && entry !== "stub") || new Set(kinds).size !== kinds.length) return void 0;
			}
			if (value.compactTakeover !== void 0 && typeof value.compactTakeover !== "boolean") return void 0;
			if (value.compactUpgradeConfirmed !== void 0 && typeof value.compactUpgradeConfirmed !== "boolean") return void 0;
			if (value.compactEarlyRequiresCoverage !== void 0 && typeof value.compactEarlyRequiresCoverage !== "boolean") return;
			if (value.compactBoundarySnap !== void 0 && value.compactBoundarySnap !== "natural" && value.compactBoundarySnap !== "round" && value.compactBoundarySnap !== "off") return void 0;
			if (value.compactThresholdPercent !== void 0 && value.compactThresholdPercent !== null && (typeof value.compactThresholdPercent !== "number" || !Number.isSafeInteger(value.compactThresholdPercent) || value.compactThresholdPercent < 20 || value.compactThresholdPercent > 90)) return void 0;
			for (const [entry, min, max] of [
				[
					value.compactTriggerTokens,
					3e5,
					4e5
				],
				[
					value.compactUrgentTokens,
					4e5,
					5e5
				],
				[
					value.compactRetainTokens,
					2e3,
					2e5
				],
				[
					value.compactHeadroomTokens,
					0,
					2e5
				],
				[
					value.takeoverThrottleMs,
					5e3,
					12e4
				],
				[
					value.takeoverMaxPerTurn,
					1,
					4
				]
			]) if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < min || entry > max)) return void 0;
			{
				const trigger = value.compactTriggerTokens ?? TAKEOVER_FALLBACKS.compactTriggerTokens;
				const urgent = value.compactUrgentTokens ?? TAKEOVER_FALLBACKS.compactUrgentTokens;
				const confirmed = value.compactUpgradeConfirmed ?? TAKEOVER_FALLBACKS.compactUpgradeConfirmed;
				if (urgent <= trigger) return void 0;
				if (urgent > 4e5 && !confirmed) return void 0;
			}
			if (value.leanSurface !== void 0 && value.leanSurface !== "auto" && value.leanSurface !== "on" && value.leanSurface !== "off") return void 0;
			for (const key of [
				"leanPromptFree",
				"leanCompactImmediate",
				"leanNoPtc"
			]) if (value[key] !== void 0 && typeof value[key] !== "boolean") return void 0;
			if (value.leanCompactRatio !== void 0 && (typeof value.leanCompactRatio !== "number" || !Number.isFinite(value.leanCompactRatio) || value.leanCompactRatio < .15 || value.leanCompactRatio > .4)) return void 0;
			if (value.leanToolDeny !== void 0) {
				const deny = value.leanToolDeny;
				if (!Array.isArray(deny) || deny.length > 16) return void 0;
				if (deny.some((entry) => typeof entry !== "string" || entry.trim() === "")) return void 0;
			}
			return {
				enabled: value.enabled ?? DEFAULT_SEDIMENT_SETTINGS.enabled,
				granularity: value.granularity ?? DEFAULT_SEDIMENT_SETTINGS.granularity,
				minClosingTokens: value.minClosingTokens ?? DEFAULT_SEDIMENT_SETTINGS.minClosingTokens,
				rewriteGuardRatio: value.rewriteGuardRatio ?? DEFAULT_SEDIMENT_SETTINGS.rewriteGuardRatio,
				maxTurnSpanTokens: value.maxTurnSpanTokens ?? DEFAULT_SEDIMENT_SETTINGS.maxTurnSpanTokens,
				tailRoundsKept: value.tailRoundsKept ?? 0,
				floorFraction: value.floorFraction ?? 0,
				floorCapTokens: value.floorCapTokens ?? 0,
				noiseProgressNotice: value.noiseProgressNotice ?? true,
				noiseKeepRecentNotices: value.noiseKeepRecentNotices ?? 1,
				noiseRuntimeContext: value.noiseRuntimeContext ?? true,
				noiseKeepRecentRuntimeContext: value.noiseKeepRecentRuntimeContext ?? 1,
				noiseProgressBoard: value.noiseProgressBoard ?? false,
				forwardEnabled: value.forwardEnabled ?? true,
				...value.extraSignalPatterns === void 0 ? {} : { extraSignalPatterns: [...value.extraSignalPatterns] },
				mode: value.mode ?? ((value.foldMode ?? "") === "" ? "mechanical" : "llm-first"),
				...value.foldMode === void 0 ? {} : { foldMode: value.foldMode },
				...value.foldBaseUrl === void 0 ? {} : { foldBaseUrl: value.foldBaseUrl },
				...value.foldBaseUrlKey === void 0 ? {} : { foldBaseUrlKey: value.foldBaseUrlKey },
				...value.foldStrataProvider === void 0 ? {} : { foldStrataProvider: value.foldStrataProvider },
				...value.foldStrataModel === void 0 ? {} : { foldStrataModel: value.foldStrataModel },
				...value.foldLocal35Provider === void 0 ? {} : { foldLocal35Provider: value.foldLocal35Provider },
				...value.foldLocal35Model === void 0 ? {} : { foldLocal35Model: value.foldLocal35Model },
				digestEnabled: value.digestEnabled ?? DIGEST_FALLBACKS.digestEnabled,
				digestProviderKind: value.digestProviderKind ?? DIGEST_FALLBACKS.digestProviderKind,
				digestChunkMaxTokens: value.digestChunkMaxTokens ?? DIGEST_FALLBACKS.digestChunkMaxTokens,
				digestConcurrency: value.digestConcurrency ?? DIGEST_FALLBACKS.digestConcurrency,
				digestCoverageMin: value.digestCoverageMin ?? DIGEST_FALLBACKS.digestCoverageMin,
				digestBudgetMs: value.digestBudgetMs ?? DIGEST_FALLBACKS.digestBudgetMs,
				denoiseEnabled: value.denoiseEnabled ?? DENOISE_FALLBACKS.denoiseEnabled,
				denoiseTailWaitMs: value.denoiseTailWaitMs ?? DENOISE_FALLBACKS.denoiseTailWaitMs,
				denoiseConcurrency: value.denoiseConcurrency ?? DENOISE_FALLBACKS.denoiseConcurrency,
				denoiseMaxSegmentsPerTurn: value.denoiseMaxSegmentsPerTurn ?? DENOISE_FALLBACKS.denoiseMaxSegmentsPerTurn,
				denoiseProviderKind: value.denoiseProviderKind ?? DENOISE_FALLBACKS.denoiseProviderKind,
				denoiseChunkTokens: value.denoiseChunkTokens ?? DENOISE_FALLBACKS.denoiseChunkTokens,
				denoiseMaxChunks: value.denoiseMaxChunks ?? DENOISE_FALLBACKS.denoiseMaxChunks,
				denoiseReasoningTokens: value.denoiseReasoningTokens ?? DENOISE_FALLBACKS.denoiseReasoningTokens,
				segmentPrecompute: value.segmentPrecompute ?? SEGMENT_FALLBACKS.segmentPrecompute,
				segmentApplyAt: value.segmentApplyAt ?? SEGMENT_FALLBACKS.segmentApplyAt,
				segmentTtlMs: value.segmentTtlMs ?? SEGMENT_FALLBACKS.segmentTtlMs,
				segmentCacheMax: value.segmentCacheMax ?? SEGMENT_FALLBACKS.segmentCacheMax,
				segmentDiskCache: value.segmentDiskCache ?? SEGMENT_FALLBACKS.segmentDiskCache,
				segmentMinTokens: value.segmentMinTokens ?? SEGMENT_FALLBACKS.segmentMinTokens,
				segmentCacheGate: value.segmentCacheGate ?? SEGMENT_FALLBACKS.segmentCacheGate,
				segmentMaxPerTurn: value.segmentMaxPerTurn ?? SEGMENT_FALLBACKS.segmentMaxPerTurn,
				segmentAnchorKinds: value.segmentAnchorKinds === void 0 ? [...SEGMENT_FALLBACKS.segmentAnchorKinds] : [...value.segmentAnchorKinds],
				compactTakeover: value.compactTakeover ?? TAKEOVER_FALLBACKS.compactTakeover,
				compactTriggerTokens: value.compactTriggerTokens ?? TAKEOVER_FALLBACKS.compactTriggerTokens,
				compactUrgentTokens: value.compactUrgentTokens ?? TAKEOVER_FALLBACKS.compactUrgentTokens,
				compactUpgradeConfirmed: value.compactUpgradeConfirmed ?? TAKEOVER_FALLBACKS.compactUpgradeConfirmed,
				compactRetainTokens: value.compactRetainTokens ?? TAKEOVER_FALLBACKS.compactRetainTokens,
				compactHeadroomTokens: value.compactHeadroomTokens ?? TAKEOVER_FALLBACKS.compactHeadroomTokens,
				compactThresholdPercent: value.compactThresholdPercent === void 0 ? TAKEOVER_FALLBACKS.compactThresholdPercent : value.compactThresholdPercent,
				compactBoundarySnap: value.compactBoundarySnap ?? TAKEOVER_FALLBACKS.compactBoundarySnap,
				compactEarlyRequiresCoverage: value.compactEarlyRequiresCoverage ?? TAKEOVER_FALLBACKS.compactEarlyRequiresCoverage,
				takeoverThrottleMs: value.takeoverThrottleMs ?? TAKEOVER_FALLBACKS.takeoverThrottleMs,
				takeoverMaxPerTurn: value.takeoverMaxPerTurn ?? TAKEOVER_FALLBACKS.takeoverMaxPerTurn,
				leanSurface: value.leanSurface ?? LEAN_FALLBACKS.leanSurface,
				leanPromptFree: value.leanPromptFree ?? LEAN_FALLBACKS.leanPromptFree,
				leanToolDeny: value.leanToolDeny === void 0 ? [...LEAN_FALLBACKS.leanToolDeny] : [...value.leanToolDeny],
				leanCompactRatio: value.leanCompactRatio ?? LEAN_FALLBACKS.leanCompactRatio,
				leanCompactImmediate: value.leanCompactImmediate ?? LEAN_FALLBACKS.leanCompactImmediate,
				leanNoPtc: value.leanNoPtc ?? LEAN_FALLBACKS.leanNoPtc
			};
		}
		/**
		* D4 legacy migration, shared by BOTH decoders (browser `client/decode.ts` and
		* the Host `runtime/config.ts` import this one pure function so the two sides
		* cannot drift):
		*
		* a settings document that still carries `intentSummary.enabled === true` — the
		* retired turn-tail intent-summary gate — is treated as `sediment.enabled =
		* true, mode = 'llm-first'`, unless the document already states `sediment.enabled`
		* or `sediment.mode` explicitly (an explicit value always wins: once the user
		* touched sediment, migration is over).
		*
		* Derivation only: nothing here writes the settings document, and the function
		* is idempotent — decoding the same document twice yields the same result, and
		* the first sediment write the user performs materialises the migration so it
		* naturally retires.
		*
		* Known gap (announced in the UI/CHANGELOG): intent-summary ran on the
		* ESTIMATOR route (`estimatorMode`), the sediment narrative runs on the FOLD
		* route (`foldMode`); migrating the switch does not copy endpoints, so a
		* migrated `llm-first` on a machine without `foldMode` honestly runs mechanical
		* (zero cost) and the settings page points at the routing group.
		*/
		function migrateLegacyIntentSummary(doc, sediment) {
			const raw = doc.sediment;
			const explicitEnabled = isPlainRecord$1(raw) && typeof raw.enabled === "boolean";
			const explicitMode = isPlainRecord$1(raw) && (raw.mode === "mechanical" || raw.mode === "llm-first");
			if (!(isPlainRecord$1(doc.intentSummary) && doc.intentSummary.enabled === true)) return sediment;
			return {
				...sediment,
				enabled: explicitEnabled ? sediment.enabled : true,
				mode: explicitMode ? sediment.mode ?? "llm-first" : "llm-first"
			};
		}
		/** Accept only parseable, length-bounded patterns; caps keep one scan linear. */
		function isSafeSignalPattern(entry) {
			if (entry.length === 0 || entry.length > 200) return false;
			try {
				new RegExp(entry);
				return true;
			} catch {
				return false;
			}
		}
		/**
		* Decode the persisted codeSkeleton section with exactly the runtime schema's
		* strictness: absent means the lossless off default; present values must be a
		* plain object carrying only a boolean `enabled`. Anything else is invalid,
		* never silently coerced.
		*/
		function decodeCodeSkeletonSettings(value) {
			if (value === void 0) return { enabled: true };
			if (!isPlainRecord$1(value)) return void 0;
			const keys = Object.keys(value);
			if (keys.length !== 1 || keys[0] !== "enabled") return void 0;
			const enabled = value.enabled;
			return typeof enabled === "boolean" ? { enabled } : void 0;
		}
		/** Browser-safe mirror of the runtime monitorPanel section (absent inherits hidden). */
		function decodeMonitorPanelSettings(value) {
			if (value === void 0) return { enabled: false };
			if (!isPlainRecord$1(value)) return void 0;
			const keys = Object.keys(value);
			if (keys.length !== 1 || keys[0] !== "enabled") return void 0;
			const enabled = value.enabled;
			return typeof enabled === "boolean" ? { enabled } : void 0;
		}
		/**
		* Browser mirror of the runtime presetOptions section: absent inherits the
		* preset defaults (decodes to `undefined`); present values must be a plain
		* object carrying only the known keys with valid types.
		*/
		function decodePresetOptionsSettings(value) {
			if (value === void 0) return void 0;
			if (!isPlainRecord$1(value)) return void 0;
			const allowed = /* @__PURE__ */ new Set([
				"dedupeToolResults",
				"summaryLocator",
				"prefixStabilizer",
				"readState",
				"estimatorMode",
				"estimatorProvider",
				"estimatorModel",
				"estimatorBaseUrl",
				"estimatorApiKey",
				"estimatorTimeoutMs",
				"reviewMode",
				"reviewTimeoutTurns",
				"cacheHitDiscountAlpha",
				"reviewHighImpactTokens",
				"advisorMode",
				"advisorTimeoutMs",
				"advisorRefreshTurns",
				"advisorScoreThreshold",
				"advisorSampleLimit",
				"advisorMinTokens"
			]);
			if (Object.keys(value).some((key) => !allowed.has(key))) return void 0;
			for (const key of [
				"dedupeToolResults",
				"summaryLocator",
				"prefixStabilizer",
				"readState"
			]) {
				const entry = value[key];
				if (entry !== void 0 && typeof entry !== "boolean") return void 0;
			}
			const estimatorMode = value.estimatorMode;
			if (estimatorMode !== void 0 && estimatorMode !== "" && estimatorMode !== "host" && estimatorMode !== "direct") return;
			const advisorMode = value.advisorMode;
			if (advisorMode !== void 0 && advisorMode !== "" && advisorMode !== "host" && advisorMode !== "direct") return;
			for (const key of [
				"estimatorProvider",
				"estimatorModel",
				"estimatorBaseUrl",
				"estimatorApiKey"
			]) {
				const entry = value[key];
				if (entry !== void 0 && typeof entry !== "string") return void 0;
			}
			const estimatorTimeoutMs = value.estimatorTimeoutMs;
			if (estimatorTimeoutMs !== void 0 && (typeof estimatorTimeoutMs !== "number" || !Number.isSafeInteger(estimatorTimeoutMs) || estimatorTimeoutMs < 100 || estimatorTimeoutMs > 6e4)) return;
			const advisorTimeoutMs = value.advisorTimeoutMs;
			if (advisorTimeoutMs !== void 0 && (typeof advisorTimeoutMs !== "number" || !Number.isSafeInteger(advisorTimeoutMs) || advisorTimeoutMs < 100 || advisorTimeoutMs > 6e4)) return;
			const advisorRefreshTurns = value.advisorRefreshTurns;
			if (advisorRefreshTurns !== void 0 && (typeof advisorRefreshTurns !== "number" || !Number.isSafeInteger(advisorRefreshTurns) || advisorRefreshTurns < 1)) return;
			const advisorScoreThreshold = value.advisorScoreThreshold;
			if (advisorScoreThreshold !== void 0 && (typeof advisorScoreThreshold !== "number" || !Number.isFinite(advisorScoreThreshold) || advisorScoreThreshold <= 0 || advisorScoreThreshold >= 1)) return;
			const advisorSampleLimit = value.advisorSampleLimit;
			if (advisorSampleLimit !== void 0 && (typeof advisorSampleLimit !== "number" || !Number.isSafeInteger(advisorSampleLimit) || advisorSampleLimit < 1 || advisorSampleLimit > 64)) return;
			const advisorMinTokens = value.advisorMinTokens;
			if (advisorMinTokens !== void 0 && (typeof advisorMinTokens !== "number" || !Number.isSafeInteger(advisorMinTokens) || advisorMinTokens < 1)) return;
			const decoded = {};
			if (value.dedupeToolResults !== void 0) decoded.dedupeToolResults = value.dedupeToolResults;
			if (value.summaryLocator !== void 0) decoded.summaryLocator = value.summaryLocator;
			if (value.prefixStabilizer !== void 0) decoded.prefixStabilizer = value.prefixStabilizer;
			if (value.readState !== void 0) decoded.readState = value.readState;
			if (estimatorMode !== void 0) decoded.estimatorMode = estimatorMode;
			if (value.estimatorProvider !== void 0) decoded.estimatorProvider = value.estimatorProvider;
			if (value.estimatorModel !== void 0) decoded.estimatorModel = value.estimatorModel;
			if (value.estimatorBaseUrl !== void 0) decoded.estimatorBaseUrl = value.estimatorBaseUrl;
			if (value.estimatorApiKey !== void 0) decoded.estimatorApiKey = value.estimatorApiKey;
			if (estimatorTimeoutMs !== void 0) decoded.estimatorTimeoutMs = estimatorTimeoutMs;
			if (advisorMode !== void 0) decoded.advisorMode = advisorMode;
			if (advisorTimeoutMs !== void 0) decoded.advisorTimeoutMs = advisorTimeoutMs;
			if (advisorRefreshTurns !== void 0) decoded.advisorRefreshTurns = advisorRefreshTurns;
			if (advisorScoreThreshold !== void 0) decoded.advisorScoreThreshold = advisorScoreThreshold;
			if (advisorSampleLimit !== void 0) decoded.advisorSampleLimit = advisorSampleLimit;
			if (advisorMinTokens !== void 0) decoded.advisorMinTokens = advisorMinTokens;
			return decoded;
		}
		/**
		* The one threshold contract shared by the UI, the persisted settings, and the
		* runtime resolver; mirrored browser-safe from the runtime package.
		*/
		const AUTO_COMPACT_THRESHOLD_LIMITS = Object.freeze({
			min: 50,
			max: 90,
			step: 1,
			default: 80
		});
		/** Narrow one unknown value to a valid Auto Compact threshold percent. */
		function isValidAutoCompactThresholdPercent(value) {
			return typeof value === "number" && Number.isSafeInteger(value) && value >= AUTO_COMPACT_THRESHOLD_LIMITS.min && value <= AUTO_COMPACT_THRESHOLD_LIMITS.max;
		}
		/** Accept JSON-object records while rejecting class instances and exotic prototypes. */
		function isPlainRecord$1(value) {
			if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
			const prototype = Object.getPrototypeOf(value);
			return prototype === Object.prototype || prototype === null;
		}
		/**
		* Decode the persisted autoCompact section with exactly the runtime schema's
		* strictness: absent means the 80% default; present values must be a plain
		* object carrying only a valid `thresholdPercent`. Anything else is invalid,
		* never silently coerced.
		*/
		function decodeAutoCompactSettings(value) {
			if (value === void 0) return { thresholdPercent: AUTO_COMPACT_THRESHOLD_LIMITS.default };
			if (!isPlainRecord$1(value)) return void 0;
			const keys = Object.keys(value);
			if (keys.length !== 1 || keys[0] !== "thresholdPercent") return void 0;
			const thresholdPercent = value.thresholdPercent;
			return isValidAutoCompactThresholdPercent(thresholdPercent) ? { thresholdPercent } : void 0;
		}
		/**
		* Narrow an unknown settings value to a complete supported Custom policy.
		* @param value - Candidate settings value received from the Host or edited locally.
		* @returns Whether the value is a relation-valid Custom policy.
		*/
		function isCustomCompressionPolicy(value) {
			if (!hasExactKeys(value, value !== null && typeof value === "object" && "version" in value && value.version === 1 ? [
				"version",
				"unit",
				"fresh",
				"aggregate",
				"history",
				"prefixPolicy"
			] : [
				"version",
				"unit",
				"fresh",
				"aggregate",
				"history",
				"prefixPolicy",
				"tailTrim"
			])) return false;
			if (value.version !== 1 && value.version !== 2 && value.version !== 3 || value.unit !== "tokens" && value.unit !== "context-percent") return false;
			if (value.prefixPolicy !== "preserve" && value.prefixPolicy !== "pressure-break") return false;
			if (!isBudget(value.fresh) || !isBudget(value.aggregate)) return false;
			const modernHistory = value.version === 3;
			if (!hasExactKeys(value.history, modernHistory ? [
				"enabled",
				"trigger",
				"keepRecentToolCalls",
				"keepRecentTokens",
				"minReclaim"
			] : [
				"enabled",
				"trigger",
				"keepRecentTurns",
				"keepRecent",
				"minReclaim"
			])) return false;
			if (typeof value.history.enabled !== "boolean" || typeof value.history.trigger !== "number" || typeof value.history.minReclaim !== "number") return false;
			const recent = modernHistory ? value.history.keepRecentTokens : value.history.keepRecent;
			const calls = modernHistory ? value.history.keepRecentToolCalls : value.history.keepRecentTurns;
			if (typeof recent !== "number" || typeof calls !== "number" || !Number.isSafeInteger(calls) || calls < 0) return false;
			let tailTrimTrigger;
			if (value.version !== 1) {
				const tailTrim = value.tailTrim;
				if (!hasExactKeys(tailTrim, ["enabled", "trigger"]) || typeof tailTrim.enabled !== "boolean" || typeof tailTrim.trigger !== "number") return false;
				tailTrimTrigger = tailTrim.trigger;
			}
			const measured = [
				value.fresh.trigger,
				value.fresh.target,
				value.aggregate.trigger,
				value.aggregate.target,
				value.history.trigger,
				recent,
				value.history.minReclaim,
				...tailTrimTrigger === void 0 ? [] : [tailTrimTrigger]
			];
			if (!measured.every((entry) => typeof entry === "number" && Number.isFinite(entry))) return false;
			if (value.fresh.trigger <= 0 || value.fresh.target <= 0 || value.aggregate.trigger <= 0 || value.aggregate.target <= 0 || value.history.trigger <= 0 || recent < 0 || value.history.minReclaim <= 0 || tailTrimTrigger !== void 0 && tailTrimTrigger <= 0) return false;
			if (value.unit === "tokens" && !measured.every(Number.isSafeInteger)) return false;
			if (value.unit === "context-percent" && !measured.every((entry) => entry <= 100)) return false;
			return value.fresh.target < value.fresh.trigger && value.aggregate.target < value.aggregate.trigger && value.history.minReclaim <= value.history.trigger;
		}
		function isBudget(value) {
			return hasExactKeys(value, [
				"enabled",
				"trigger",
				"target"
			]) && typeof value.enabled === "boolean" && typeof value.trigger === "number" && typeof value.target === "number";
		}
		/**
		* Canonicalize one validated Custom document to version 3, mirroring the
		* runtime's `canonicalizeCustomPolicy` exactly so the browser and runtime
		* boundaries hand the SAME complete document to the UI and the policy
		* resolver: legacy v1/v2 History working sets upgrade to the 10-call default,
		* and a v1 document gains the default-disabled TailTrim stage.
		*/
		function canonicalizeCustomPolicy(policy) {
			if (policy.version === 3) return structuredClone(policy);
			return {
				version: 3,
				unit: policy.unit,
				fresh: structuredClone(policy.fresh),
				aggregate: structuredClone(policy.aggregate),
				history: {
					enabled: policy.history.enabled,
					trigger: policy.history.trigger,
					keepRecentToolCalls: 10,
					keepRecentTokens: policy.history.keepRecent,
					minReclaim: policy.history.minReclaim
				},
				prefixPolicy: policy.prefixPolicy,
				tailTrim: policy.version === 1 ? {
					enabled: false,
					trigger: 7e5
				} : structuredClone(policy.tailTrim)
			};
		}
		function hasExactKeys(value, expected) {
			if (!isPlainRecord$1(value)) return false;
			const keys = Object.keys(value);
			return keys.length === expected.length && keys.every((key) => expected.includes(key));
		}
		//#endregion
		//#region \0dsh-context-compression-css:466eb745356d-CompressionProfileSelector.module.css.mjs
		const css = ".rLocJG_settingsSection{max-width:720px;color:var(--dsw-alias-label-primary);flex-direction:column;gap:12px;display:flex}.rLocJG_settingsTitle{color:var(--dsw-alias-label-primary);margin:0;font-size:16px;font-weight:500;line-height:24px}.rLocJG_settingsDescription{color:var(--dsw-alias-label-tertiary);margin:0;font-size:14px;line-height:22px}.rLocJG_root{width:100%}.rLocJG_profileGrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;display:grid}.rLocJG_profileCard{border:1px solid var(--dsw-alias-border-l2);min-height:112px;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;background:0 0;border-radius:10px;flex-direction:column;gap:8px;padding:14px;display:flex}.rLocJG_profileCard:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}.rLocJG_profileCard[aria-pressed=true]{border-color:var(--dsw-alias-label-primary)}.rLocJG_profileCard:active:not(:disabled){transform:scale(.99)}.rLocJG_profileCard:disabled{cursor:default;opacity:.6}.rLocJG_profileCard:focus-visible{outline-offset:2px;outline:2px solid}.rLocJG_profileCardTop{align-items:center;gap:8px;display:flex}.rLocJG_profileCardTitle{font-size:14px;font-weight:500;line-height:20px}.rLocJG_profileCurrent{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);border-radius:999px;padding:1px 6px;font-size:10px;line-height:14px}.rLocJG_profileCardDetail{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}.rLocJG_button{border:1px solid var(--dsw-alias-border-l2);width:100%;min-height:34px;color:var(--dsw-alias-label-primary);cursor:pointer;text-align:left;background:0 0;border-radius:10px;align-items:center;gap:8px;padding:6px 8px;display:flex}.rLocJG_button:hover{background:var(--dsw-alias-interactive-bg-hover)}.rLocJG_button:disabled{cursor:default;opacity:.6}.rLocJG_copy{flex:1;min-width:0}.rLocJG_label{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:14px}.rLocJG_value{text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:17px;overflow:hidden}.rLocJG_chevron{color:var(--dsw-alias-label-secondary);flex:none}.rLocJG_menuCopy{flex-direction:column;gap:2px;min-width:220px;display:flex}.rLocJG_menuTitle{font-size:13px;line-height:17px}.rLocJG_menuDetail{white-space:normal;max-width:290px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:15px}.rLocJG_error{color:var(--dsw-alias-state-error-primary);padding:4px 8px 0;font-size:11px;line-height:15px}.rLocJG_unavailable{color:var(--dsw-alias-label-tertiary);padding:4px 8px 0;font-size:11px;line-height:15px}.rLocJG_settingsHint{color:var(--dsw-alias-label-secondary);padding:4px 8px 0;font-size:11px;line-height:15px}.rLocJG_pricing{color:var(--dsw-alias-label-tertiary);padding:4px 8px 0;font-size:11px;line-height:15px}.rLocJG_custom{border-top:1px solid var(--dsw-alias-border-l2);margin-top:16px;padding:16px 0 0}.rLocJG_customTitle{margin:0 0 6px;font-size:13px;line-height:17px}.rLocJG_customNote{color:var(--dsw-alias-label-tertiary);margin:4px 0;font-size:11px;line-height:15px}.rLocJG_stage{border:0;border-top:1px solid var(--dsw-alias-border-l2);margin:12px 0 0;padding:12px 0 0}.rLocJG_stageToggle{align-items:center;gap:6px;font-size:12px;line-height:16px;display:inline-flex}.rLocJG_fieldGrid{grid-template-columns:1fr;gap:8px;display:grid}.rLocJG_field{min-width:0;color:var(--dsw-alias-label-secondary);flex-direction:column;gap:4px;margin-top:8px;font-size:11px;line-height:15px;display:flex}.rLocJG_field input,.rLocJG_field select{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);width:100%;min-width:0;min-height:30px;color:var(--dsw-alias-label-primary);border-radius:7px;padding:4px 6px}.rLocJG_field input:focus-visible,.rLocJG_field select:focus-visible,.rLocJG_actions button:focus-visible{outline-offset:2px;outline:2px solid}.rLocJG_actions{flex-wrap:wrap;gap:8px;margin-top:10px;display:flex}.rLocJG_actions button{border:1px solid var(--dsw-alias-border-l2);min-height:30px;color:var(--dsw-alias-label-primary);background:0 0;border-radius:7px;padding:4px 8px}.rLocJG_actions button:active:not(:disabled){transform:scale(.98)}.rLocJG_actions button:disabled{opacity:.6}@media (width<=560px){.rLocJG_profileGrid{grid-template-columns:1fr}}.rLocJG_autoCompact{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;margin-top:24px;padding:16px}.rLocJG_llmNotice{border:1px solid var(--dsw-alias-border-l2);border-left:4px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-state-warn-tertiary);border-radius:8px;margin:12px 0;padding:14px 16px}.rLocJG_btnChip{appearance:none;font:inherit;border:1px solid var(--dsw-alias-border-l3);cursor:pointer;color:inherit;background:0 0;border-radius:999px;padding:2px 8px;font-size:11px}.rLocJG_autoCompactTitle{margin:0 0 8px;font-size:15px;font-weight:600}.rLocJG_autoCompactRisk{opacity:.9;margin:8px 0 0;font-size:12px}.rLocJG_savingsCard{border:1px solid var(--dsw-alias-border-l2);border-radius:8px;flex-direction:column;gap:4px;margin-top:14px;padding:10px 12px;display:flex}.rLocJG_savingsRow{justify-content:space-between;align-items:baseline;gap:12px;display:flex}.rLocJG_savingsNetPositive strong{color:var(--dsw-alias-state-success-primary)}.rLocJG_savingsNetNegative strong{color:var(--dsw-alias-state-warn-primary)}.rLocJG_savingsMuted{opacity:.66;font-size:.92em}.rLocJG_savingsBreakdown{border-top:1px solid var(--dsw-alias-border-l2);margin-top:4px;padding-top:4px}.rLocJG_savingsNote{opacity:.5;margin-top:4px;font-size:.85em}.rLocJG_statusHeader{flex-wrap:wrap;gap:8px;margin:0 0 12px;display:flex}.rLocJG_statusChip{border:1px solid var(--dsw-alias-border-l2);border-radius:10px;flex-direction:column;gap:2px;min-width:96px;padding:6px 10px;display:flex}.rLocJG_statusChipLabel{color:var(--dsw-alias-label-tertiary);font-size:.72em}.rLocJG_statusChipValue{font-weight:600}.rLocJG_profileGroup{margin-bottom:10px}.rLocJG_profileGroupHead{align-items:center;gap:8px;margin-bottom:6px;display:flex}.rLocJG_profileGroupTitle{color:var(--dsw-alias-label-secondary);font-size:.85em}.rLocJG_thresholdRow{flex-wrap:wrap;align-items:center;gap:10px;display:flex}.rLocJG_thresholdSlider{flex:1;min-width:160px}.rLocJG_matrixTable{border-collapse:collapse;width:100%;font-size:.9em}.rLocJG_matrixTable th,.rLocJG_matrixTable td{text-align:left;border-bottom:1px solid var(--dsw-alias-border-l2);vertical-align:top;padding:6px 8px}.rLocJG_matrixLocked{opacity:.55}.rLocJG_matrixModeRow{flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px;display:flex}.rLocJG_capabilityHint{color:var(--dsw-alias-label-tertiary);cursor:help;margin-left:4px}.rLocJG_srOnly{clip:rect(0 0 0 0);white-space:nowrap;width:1px;height:1px;position:absolute;overflow:hidden}.rLocJG_anchorLink{color:var(--dsw-alias-button-primary-fill)}.rLocJG_guideRestartRow{margin:0 0 10px}@media (width<=560px){.rLocJG_matrixTable thead{display:none}.rLocJG_matrixTable tr{border-bottom:1px solid var(--dsw-alias-border-l2);padding:6px 0;display:block}.rLocJG_matrixTable th,.rLocJG_matrixTable td{border:none;padding:2px 0;display:block}}";
		const tagId = "dsh-context-compression-improved/CompressionProfileSelector.module.css";
		if (typeof document !== "undefined" && document.querySelector(`style[data-plugin-css="${tagId}"]`) === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-context-compression-improved";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default = {
			"actions": "rLocJG_actions",
			"anchorLink": "rLocJG_anchorLink",
			"autoCompact": "rLocJG_autoCompact",
			"autoCompactRisk": "rLocJG_autoCompactRisk",
			"autoCompactTitle": "rLocJG_autoCompactTitle",
			"btnChip": "rLocJG_btnChip",
			"button": "rLocJG_button",
			"capabilityHint": "rLocJG_capabilityHint",
			"chevron": "rLocJG_chevron",
			"copy": "rLocJG_copy",
			"custom": "rLocJG_custom",
			"customNote": "rLocJG_customNote",
			"customTitle": "rLocJG_customTitle",
			"error": "rLocJG_error",
			"field": "rLocJG_field",
			"fieldGrid": "rLocJG_fieldGrid",
			"guideRestartRow": "rLocJG_guideRestartRow",
			"label": "rLocJG_label",
			"llmNotice": "rLocJG_llmNotice",
			"matrixLocked": "rLocJG_matrixLocked",
			"matrixModeRow": "rLocJG_matrixModeRow",
			"matrixTable": "rLocJG_matrixTable",
			"menuCopy": "rLocJG_menuCopy",
			"menuDetail": "rLocJG_menuDetail",
			"menuTitle": "rLocJG_menuTitle",
			"pricing": "rLocJG_pricing",
			"profileCard": "rLocJG_profileCard",
			"profileCardDetail": "rLocJG_profileCardDetail",
			"profileCardTitle": "rLocJG_profileCardTitle",
			"profileCardTop": "rLocJG_profileCardTop",
			"profileCurrent": "rLocJG_profileCurrent",
			"profileGrid": "rLocJG_profileGrid",
			"profileGroup": "rLocJG_profileGroup",
			"profileGroupHead": "rLocJG_profileGroupHead",
			"profileGroupTitle": "rLocJG_profileGroupTitle",
			"root": "rLocJG_root",
			"savingsBreakdown": "rLocJG_savingsBreakdown",
			"savingsCard": "rLocJG_savingsCard",
			"savingsMuted": "rLocJG_savingsMuted",
			"savingsNetNegative": "rLocJG_savingsNetNegative",
			"savingsNetPositive": "rLocJG_savingsNetPositive",
			"savingsNote": "rLocJG_savingsNote",
			"savingsRow": "rLocJG_savingsRow",
			"settingsDescription": "rLocJG_settingsDescription",
			"settingsHint": "rLocJG_settingsHint",
			"settingsSection": "rLocJG_settingsSection",
			"settingsTitle": "rLocJG_settingsTitle",
			"srOnly": "rLocJG_srOnly",
			"stage": "rLocJG_stage",
			"stageToggle": "rLocJG_stageToggle",
			"statusChip": "rLocJG_statusChip",
			"statusChipLabel": "rLocJG_statusChipLabel",
			"statusChipValue": "rLocJG_statusChipValue",
			"statusHeader": "rLocJG_statusHeader",
			"thresholdRow": "rLocJG_thresholdRow",
			"thresholdSlider": "rLocJG_thresholdSlider",
			"unavailable": "rLocJG_unavailable",
			"value": "rLocJG_value"
		};
		//#endregion
		//#region src/runtime/fold-route.ts
		const named = (value) => typeof value === "string" && value.trim() !== "";
		/** True when the sediment section names a fold channel of its own. */
		function hasDedicatedFoldRoute(sediment) {
			return sediment?.foldMode === "host" || sediment?.foldMode === "direct";
		}
		/** Project the estimator channel onto the fold keys. */
		function foldFromEstimator(estimator, mode) {
			const rawProvider = estimator.estimatorProvider;
			const rawModel = estimator.estimatorModel;
			const rawBase = estimator.estimatorBaseUrl;
			const rawKey = estimator.estimatorApiKey;
			const provider = named(rawProvider) ? rawProvider : void 0;
			const model = named(rawModel) ? rawModel : void 0;
			const base = named(rawBase) ? rawBase : void 0;
			const key = named(rawKey) ? rawKey : void 0;
			return {
				foldMode: mode,
				...mode === "direct" && base !== void 0 ? { foldBaseUrl: base } : {},
				...mode === "direct" && key !== void 0 ? { foldBaseUrlKey: key } : {},
				...provider === void 0 ? {} : {
					foldStrataProvider: provider,
					foldLocal35Provider: provider
				},
				...model === void 0 ? {} : {
					foldStrataModel: model,
					foldLocal35Model: model
				}
			};
		}
		/**
		* The sediment section as the LLM channels should read it: unchanged when a
		* dedicated fold route exists or the user never opted into `llm-first`, and
		* otherwise carrying the estimator route under the fold keys.
		*/
		function resolveFoldChannel(sediment, estimator) {
			if (sediment === void 0) return void 0;
			if (hasDedicatedFoldRoute(sediment)) return sediment;
			if (sediment.mode !== "llm-first") return sediment;
			const estimatorMode = estimator?.estimatorMode;
			if (estimator === void 0 || estimatorMode !== "host" && estimatorMode !== "direct") return sediment;
			return {
				...sediment,
				...foldFromEstimator(estimator, estimatorMode)
			};
		}
		/** Whether one turn may spend an LLM call on narrative fold/digest/denoise. */
		function foldChannelReady(sediment, estimator) {
			return hasDedicatedFoldRoute(resolveFoldChannel(sediment, estimator));
		}
		//#endregion
		//#region src/client/SettingsGroup.tsx
		/**
		* SettingsGroup: collapsible section container for the refactored settings panel.
		*
		* Plan: cci-longterm-refactor v0.14.2 (F22)
		*
		* Renders a titled, collapsible region with an "N modified" badge
		* when child values differ from their defaults.
		*
		* @module dsh-context-compression-improved/client/SettingsGroup
		*/
		/** Persistent collapse state via localStorage key derived from title. */
		function storageKey(title) {
			return `cci-group-${title.toLowerCase().replace(/\s+/g, "-")}`;
		}
		function SettingsGroup({ title, badge, defaultOpen, modifiedCount = 0, children }) {
			const key = storageKey(title);
			const [open, setOpen] = (0, react.useState)(() => {
				try {
					const stored = localStorage.getItem(key);
					return stored !== null ? stored === "1" : defaultOpen;
				} catch {
					return defaultOpen;
				}
			});
			const toggle = () => {
				const next = !open;
				setOpen(next);
				try {
					localStorage.setItem(key, next ? "1" : "0");
				} catch {}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				style: { marginBottom: 12 },
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: toggle,
					"aria-expanded": open,
					style: {
						display: "flex",
						alignItems: "center",
						gap: 6,
						width: "100%",
						textAlign: "left",
						background: "none",
						border: "none",
						cursor: "pointer",
						padding: "6px 0",
						fontWeight: 600,
						fontSize: "0.95em"
					},
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: open ? "▾" : "▸" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: title }),
						badge ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								fontSize: "0.75em",
								opacity: .7,
								marginLeft: 4
							},
							children: [
								"[",
								badge,
								"]"
							]
						}) : null,
						modifiedCount > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							style: {
								fontSize: "0.75em",
								background: "var(--dsw-alias-button-primary-fill)",
								color: "var(--dsw-alias-label-on-color)",
								borderRadius: 10,
								padding: "1px 6px",
								marginLeft: 6
							},
							children: [modifiedCount, " 项已修改"]
						}) : null
					]
				}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					style: { paddingLeft: 12 },
					children
				}) : null]
			});
		}
		//#endregion
		//#region src/client/settings-status-header.tsx
		/**
		* A 组前置：状态头（spec §1）。
		*
		* Four chips answering "what is in force right now": profile, trigger water
		* line, net saving, and the sediment mode with its route light. Pure props —
		* the component never reaches for ctx (bundle chain has no hookContext).
		*
		* @module dsh-context-compression-improved/client/settings-status-header
		*/
		function fmtTokens(tokens) {
			if (tokens === void 0 || !Number.isFinite(tokens)) return "—";
			if (Math.abs(tokens) >= 1e6) return `${(tokens / 1e6).toFixed(1)}M`;
			if (Math.abs(tokens) >= 1e3) return `${(tokens / 1e3).toFixed(1)}K`;
			return String(Math.round(tokens));
		}
		/** The status header: four read-out chips, no controls. */
		function SettingsStatusHeader({ profileLabel, thresholdPercent, netSavedTokens, mode, routeConfigured, t }) {
			const chips = [
				{
					key: "profile",
					label: t("statusHeader.profile"),
					value: profileLabel
				},
				{
					key: "threshold",
					label: t("statusHeader.threshold"),
					value: `${thresholdPercent}%`
				},
				{
					key: "net",
					label: t("statusHeader.netSaved"),
					value: fmtTokens(netSavedTokens)
				},
				{
					key: "mode",
					label: t("statusHeader.mode"),
					value: mode === "llm-first" ? routeConfigured ? t("sediment.llmFirst") : `${t("sediment.llmFirst")} · ${t("statusHeader.routePending")}` : t("sediment.mechanical"),
					...mode === "llm-first" && !routeConfigured ? { tone: "warn" } : {}
				}
			];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.statusHeader,
				role: "group",
				"aria-label": t("statusHeader.title"),
				children: chips.map((chip) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.statusChip,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.statusChipLabel,
						children: chip.label
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: chip.tone === "warn" ? _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk : _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.statusChipValue,
						children: chip.value
					})]
				}, chip.key))
			});
		}
		//#endregion
		//#region src/client/settings-profiles.tsx
		/**
		* A 组：档位选择（spec §1）。
		*
		* Three groups (4 / 3 / 3) instead of one flat 10-card grid: the everyday
		* tiers first, the cost-aware tiers next, and the experimental/comparison
		* tiers behind a collapse so the page's first screen stays decidable.
		*
		* @module dsh-context-compression-improved/client/settings-profiles
		*/
		/** Group split of the ten profiles, in display order. */
		const PROFILE_GROUPS = [
			{
				key: "main",
				members: [
					"off",
					"native",
					"balanced",
					"cache-strict"
				]
			},
			{
				key: "advanced",
				members: [
					"savings",
					"adaptive",
					"tokenpilot-inspired"
				]
			},
			{
				key: "experimental",
				members: [
					"ptc",
					"flash-tuned",
					"custom"
				]
			}
		];
		/** The A group: grouped profile cards with a collapsible experimental row. */
		function SettingsProfiles({ current, disabled, select, t }) {
			const [showExperimental, setShowExperimental] = (0, react.useState)(false);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: PROFILE_GROUPS.map((group) => {
				const collapsed = group.key === "experimental" && !showExperimental;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileGroup,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileGroupHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileGroupTitle,
							children: t(`profileGroup.${group.key}`)
						}), group.key === "experimental" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.btnChip,
							"aria-expanded": showExperimental,
							onClick: () => {
								setShowExperimental((value) => !value);
							},
							children: showExperimental ? t("group.collapse") : t("group.expand")
						}) : null]
					}), collapsed ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileGrid,
						children: group.members.filter((profile) => COMPRESSION_PROFILES.includes(profile)).map((profile) => {
							const selected = profile === current;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileCard,
								"aria-pressed": selected,
								disabled,
								onClick: () => {
									select(profile);
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileCardTop,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileCardTitle,
										children: t(`profile.${profile}`)
									}), selected ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileCurrent,
										children: t("profile.current")
									}) : null]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.profileCardDetail,
									children: t(`detail.${profile}`)
								})]
							}, profile);
						})
					})]
				}, group.key);
			}) });
		}
		const QUICK_VALUES = [
			70,
			80,
			85
		];
		/** The B group: slider + quick presets + effective chip. */
		function SettingsThreshold({ value, disabled, save, settle, t }) {
			const [draft, setDraft] = (0, react.useState)(value);
			const confirmed = (0, react.useRef)(value);
			const timer = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				setDraft(value);
				confirmed.current = value;
			}, [value]);
			(0, react.useEffect)(() => () => {
				if (timer.current !== null) clearTimeout(timer.current);
			}, []);
			const commit = (next) => {
				setDraft(next);
				if (timer.current !== null) clearTimeout(timer.current);
				timer.current = setTimeout(() => {
					if (next === confirmed.current) return;
					settle(() => save(next).then(() => {
						confirmed.current = next;
					}, (error) => {
						setDraft(confirmed.current);
						throw error;
					}));
				}, 600);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"aria-labelledby": "context-compression-threshold-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-threshold-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("autoCompact.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("autoCompact.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.thresholdRow,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.thresholdSlider,
								type: "range",
								min: AUTO_COMPACT_THRESHOLD_LIMITS.min,
								max: AUTO_COMPACT_THRESHOLD_LIMITS.max,
								step: AUTO_COMPACT_THRESHOLD_LIMITS.step,
								value: draft,
								disabled,
								"aria-label": t("autoCompact.sliderLabel"),
								"aria-valuetext": `${draft}%`,
								onChange: (event) => {
									commit(Number(event.currentTarget.value));
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.statusChipValue,
								children: [draft, "%"]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									t("autoCompact.effective"),
									" ",
									value,
									"%"
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.actions,
						children: QUICK_VALUES.map((quick) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.btnChip,
							disabled,
							"aria-pressed": draft === quick,
							onClick: () => {
								commit(quick);
							},
							children: [quick, "%"]
						}, quick))
					}),
					draft >= 85 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk,
						role: "note",
						children: t("autoCompact.riskHigh")
					}) : null
				]
			});
		}
		//#endregion
		//#region src/client/settings-capabilities.tsx
		/** A locked row is only meaningful under the tokenpilot-inspired profile. */
		const TOKENPILOT_ONLY = "tokenpilot-inspired";
		function SettingsCapabilities(props) {
			const { profile, codeSkeleton, sedimentEnabled, sedimentMode, sedimentRouteConfigured, forwardEnabled, monitorPanel, presetOptions, cardMerge, disabled, saveCodeSkeleton, saveSediment, saveSedimentMode, saveForward, saveMonitorPanel, savePresetOptions, settle, t } = props;
			const tokenpilot = profile === TOKENPILOT_ONLY;
			const lockHint = tokenpilot ? "" : t("capabilities.locked");
			const switchFor = (id, checked, locked, onChange) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				type: "checkbox",
				role: "switch",
				"aria-checked": checked,
				"aria-label": t(`capabilities.${id}`),
				checked,
				disabled: disabled || locked,
				onChange: (event) => {
					settle(() => onChange(event.currentTarget.checked));
				}
			});
			const row = (id, control, locked, extra) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", {
				"data-row": `capabilities.${id}`,
				className: locked ? _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.matrixLocked : void 0,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("th", {
						scope: "row",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t(`capabilities.${id}`) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.capabilityHint,
							title: t(`capabilities.${id}.hint`),
							"aria-hidden": "true",
							children: "?"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t(`capabilities.${id}.impact`)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [
						control,
						locked && lockHint !== "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: lockHint
						}) : null,
						extra
					] })
				]
			}, id);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.matrixTable,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("caption", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.srOnly,
						children: t("capabilities.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: t("capabilities.capability")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: t("capabilities.impact")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: t("capabilities.state")
						})
					] }) }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tbody", { children: [
						row("code-skeleton", switchFor("code-skeleton", codeSkeleton, false, saveCodeSkeleton), false),
						row("sediment", switchFor("sediment", sedimentEnabled, false, saveSediment), false, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.matrixModeRow,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: t("sediment.mode")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									"aria-label": t("sediment.mode"),
									value: sedimentMode,
									disabled: disabled || !sedimentEnabled,
									onChange: (event) => {
										const mode = event.currentTarget.value;
										settle(() => saveSedimentMode(mode));
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "mechanical",
										children: t("sediment.mechanical")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "llm-first",
										children: t("sediment.llmFirst")
									})]
								}),
								sedimentMode === "llm-first" && !sedimentRouteConfigured ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk,
									role: "note",
									children: [
										t("sediment.modeNeedsRoute"),
										" ",
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
											className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.anchorLink,
											href: "#context-compression-routing",
											children: t("sediment.goRouting")
										})
									]
								}) : null
							]
						})),
						row("forward", switchFor("forward", forwardEnabled, false, saveForward), false, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: t("capabilities.forward.note")
						})),
						row("monitor-panel", switchFor("monitor-panel", monitorPanel, false, saveMonitorPanel), false),
						row("dedupe", switchFor("dedupe", presetOptions?.dedupeToolResults === true, !tokenpilot, (next) => savePresetOptions({ dedupeToolResults: next })), !tokenpilot),
						row("summary-locator", switchFor("summary-locator", presetOptions?.summaryLocator === true, !tokenpilot, (next) => savePresetOptions({ summaryLocator: next })), !tokenpilot),
						row("prefix-stabilizer", switchFor("prefix-stabilizer", presetOptions?.prefixStabilizer === true, !tokenpilot, (next) => savePresetOptions({ prefixStabilizer: next })), !tokenpilot),
						row("read-state", switchFor("read-state", presetOptions?.readState === true, !tokenpilot, (next) => savePresetOptions({ readState: next })), !tokenpilot),
						row("card-merge", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: cardMerge?.enabled === true ? t("capabilities.on") : t("capabilities.off")
						}), true, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: t("capabilities.cardMergeKnobs").replace("{maxCards}", String(cardMerge?.mergeMaxCards ?? "—")).replace("{minTokens}", String(cardMerge?.mergeMinTokens ?? "—")).replace("{breakEven}", String(cardMerge?.mergeBreakEven ?? "—"))
						}))
					] })
				]
			});
		}
		//#endregion
		//#region src/client/EstimatorControls.tsx
		/**
		* TokenPilot-inspired estimator channel card components.
		*
		* Extracted from CompressionProfileSelector.tsx to reduce god-module size.
		*
		* @module dsh-context-compression-improved/client/EstimatorControls
		*/
		/**
		* The estimator card is gated on the tokenpilot-inspired profile, because
		* `presetOptions` is merged into that profile alone. A card that merely
		* disappears reads as a missing feature — the first real-machine report was
		* exactly that — so keep the heading and its anchor id in place and spend them
		* on the reason plus the profile that unlocks the card. The gate itself is
		* unchanged: no estimator control exists outside tokenpilot-inspired.
		*
		* Exported from the estimator card's own module so the gated card and its
		* explanation cannot drift apart.
		*/
		function EstimatorInactiveNotice({ profile, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompact,
				"aria-labelledby": "context-compression-estimator-title",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
					id: "context-compression-estimator-title",
					className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
					children: t("estimator.title")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
					children: t("estimator.inactive").replace("{profile}", profile)
				})]
			});
		}
		const ESTIMATOR_CATALOG_ROUTE = "/api/dsh-context-compression-improved/estimator-catalog";
		/**
		* TokenPilot-inspired estimator channel card. Shown only while the
		* tokenpilot-inspired profile is selected, and split by channel:
		*
		* - `host` reuses the providers and credentials the user already configured in
		*   DSH through the Harness `llm` service, so this card names a provider and a
		*   model and accepts NO API key — the key field belongs to the direct channel
		*   alone.
		* - `direct` talks to a native OpenAI-compatible endpoint, which is the only
		*   channel that carries its own base URL and write-only key.
		*
		* The whole card is advisory: an unconfigured or failing endpoint keeps every
		* consumer on its rule-only fallback.
		*/
		function EstimatorControls({ options, disabled, save, settle, t }) {
			const [keyDraft, setKeyDraft] = (0, react.useState)("");
			const [baseUrl, setBaseUrl] = (0, react.useState)(options.estimatorBaseUrl ?? "");
			const [model, setModel] = (0, react.useState)(options.estimatorModel ?? "");
			const [provider, setProvider] = (0, react.useState)(options.estimatorProvider ?? "");
			const mode = options.estimatorMode ?? "";
			const [catalog, setCatalog] = (0, react.useState)();
			(0, react.useEffect)(() => {
				if (mode !== "host") return;
				let alive = true;
				let attempts = 0;
				const load = async () => {
					try {
						const response = await fetch(ESTIMATOR_CATALOG_ROUTE, { headers: { "cache-control": "no-cache" } });
						return response.ok ? await response.json() : void 0;
					} catch {
						return;
					}
				};
				const tick = () => {
					attempts += 1;
					load().then((body) => {
						if (!alive) return;
						if (body !== void 0 && (body.providers?.length ?? 0) > 0) {
							setCatalog(body);
							return;
						}
						if (attempts < 10) setTimeout(tick, 3e3);
					});
				};
				tick();
				return () => {
					alive = false;
				};
			}, [mode]);
			const hostProviders = catalog?.providers ?? [];
			const providerDraft = provider;
			const hostModels = hostProviders.filter((entry) => providerDraft === "" || entry.id === providerDraft).flatMap((entry) => entry.models.map((model) => ({
				...model,
				provider: entry.id
			})));
			const hostProvider = hostProviders.find((entry) => entry.id === providerDraft) ?? hostProviders.find((entry) => entry.id === (options.estimatorProvider ?? ""));
			const hasKey = (options.estimatorApiKey ?? "") !== "";
			const commit = (patch) => {
				settle(() => save(patch));
			};
			const overrideProvider = options.estimatorProvider ?? "";
			const overrideModel = options.estimatorModel ?? "";
			const effectiveProvider = overrideProvider !== "" ? overrideProvider : catalog?.selection?.provider ?? "";
			const effectiveModel = overrideModel !== "" ? overrideModel : catalog?.selection?.model ?? "";
			const effectiveRoute = effectiveProvider !== "" && effectiveModel !== "" ? `${effectiveProvider} / ${effectiveModel}` : t("estimator.hostUnresolved");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompact,
				"aria-labelledby": "context-compression-estimator-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-estimator-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("estimator.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("estimator.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.mode") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							value: mode,
							disabled,
							onChange: (event) => {
								settle(() => save({ estimatorMode: event.currentTarget.value }));
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "",
									children: t("estimator.mode.off")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "host",
									children: t("estimator.mode.host")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "direct",
									children: t("estimator.mode.direct")
								})
							]
						})]
					}),
					mode === "" ? null : mode === "host" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.provider") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "text",
								list: "estimator-provider-options",
								value: provider,
								disabled,
								placeholder: t("estimator.provider.placeholder"),
								onChange: (event) => {
									const next = event.currentTarget.value;
									setProvider(next);
									if (next !== "" && hostProviders.some((entry) => entry.id === next)) commit({ estimatorProvider: next });
								},
								onBlur: () => {
									if (provider !== (options.estimatorProvider ?? "")) commit({ estimatorProvider: provider });
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("datalist", {
							id: "estimator-provider-options",
							children: hostProviders.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
								value: entry.id,
								children: [entry.name === "" ? entry.id : entry.name, entry.error === void 0 ? "" : ` (${entry.error})`]
							}, entry.id))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.model") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "text",
								list: "estimator-model-options",
								value: model,
								disabled,
								placeholder: t("estimator.model.placeholder"),
								onChange: (event) => {
									const next = event.currentTarget.value;
									setModel(next);
									if (next !== "" && hostModels.some((entry) => entry.id === next)) commit({ estimatorModel: next });
								},
								onBlur: () => {
									if (model !== (options.estimatorModel ?? "")) commit({ estimatorModel: model });
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("datalist", {
							id: "estimator-model-options",
							children: hostModels.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: entry.id,
								children: entry.name
							}, `${entry.provider}\0${entry.id}`))
						}),
						hostProvider?.error === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
							children: String(hostProvider.error)
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
							children: t("estimator.hostReuse")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk,
							children: t("estimator.hostWarning")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
							children: t("estimator.hostRoute").replace("{route}", effectiveRoute)
						})
					] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.baseUrl") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "text",
								value: baseUrl,
								disabled,
								placeholder: "https://127.0.0.1:8000/v1",
								onChange: (event) => {
									setBaseUrl(event.currentTarget.value);
								},
								onBlur: () => {
									if (baseUrl !== (options.estimatorBaseUrl ?? "")) commit({ estimatorBaseUrl: baseUrl });
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.model") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "text",
								value: model,
								disabled,
								onChange: (event) => {
									setModel(event.currentTarget.value);
								},
								onBlur: () => {
									if (model !== (options.estimatorModel ?? "")) commit({ estimatorModel: model });
								}
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("estimator.apiKey") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									style: {
										display: "flex",
										gap: "6px"
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "password",
										autoComplete: "off",
										spellCheck: false,
										value: keyDraft,
										disabled,
										placeholder: hasKey ? t("estimator.apiKey.set") : t("estimator.apiKey.placeholder"),
										onChange: (event) => {
											setKeyDraft(event.currentTarget.value);
										},
										onBlur: () => {
											const next = keyDraft.trim();
											if (next === "") return;
											settle(() => save({ estimatorApiKey: next }));
											setKeyDraft("");
										},
										onKeyDown: (event) => {
											if (event.key === "Enter") event.currentTarget.blur();
										}
									}), hasKey ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										disabled,
										onClick: () => {
											settle(() => save({ estimatorApiKey: void 0 }));
										},
										children: t("estimator.apiKey.clear")
									}) : null]
								}),
								hasKey ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
									children: t("estimator.apiKey.overwrite")
								}) : null
							]
						})
					] })
				]
			});
		}
		//#endregion
		//#region src/client/settings-routing-labels.ts
		/**
		* Resolve the turn-tail fold route for display. With no dedicated route the
		* runtime borrows the estimator channel under `llm-first` (fold-route.ts), so
		* the card has to show that route rather than「未配置」for a channel that works.
		* @param sediment - the persisted sediment section.
		* @param t - locale lookup.
		* @param estimator - the persisted presetOptions section (the borrowed route).
		*/
		function foldRouteLabel(sediment, t, estimator) {
			const fold = resolveFoldChannel(sediment, estimator);
			const mode = fold?.foldMode ?? "";
			if (mode === "") return {
				label: t("llm.route.off"),
				host: false,
				configured: false
			};
			const strata = fold?.foldStrataModel?.trim() ?? "";
			const local35 = fold?.foldLocal35Model?.trim() ?? "";
			if (mode === "direct") {
				const route = [
					fold?.foldBaseUrl?.trim() ?? "",
					strata === "" ? "" : `≤2K: ${strata}`,
					local35 === "" ? "" : `2–8K: ${local35}`
				].filter((part) => part !== "").join(" · ") || "—";
				return {
					label: t("llm.route.direct").replace("{route}", route),
					host: false,
					configured: true
				};
			}
			const route = [fold?.foldStrataProvider?.trim() ?? "", strata].filter((part) => part !== "").join(" / ") || "—";
			return {
				label: t("llm.route.host").replace("{route}", route),
				host: true,
				configured: true
			};
		}
		//#endregion
		//#region src/client/settings-routing.tsx
		/**
		* D 组：路由与费用（spec §1 / C6 / R6）。
		*
		* Everything that can spend money lives here in one place: the estimator
		* route (unchanged controls, moved), the sediment fold route, the two-route
		* cost notice, the read-only advisor route and the pricing footnote. The
		* "route not configured" story for `llm-first` is anchored here.
		*
		* @module dsh-context-compression-improved/client/settings-routing
		*/
		/** The D group. */
		function SettingsRouting({ profile, presetOptions, sediment, mode, disabled, savePresetOptions, settle, t }) {
			const fold = foldRouteLabel(sediment, t, presetOptions);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				id: "context-compression-routing",
				"aria-labelledby": "context-compression-routing-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-routing-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("routing.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("routing.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: t("routing.foldRoute")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: fold.label })]
					}),
					mode === "llm-first" && !fold.configured ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk,
						role: "note",
						children: t("routing.foldMissing")
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: t("routing.estimatorRoute")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("routing.estimatorNote") })]
					}),
					profile === "tokenpilot-inspired" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EstimatorControls, {
						options: presetOptions ?? {},
						disabled,
						save: savePresetOptions,
						settle,
						t
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EstimatorInactiveNotice, {
						profile: t(`profile.${profile}`),
						t
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsNote,
						children: t("routing.costNote")
					})
				]
			});
		}
		//#endregion
		//#region src/client/settings-takeover.tsx
		/**
		* F 组：全量压缩接管（plan cci-breakpoint-hot-compression Phase 4, task_35）。
		*
		* ONE group owns the digest master switch and the eleven takeover keys: the
		* row that the switch swaps in is the same row the bands configure, so
		* splitting them across groups would let a user tune a band nobody reads.
		*
		* Three rules the widget enforces rather than documents:
		*   1. Turning the takeover on asks once (`window.confirm`, the danger copy) —
		*      it changes WHEN the Host compacts, which is not a cosmetic change.
		*   2. An urgent band above the regular 400k ceiling needs the explicit
		*      confirmation bit; without it the field refuses the value and says why,
		*      the same wording the settings boundary throws (D4).
		*   3. The row config (ratio / headroom) lands at COMPOSITION time, so the hint
		*      under it says "restart required", while the bands themselves are live.
		*
		* @module dsh-context-compression-improved/client/settings-takeover
		*/
		/** Bounds mirrored from the settings boundary: the widget refuses what it would. */
		const TAKEOVER_UI_BOUNDS = {
			trigger: {
				min: 3e5,
				max: 4e5
			},
			urgent: {
				min: 4e5,
				max: 5e5
			},
			retain: {
				min: 2e3,
				max: 2e5
			},
			headroom: {
				min: 0,
				max: 2e5
			},
			percent: {
				min: 20,
				max: 90
			},
			throttle: {
				min: 5e3,
				max: 12e4
			},
			maxPerTurn: {
				min: 1,
				max: 4
			}
		};
		const SNAP_VALUES = [
			"natural",
			"round",
			"off"
		];
		function SettingsTakeover({ digestEnabled, values, disabled, save, settle, t }) {
			const [error, setError] = (0, react.useState)(null);
			const [draft, setDraft] = (0, react.useState)(values);
			(0, react.useEffect)(() => {
				setDraft(values);
			}, [values]);
			const commit = (patch) => {
				setError(null);
				settle(() => save(patch));
			};
			const numeric = (labelKey, key, bounds) => {
				const raw = draft[key];
				const value = typeof raw === "number" ? raw : bounds.min;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					style: {
						display: "flex",
						alignItems: "center",
						gap: 8,
						marginBottom: 4
					},
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						style: { minWidth: 220 },
						children: t(labelKey)
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						type: "number",
						min: bounds.min,
						max: bounds.max,
						step: 1,
						value,
						disabled,
						"aria-label": t(labelKey),
						onChange: (event) => {
							const next = Number(event.currentTarget.value);
							setDraft((current) => ({
								...current,
								[key]: next
							}));
						},
						onBlur: () => {
							const next = Number(draft[key] ?? bounds.min);
							if (!Number.isSafeInteger(next) || next < bounds.min || next > bounds.max) {
								setError(`${t(labelKey)}: ${bounds.min}..${bounds.max}`);
								setDraft((current) => ({
									...current,
									[key]: values[key]
								}));
								return;
							}
							if (key === "compactUrgentTokens" && next > 4e5 && !draft.compactUpgradeConfirmed) {
								setError(t("takeover.upgradeRequired"));
								setDraft((current) => ({
									...current,
									[key]: values[key]
								}));
								return;
							}
							if (key === "compactUrgentTokens" && next <= draft.compactTriggerTokens) {
								setError(t("takeover.urgentAboveTrigger"));
								setDraft((current) => ({
									...current,
									[key]: values[key]
								}));
								return;
							}
							if (next !== values[key]) commit({ [key]: next });
						}
					})]
				}, key);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"aria-labelledby": "context-compression-takeover-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-takeover-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("takeover.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("takeover.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: digestEnabled,
								disabled,
								"aria-label": t("takeover.digestLabel"),
								onChange: (event) => {
									commit({ digestEnabled: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("takeover.digestLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("takeover.digestHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: draft.compactTakeover,
							disabled,
							"aria-label": t("takeover.switchLabel"),
							onChange: (event) => {
								const next = event.currentTarget.checked;
								if (next) {
									let confirmed;
									try {
										confirmed = typeof window === "undefined" ? true : window.confirm(t("takeover.dangerConfirm"));
									} catch {
										confirmed = true;
									}
									if (!confirmed) return;
								}
								commit({ compactTakeover: next });
							}
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("takeover.switchLabel") })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("takeover.switchHint")
					}),
					numeric("takeover.triggerLabel", "compactTriggerTokens", TAKEOVER_UI_BOUNDS.trigger),
					numeric("takeover.urgentLabel", "compactUrgentTokens", TAKEOVER_UI_BOUNDS.urgent),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.compactUpgradeConfirmed,
								disabled,
								"aria-label": t("takeover.upgradeLabel"),
								onChange: (event) => {
									commit({ compactUpgradeConfirmed: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("takeover.upgradeLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactRisk,
								role: "note",
								children: t("takeover.upgradeDanger")
							})
						]
					}),
					numeric("takeover.retainLabel", "compactRetainTokens", TAKEOVER_UI_BOUNDS.retain),
					numeric("takeover.headroomLabel", "compactHeadroomTokens", TAKEOVER_UI_BOUNDS.headroom),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 220 },
							children: t("takeover.ratioLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "number",
							min: TAKEOVER_UI_BOUNDS.percent.min,
							max: TAKEOVER_UI_BOUNDS.percent.max,
							step: 1,
							value: draft.compactThresholdPercent ?? "",
							placeholder: t("takeover.ratioFollow"),
							disabled,
							"aria-label": t("takeover.ratioLabel"),
							onChange: (event) => {
								const text = event.currentTarget.value;
								setDraft((current) => ({
									...current,
									compactThresholdPercent: text === "" ? null : Number(text)
								}));
							},
							onBlur: () => {
								const next = draft.compactThresholdPercent;
								if (next === null) {
									commit({ compactThresholdPercent: null });
									return;
								}
								if (!Number.isSafeInteger(next) || next < 20 || next > 90) {
									setError(`${t("takeover.ratioLabel")}: 20..90`);
									setDraft((current) => ({
										...current,
										compactThresholdPercent: values.compactThresholdPercent
									}));
									return;
								}
								if (next !== values.compactThresholdPercent) commit({ compactThresholdPercent: next });
							}
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 220 },
							children: t("takeover.snapLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
							value: draft.compactBoundarySnap,
							disabled,
							"aria-label": t("takeover.snapLabel"),
							onChange: (event) => {
								commit({ compactBoundarySnap: event.currentTarget.value });
							},
							children: SNAP_VALUES.map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value,
								children: t(`takeover.snap.${value}`)
							}, value))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.compactEarlyRequiresCoverage,
								disabled,
								"aria-label": t("takeover.coverageLabel"),
								onChange: (event) => {
									commit({ compactEarlyRequiresCoverage: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("takeover.coverageLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("takeover.coverageHint")
							})
						]
					}),
					numeric("takeover.throttleLabel", "takeoverThrottleMs", TAKEOVER_UI_BOUNDS.throttle),
					numeric("takeover.maxPerTurnLabel", "takeoverMaxPerTurn", TAKEOVER_UI_BOUNDS.maxPerTurn),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("takeover.restartHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("takeover.notSidecar")
					}),
					error === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.error,
						role: "alert",
						children: error
					})
				]
			});
		}
		//#endregion
		//#region src/client/settings-lean.tsx
		/**
		* G 组：lean 等效层（plan cci-breakpoint-hot-compression Phase 6, task_63；
		* spec §五 F6）。
		*
		* The savings tier is two different costs, and the widget says which is which:
		*
		*   - the compact ratio / headroom live in the ROW config → restart required;
		*   - the tool mask and the two prompt sections take effect on the next
		*     assembly (immediate).
		*
		* The deny list is a free-text list because the runtime drops unknown names
		* with a warn, and the per-name badges come from the live read-back
		* (`trimmed` / `blocked`): a name the Host will not mask must never render as
		* done. When no read-back is available the badges say so instead of guessing.
		*
		* @module dsh-context-compression-improved/client/settings-lean
		*/
		/** Bounds mirrored from the settings boundary. */
		const LEAN_UI_BOUNDS = {
			ratio: {
				min: .15,
				max: .4
			},
			denyMax: 16
		};
		const SURFACE_VALUES = [
			"auto",
			"on",
			"off"
		];
		/** Parse a comma/newline separated deny list into a normalized array. */
		function parseDenyList(input) {
			const seen = /* @__PURE__ */ new Set();
			const out = [];
			for (const raw of input.split(/[\s,，]+/u)) {
				const name = raw.trim();
				if (name === "" || seen.has(name)) continue;
				seen.add(name);
				out.push(name);
			}
			return out;
		}
		function SettingsLean({ values, disabled, save, settle, t, mask }) {
			const [error, setError] = (0, react.useState)(null);
			const [draft, setDraft] = (0, react.useState)(values);
			const [denyText, setDenyText] = (0, react.useState)(values.leanToolDeny.join("\n"));
			(0, react.useEffect)(() => {
				setDraft(values);
			}, [values]);
			(0, react.useEffect)(() => {
				setDenyText(values.leanToolDeny.join("\n"));
			}, [values.leanToolDeny]);
			const commit = (patch) => {
				setError(null);
				settle(() => save(patch));
			};
			const badge = (name) => {
				if (mask === void 0) return void 0;
				if (mask.trimmed.includes(name)) return t("lean.masked");
				if (mask.blocked.includes(name)) return t("lean.unmaskable");
				if (mask.skipped.includes(name)) return t("lean.unknown");
				return t("lean.pending");
			};
			const names = parseDenyList(denyText);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"aria-labelledby": "context-compression-lean-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-lean-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("lean.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("lean.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 220 },
							children: t("lean.surfaceLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
							value: draft.leanSurface,
							disabled,
							"aria-label": t("lean.surfaceLabel"),
							onChange: (event) => {
								commit({ leanSurface: event.currentTarget.value });
							},
							children: SURFACE_VALUES.map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value,
								children: t(`lean.surface.${value}`)
							}, value))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("lean.surfaceHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 220 },
							children: t("lean.ratioLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "number",
							min: LEAN_UI_BOUNDS.ratio.min,
							max: LEAN_UI_BOUNDS.ratio.max,
							step: .05,
							value: draft.leanCompactRatio,
							disabled,
							"aria-label": t("lean.ratioLabel"),
							onChange: (event) => {
								setDraft((current) => ({
									...current,
									leanCompactRatio: Number(event.currentTarget.value)
								}));
							},
							onBlur: () => {
								const next = Number(draft.leanCompactRatio);
								if (!Number.isFinite(next) || next < LEAN_UI_BOUNDS.ratio.min || next > LEAN_UI_BOUNDS.ratio.max) {
									setError(`${t("lean.ratioLabel")}: ${LEAN_UI_BOUNDS.ratio.min}..${LEAN_UI_BOUNDS.ratio.max}`);
									setDraft((current) => ({
										...current,
										leanCompactRatio: values.leanCompactRatio
									}));
									return;
								}
								if (next !== values.leanCompactRatio) commit({ leanCompactRatio: next });
							}
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.leanPromptFree,
								disabled,
								"aria-label": t("lean.promptFreeLabel"),
								onChange: (event) => {
									commit({ leanPromptFree: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("lean.promptFreeLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("lean.promptFreeHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.leanCompactImmediate,
								disabled,
								"aria-label": t("lean.immediateLabel"),
								onChange: (event) => {
									commit({ leanCompactImmediate: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("lean.immediateLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("lean.immediateHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.leanNoPtc,
								disabled,
								"aria-label": t("lean.noPtcLabel"),
								onChange: (event) => {
									commit({ leanNoPtc: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("lean.noPtcLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("lean.noPtcHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "block",
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: {
								minWidth: 220,
								display: "inline-block"
							},
							children: t("lean.denyLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
							rows: 4,
							value: denyText,
							disabled,
							"aria-label": t("lean.denyLabel"),
							style: {
								width: "100%",
								fontFamily: "monospace"
							},
							onChange: (event) => {
								setDenyText(event.currentTarget.value);
							},
							onBlur: () => {
								const next = parseDenyList(denyText);
								if (next.length > LEAN_UI_BOUNDS.denyMax) {
									setError(`${t("lean.denyLabel")}: ≤${LEAN_UI_BOUNDS.denyMax}`);
									setDenyText(values.leanToolDeny.join("\n"));
									return;
								}
								setDenyText(next.join("\n"));
								if (next.join("\n") !== values.leanToolDeny.join("\n")) commit({ leanToolDeny: next });
							}
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						style: {
							margin: "4px 0 8px",
							paddingLeft: 20
						},
						children: names.map((name) => {
							const label = badge(name);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
								style: {
									fontFamily: "monospace",
									fontSize: 12
								},
								children: [name, label === void 0 ? ` — ${t("lean.maskUnavailable")}` : ` — ${label}`]
							}, name);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("lean.denyHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("lean.restartHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("lean.notSidecar")
					}),
					error === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.error,
						role: "alert",
						children: error
					})
				]
			});
		}
		//#endregion
		//#region src/client/settings-segment.tsx
		/**
		* H 组：断点预压缩的缓存/落卡参数（plan cci-breakpoint-hot-compression
		* checklist S2；spec B6）。
		*
		* These eight keys were runtime-only until S2: the pre-computation pipeline
		* existed and was tested, but the settings page could not reach it. The widget
		* keeps the SAME wording order as the spec table, and it says out loud that the
		* container keys (`segmentPrecompute` / `segmentApplyAt`) decide whether anything
		* happens at all — every other field is a cost bound on that pipeline.
		*
		* Bounds mirror the settings boundary (`config.ts`): an out-of-range value is a
		* named-field error here instead of a rejected composition bundle later.
		*
		* @module dsh-context-compression-improved/client/settings-segment
		*/
		/** Bounds mirrored from the settings boundary (`config.ts`). */
		const SEGMENT_UI_BOUNDS = {
			segmentTtlMs: {
				min: 6e4,
				max: 216e5
			},
			segmentCacheMax: {
				min: 1,
				max: 64
			},
			segmentMinTokens: {
				min: 1e3,
				max: 1e5
			},
			segmentMaxPerTurn: {
				min: 0,
				max: 8
			}
		};
		const APPLY_AT_VALUES = [
			"turn-end",
			"pre-step",
			"off"
		];
		const GATE_VALUES = ["strict", "off"];
		/** Clamp a numeric field into its documented range; `undefined` = out of range. */
		function clampSegmentNumber(field, raw) {
			const bounds = SEGMENT_UI_BOUNDS[field];
			if (!Number.isFinite(raw) || !Number.isInteger(raw)) return void 0;
			if (raw < bounds.min || raw > bounds.max) return void 0;
			return raw;
		}
		function SettingsSegment({ values, disabled, save, settle, t }) {
			const [error, setError] = (0, react.useState)(null);
			const [draft, setDraft] = (0, react.useState)(values);
			(0, react.useEffect)(() => {
				setDraft(values);
			}, [values]);
			const commit = (patch) => {
				setError(null);
				settle(() => save(patch));
			};
			const numberField = (key, labelKey) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				style: {
					display: "flex",
					alignItems: "center",
					gap: 8,
					marginBottom: 4
				},
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					style: { minWidth: 260 },
					children: t(labelKey)
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					type: "number",
					min: SEGMENT_UI_BOUNDS[key].min,
					max: SEGMENT_UI_BOUNDS[key].max,
					step: 1,
					value: draft[key],
					disabled,
					"aria-label": t(labelKey),
					onChange: (event) => {
						setDraft((current) => ({
							...current,
							[key]: Number(event.currentTarget.value)
						}));
					},
					onBlur: () => {
						const next = clampSegmentNumber(key, Number(draft[key]));
						if (next === void 0) {
							setError(`${t(labelKey)}: ${SEGMENT_UI_BOUNDS[key].min}..${SEGMENT_UI_BOUNDS[key].max}`);
							setDraft((current) => ({
								...current,
								[key]: values[key]
							}));
							return;
						}
						if (next !== values[key]) commit({ [key]: next });
					}
				})]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				"aria-labelledby": "context-compression-segment-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-segment-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("segment.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("segment.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.segmentPrecompute,
								disabled,
								"aria-label": t("segment.precomputeLabel"),
								onChange: (event) => {
									commit({ segmentPrecompute: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("segment.precomputeLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("segment.precomputeHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 260 },
							children: t("segment.applyAtLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
							value: draft.segmentApplyAt,
							disabled,
							"aria-label": t("segment.applyAtLabel"),
							onChange: (event) => {
								commit({ segmentApplyAt: event.currentTarget.value });
							},
							children: APPLY_AT_VALUES.map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value,
								children: t(`segment.applyAt.${value}`)
							}, value))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("segment.applyAtHint")
					}),
					numberField("segmentMinTokens", "segment.minTokensLabel"),
					numberField("segmentMaxPerTurn", "segment.maxPerTurnLabel"),
					numberField("segmentTtlMs", "segment.ttlLabel"),
					numberField("segmentCacheMax", "segment.cacheMaxLabel"),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: draft.segmentDiskCache,
								disabled,
								"aria-label": t("segment.diskCacheLabel"),
								onChange: (event) => {
									commit({ segmentDiskCache: event.currentTarget.checked });
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("segment.diskCacheLabel") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("segment.diskCacheHint")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						style: {
							display: "flex",
							alignItems: "center",
							gap: 8,
							marginBottom: 4
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							style: { minWidth: 260 },
							children: t("segment.gateLabel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
							value: draft.segmentCacheGate,
							disabled,
							"aria-label": t("segment.gateLabel"),
							onChange: (event) => {
								commit({ segmentCacheGate: event.currentTarget.value });
							},
							children: GATE_VALUES.map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value,
								children: t(`segment.gate.${value}`)
							}, value))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("segment.gateHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("segment.restartHint")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
						children: t("segment.notSidecar")
					}),
					error === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.error,
						role: "alert",
						children: error
					})
				]
			});
		}
		//#endregion
		//#region src/client/savings-card.tsx
		/**
		* 节省统计卡片(设置分节内,只读):存量(本进程口径) + 累计(按 N 次 call) +
		* 省钱估计三行并存(T26),会话账本服务端分页(T24 数据面),持久化徽标与降级
		* 标注,显示偏好经载荷 displayPrefs 实时拾取(T32,/ccip 的落点)。
		* 数据源 = `/api/.../savings`(存量)与 `/api/.../savings/sessions`(分页面板),
		* 5s 自调度轮询,失败静默——统计卡片永不打扰设置页主功能。
		*
		* @module dsh-context-compression-improved/client/savings-card
		*/
		const SAVINGS_ROUTE = "/api/dsh-context-compression-improved/savings";
		const SESSIONS_ROUTE = "/api/dsh-context-compression-improved/savings/sessions";
		const PAGE_SIZE = 20;
		function fmt(n) {
			return n.toLocaleString("en-US");
		}
		/** 节省统计卡片:存量/累计双口径 + 会话账本分页;口径分列永不混算。 */
		function SavingsCard({ t }) {
			const [snap, setSnap] = (0, react.useState)(null);
			const [panel, setPanel] = (0, react.useState)(null);
			const [offset, setOffset] = (0, react.useState)(0);
			const offsetRef = (0, react.useRef)(0);
			offsetRef.current = offset;
			const stopped = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				stopped.current = false;
				const tick = async () => {
					try {
						const response = await fetch(SAVINGS_ROUTE, { headers: { "cache-control": "no-cache" } });
						if (response.ok) {
							const data = await response.json();
							if (data?.startedAt !== void 0 && !stopped.current) setSnap(data);
						}
					} catch {}
					try {
						const response = await fetch(`${SESSIONS_ROUTE}?offset=${String(offsetRef.current)}&limit=${String(PAGE_SIZE)}`, { headers: { "cache-control": "no-cache" } });
						if (response.ok) {
							const data = await response.json();
							if (data?.ok === true && !stopped.current) setPanel(data);
						}
					} catch {}
					if (!stopped.current) setTimeout(tick, 5e3);
				};
				tick();
				return () => {
					stopped.current = true;
				};
			}, [offset]);
			const prefs = panel?.displayPrefs;
			const stockVisible = prefs?.rows.stock !== false;
			const totalVisible = prefs?.rows.total !== false;
			const moneyVisible = prefs?.rows.money !== false;
			const compact = prefs?.mode === "compact";
			const focus = prefs?.focusSessionId ?? null;
			const persisted = panel?.persisted?.persisted === true;
			const integral = panel?.integralTotal;
			const stockEmpty = snap === null || snap.gross.exact + snap.gross.estimated === 0;
			const integralEmpty = integral === void 0 || integral.calls === 0;
			const panelSessions = panel?.sessions ?? [];
			const panelLiveOnly = panel?.liveOnly ?? [];
			const ledgerReady = panelSessions.length > 0 || panelLiveOnly.length > 1;
			if (stockEmpty && integralEmpty && !ledgerReady) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.pricing,
				children: t("savings.empty")
			});
			const hasExact = snap !== null && (snap.gross.exact > 0 || snap.offsets.exact > 0);
			const hasEstimated = snap !== null && (snap.gross.estimated > 0 || snap.offsets.estimated > 0);
			const netTone = snap !== null && snap.net.exact + snap.net.estimated >= 0 ? _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsNetPositive : _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsNetNegative;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${_dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsCard}`,
				"data-testid": "savings-card",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("savings.title") }), panel === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							"data-testid": "savings-persisted",
							children: persisted ? `✓ ${t("savings.persisted")}` : `⚠ ${t("savings.degraded")}`
						})]
					}),
					stockVisible && snap !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						hasExact ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${_dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow} ${netTone}`,
							"data-testid": "savings-stock-exact",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("savings.netExact") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmt(snap.net.exact) })]
						}) : null,
						hasEstimated ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							"data-testid": "savings-stock-estimated",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("savings.netEstimated") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: fmt(snap.net.estimated) })]
						}) : null,
						!compact ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.gross")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									hasExact ? `✓ ${fmt(snap.gross.exact)}` : "",
									hasExact && hasEstimated ? " · " : "",
									hasEstimated ? `≈ ${fmt(snap.gross.estimated)}` : ""
								]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.offsets")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									hasExact ? `−${fmt(snap.offsets.exact)}` : "",
									hasExact && hasEstimated ? " · " : "",
									hasEstimated ? `−${fmt(snap.offsets.estimated)}` : ""
								]
							})]
						})] }) : null
					] }) : null,
					totalVisible && integral !== void 0 && integral.calls > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
						"data-testid": "savings-cumulative",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("savings.cumulative").replace("N", fmt(integral.calls)) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
							integral.netExact !== 0 ? fmt(integral.netExact) : "",
							integral.netExact !== 0 && integral.netEstimated !== 0 ? " · " : "",
							integral.netEstimated !== 0 ? `≈ ${fmt(integral.netEstimated)}` : ""
						] })]
					}) : null,
					moneyVisible && panel?.integralMoney !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
						"data-testid": "savings-money",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: t("savings.money")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
							children: [
								panel.integralMoney.currency,
								" ",
								panel.integralMoney.decimal
							]
						})]
					}) : null,
					stockVisible && snap !== null && !compact && snap.usage !== void 0 && snap.usage.requests > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.requests")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: fmt(snap.usage.requests)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.cacheHit")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: snap.usage.cacheHitRate === null ? "–" : `${Math.round(snap.usage.cacheHitRate * 100)}%`
							})]
						}),
						snap.pricing?.actualCost !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.actualCost")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									snap.pricing.currency,
									" ",
									snap.pricing.actualCost
								]
							})]
						}) : null,
						snap.pricing?.estimatedSavedCost !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: t("savings.savedMoney")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									snap.pricing.currency,
									" ",
									snap.pricing.estimatedSavedCost
								]
							})]
						}) : null
					] }) : null,
					ledgerReady ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsBreakdown,
						"data-testid": "savings-session-list",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: [t("savings.sessions"), panel !== null && panel.total > 0 ? ` (${fmt(panel.total)})` : ""]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: [panel !== null && (panel.total > panelSessions.length || panel.offset > 0) ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
										href: "#",
										"data-testid": "savings-page-prev",
										onClick: (event) => {
											event.preventDefault();
											setOffset((value) => Math.max(0, value - PAGE_SIZE));
										},
										children: t("savings.pagePrev")
									}), " · "] }) : null, panel !== null && panel.offset + panelSessions.length < panel.total ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
										href: "#",
										"data-testid": "savings-page-next",
										onClick: (event) => {
											event.preventDefault();
											setOffset((value) => value + PAGE_SIZE);
										},
										children: t("savings.pageNext")
									}) : null]
								})]
							}),
							panelSessions.slice(0, 8).map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: [
										row.sessionId === focus ? `◎ ${t("savings.focus")} · ` : "",
										row.sessionId.slice(0, 8),
										"… · ",
										fmt(row.integral.calls),
										" calls"
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: [fmt(row.net.exact), row.money !== void 0 ? ` · ${row.money.currency} ${row.money.decimal}` : ""]
								})]
							}, row.sessionId)),
							panelLiveOnly.slice(0, 3).map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: [
										row.sessionId.slice(0, 8),
										"… · ",
										t("savings.netEstimated")
									]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
									children: fmt(row.net.exact + row.net.estimated)
								})]
							}, row.sessionId))
						]
					}) : null,
					stockVisible && snap !== null && !compact && snap.perComponent.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsBreakdown,
						children: snap.perComponent.slice(0, 6).map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsRow,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: [
									row.kind === "offset" ? "−" : "+",
									" ",
									row.component,
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", { children: [
										" (",
										row.basis === "exact-tokenizer" ? t("savings.basisExact") : t("savings.basisEstimated"),
										")"
									] })
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsMuted,
								children: fmt(row.tokens)
							})]
						}, `${row.kind}:${row.component}:${row.basis}`))
					}) : null,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.savingsNote,
						children: t("savings.basisNote")
					})
				]
			});
		}
		//#endregion
		//#region src/client/guide.tsx
		/**
		* ⚠️ 生成副本 —— 请勿手改。真源：mine-dsh-plugins/_tools/guide-kit/guide.tsx
		* 重新同步：node _tools/guide-kit/sync.mjs
		*/
		/**
		* guide-kit —— 九插件共用的「首次使用引导」件（**生成副本，勿手改**）。
		*
		* 唯一真源：`mine-dsh-plugins/_tools/guide-kit/guide.tsx`
		* 同步命令：`node _tools/guide-kit/sync.mjs`（会覆盖本文件；改这里等于白改）
		*
		* 六条契约（见 .agents/plans/unified-i18n-onboarding/spec.md §2）：
		* 1. Skip 恒定可见，任何步骤都能退；
		* 2. 永远有字：引导外壳（标题/按钮/步进）自带 10 语词表，按 <html lang> 取词，
		*    认不出的一律落 en；步骤正文按「本语 → en → zh → 任意可用」逐级回退，绝不留空白；
		* 3. 重启入口：`GuideRestartButton`（或自己调 `resetGuide(ns)` + setOpen(true)）就地重开；
		* 4. 零依赖：只 react + localStorage，不 import 平台包，不抢宿主设置表单；
		* 5. 引导自己绝不能成为卡面渲染的失败点：样式注入与存储访问全部 try/catch + 能力探测；
		* 6. 外壳词表与步骤正文分离：外壳跨插件统一（本文件），正文每插件一份 `guide-steps.ts`。
		*/
		/** 生态通用的十个语言码（与各插件 `locale/*.json`、README 的十语镜像同口径）。 */
		const GUIDE_LOCALES = [
			"zh",
			"en",
			"ja",
			"ko",
			"fr",
			"de",
			"it",
			"ru",
			"es",
			"pt"
		];
		/**
		* 引导外壳词表（10 语）。
		*
		* 为什么不塞进各插件 locales：这七个词是**跨插件同一套**，塞进九个字典要重复翻译
		* 9×10 次，且一旦措辞调整就得动九个仓。外壳留在本文件，正文留各插件。
		*/
		const GUIDE_COPY = {
			zh: {
				title: "快速上手",
				skip: "跳过引导",
				next: "下一步",
				prev: "上一步",
				done: "开始使用",
				restart: "重新查看引导",
				stepOf: (current, total) => `第 ${current} / ${total} 步`
			},
			en: {
				title: "Quick start",
				skip: "Skip guide",
				next: "Next",
				prev: "Back",
				done: "Get started",
				restart: "Show guide again",
				stepOf: (current, total) => `Step ${current} of ${total}`
			},
			ja: {
				title: "クイックスタート",
				skip: "ガイドをスキップ",
				next: "次へ",
				prev: "戻る",
				done: "はじめる",
				restart: "ガイドをもう一度表示",
				stepOf: (current, total) => `ステップ ${current} / ${total}`
			},
			ko: {
				title: "빠른 시작",
				skip: "가이드 건너뛰기",
				next: "다음",
				prev: "이전",
				done: "시작하기",
				restart: "가이드 다시 보기",
				stepOf: (current, total) => `${current} / ${total} 단계`
			},
			fr: {
				title: "Démarrage rapide",
				skip: "Ignorer le guide",
				next: "Suivant",
				prev: "Retour",
				done: "Commencer",
				restart: "Revoir le guide",
				stepOf: (current, total) => `Étape ${current} sur ${total}`
			},
			de: {
				title: "Schnellstart",
				skip: "Anleitung überspringen",
				next: "Weiter",
				prev: "Zurück",
				done: "Loslegen",
				restart: "Anleitung erneut anzeigen",
				stepOf: (current, total) => `Schritt ${current} von ${total}`
			},
			it: {
				title: "Avvio rapido",
				skip: "Salta la guida",
				next: "Avanti",
				prev: "Indietro",
				done: "Inizia",
				restart: "Rivedi la guida",
				stepOf: (current, total) => `Passo ${current} di ${total}`
			},
			ru: {
				title: "Быстрый старт",
				skip: "Пропустить руководство",
				next: "Далее",
				prev: "Назад",
				done: "Начать",
				restart: "Показать руководство снова",
				stepOf: (current, total) => `Шаг ${current} из ${total}`
			},
			es: {
				title: "Inicio rápido",
				skip: "Omitir la guía",
				next: "Siguiente",
				prev: "Atrás",
				done: "Empezar",
				restart: "Ver la guía de nuevo",
				stepOf: (current, total) => `Paso ${current} de ${total}`
			},
			pt: {
				title: "Início rápido",
				skip: "Ignorar o guia",
				next: "Próximo",
				prev: "Voltar",
				done: "Começar",
				restart: "Ver o guia novamente",
				stepOf: (current, total) => `Passo ${current} de ${total}`
			}
		};
		/** 语言标签 → 语言码：只认主标签，认不出的落 null（由调用方回退 en）。 */
		function normalizeGuideLocale(tag) {
			const primary = tag.toLowerCase().trim().split(/[-_]/)[0] ?? "";
			return GUIDE_LOCALES.includes(primary) ? primary : null;
		}
		function htmlLang() {
			try {
				return typeof document === "undefined" ? "" : document.documentElement?.lang ?? "";
			} catch {
				return "";
			}
		}
		/**
		* 当前引导语言：以宿主 `<html lang>` 为准（语言切换会改写这个属性）。
		*
		* 认不出 → en：引导是「帮助」面，宁可给英文也不能给空白或中文硬串。
		*/
		function currentGuideLocale() {
			return normalizeGuideLocale(htmlLang()) ?? "en";
		}
		/** 引导外壳取词。 */
		function guideLabels(locale = currentGuideLocale()) {
			return GUIDE_COPY[locale] ?? GUIDE_COPY.en;
		}
		/**
		* 步骤正文取词：本语 → en → zh → 表里第一个可用。
		*
		* 为什么需要回退链：九插件分批补语种，某个插件可能只有 zh/en 而宿主是 ru；
		* 这时给英文是可用的，给空白等于「引导坏了」。`undefined` 步骤表按空表处理。
		*/
		function guideSteps(map) {
			if (map === void 0) return [];
			const order = [
				currentGuideLocale(),
				"en",
				"zh"
			];
			for (const key of order) {
				const hit = key === void 0 ? void 0 : map[key];
				if (hit !== void 0 && hit.length > 0) return hit;
			}
			for (const key of GUIDE_LOCALES) {
				const hit = map[key];
				if (hit !== void 0 && hit.length > 0) return hit;
			}
			return [];
		}
		function guideStorageKey(ns) {
			return `dsh.guide.${ns}.skipped`;
		}
		/** 是否已跳过（存储不可用时按「未跳过」处理：宁可多教一次，不要静默不教）。 */
		function isGuideSkipped(ns) {
			try {
				return typeof localStorage !== "undefined" && localStorage.getItem(guideStorageKey(ns)) === "1";
			} catch {
				return false;
			}
		}
		/** 记下跳过；写失败不抛（隐私模式 / 存储禁用）。 */
		function skipGuide(ns) {
			try {
				localStorage?.setItem(guideStorageKey(ns), "1");
			} catch {}
		}
		/** 清标记 = 允许重新教学。 */
		function resetGuide(ns) {
			try {
				localStorage?.removeItem(guideStorageKey(ns));
			} catch {}
		}
		const GUIDE_CSS = `
.sgGuide{border:1px solid var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-layer-2));border-radius:12px;padding:14px 16px;margin:0 0 12px}
.sgGuideHead{display:flex;align-items:center;gap:8px;margin:0 0 10px}
.sgGuideTitle{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sgGuideStep{font-size:12px;color:var(--dsw-alias-label-tertiary));margin-left:auto}
.sgGuideBody{font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary);min-height:52px}
.sgGuideBody b{color:var(--dsw-alias-label-primary);font-weight:600}
.sgGuideDots{display:flex;gap:6px;margin:10px 0 0}
.sgGuideDot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-border-l2))}
.sgGuideDot-on{background:var(--dsw-alias-button-primary-fill)}
.sgGuideFoot{display:flex;align-items:center;gap:8px;margin:12px 0 0}
.sgGuideBtn{appearance:none;font:inherit;font-size:12px;padding:5px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2));background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.sgGuideBtn-primary{background:var(--dsw-alias-button-primary-fill);border-color:transparent;color:var(--dsw-alias-label-on-color)}
.sgGuideBtn-skip{margin-right:auto;color:var(--dsw-alias-label-tertiary));border-color:transparent;text-decoration:underline}
.sgGuideRestart{appearance:none;font:inherit;font-size:12px;line-height:1.4;padding:4px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);cursor:pointer;text-decoration:none}
.sgGuideRestart:hover{border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-button-primary-fill)}
`;
		function injectGuideCss() {
			try {
				if (typeof document === "undefined") return;
				if (typeof document.querySelector !== "function") return;
				if (typeof document.createElement !== "function") return;
				if (!document.head) return;
				if (document.querySelector("style[data-plugin-css=\"guide-kit\"]") !== null) return;
				const tag = document.createElement("style");
				tag.dataset.pluginCss = "guide-kit";
				tag.textContent = GUIDE_CSS;
				document.head.appendChild(tag);
			} catch {}
		}
		/** 语言变更订阅：语言切换后重渲染词表（引导是短生命周期，直接跟随 <html lang>）。 */
		function useLangTick() {
			const [, setTick] = (0, react.useState)(0);
			(0, react.useEffect)(() => {
				try {
					if (typeof MutationObserver === "undefined" || typeof document === "undefined") return;
					if (!document.documentElement) return;
					const observer = new MutationObserver(() => setTick((n) => n + 1));
					observer.observe(document.documentElement, {
						attributes: true,
						attributeFilter: ["lang"]
					});
					return () => observer.disconnect();
				} catch {
					return;
				}
			}, []);
		}
		/**
		* 引导主体：≤10 步的小教学（惯例：末条讲「用量端点」贴士）+ 恒定可见的 Skip。
		*
		* `onClose` 由宿主卡面传：Skip/Done 都会调用它（Skip 同时写标记）。
		*/
		function GuidePanel(props) {
			const { ns, steps, onClose } = props;
			const [index, setIndex] = (0, react.useState)(0);
			useLangTick();
			const labels = guideLabels();
			(0, react.useEffect)(() => {
				injectGuideCss();
			}, []);
			if (steps.length === 0) return null;
			const current = steps[Math.min(index, steps.length - 1)];
			const last = index >= steps.length - 1;
			const finish = () => {
				skipGuide(ns);
				onClose();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "sgGuide",
				"aria-label": labels.title,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: "sgGuideHead",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "sgGuideTitle",
							children: labels.title
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "sgGuideStep",
							children: labels.stepOf(index + 1, steps.length)
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "sgGuideBody",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: current.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: current.body })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "sgGuideDots",
						"aria-hidden": "true",
						children: steps.map((step, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "sgGuideDot" + (i === index ? " sgGuideDot-on" : "") }, step.title))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("footer", {
						className: "sgGuideFoot",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "sgGuideBtn sgGuideBtn-skip",
								onClick: () => finish(),
								children: labels.skip
							}),
							index > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "sgGuideBtn",
								onClick: () => setIndex(index - 1),
								children: labels.prev
							}),
							last ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "sgGuideBtn sgGuideBtn-primary",
								onClick: () => finish(),
								children: labels.done
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "sgGuideBtn sgGuideBtn-primary",
								onClick: () => setIndex(index + 1),
								children: labels.next
							})
						]
					})
				]
			});
		}
		/**
		* 重启入口：清标记 + 就地重开引导。
		*
		* 统一件，避免九插件各写一份（措辞/样式/清标记时机容易走样）。跳过之后
		* 用户想再看一次，不需要去清浏览器存储。
		*/
		function GuideRestartButton(props) {
			const { ns, onOpen, style } = props;
			useLangTick();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: "sgGuideRestart",
				style,
				onClick: () => {
					resetGuide(ns);
					onOpen();
				},
				children: guideLabels().restart
			});
		}
		//#endregion
		//#region src/client/guide-steps.ts
		const CCI_GUIDE_STEPS = {
			zh: [
				{
					title: "压缩与折叠走本地直连端点",
					body: "压缩/折叠/估计器都是按需调用：未启用或未配置时完全不走 LLM（零费用）；配置直连端点后不会跟随宿主。建议显式指定本地或局域网自建 OpenAI 兼容端点（Ollama、LM Studio、自建 llama.cpp、vLLM、SGLang、Strata、Ninfer 等）：估计器填 /v1 地址与小模型；轮尾折叠两层端点（≤2K 输入档、2~8K 输入档）在配置写 sediment.foldMode: direct + foldBaseUrl / foldStrata* / foldLocal35*。停在「宿主模型」时会与对话共用 provider/model，高价 API 下每轮裁剪都会增加费用，不推荐作为默认。"
				},
				{
					title: "先选 Profile，再看正交开关",
					body: "设置 → 上下文压缩选择器，上方卡片就是压缩档位（平衡模式／节省模式／PTC 模式（绝对水位）等），点一下即改即存。下面的代码骨架压缩、轮尾沉降、回合末意图摘要属于档位之外的正交开关（默认关），Auto Compact 触发水位才是随档位联动的参数。"
				},
				{
					title: "只对新会话生效，沉降还会撤下原消息",
					body: "运行时首次观察某个会话时就冻结策略，改完当前会话没反应不是保存失败——开新会话才用新档位；只有出现「保存失败，请重试」才是真失败。开启轮尾沉降后，该轮工具调用区间被一张沉降卡替换，原消息会从对话视图撤出（原文仍在会话日志，可用卡里的序号回捞）。"
				},
				{
					title: "看节省去悬浮面板，先分清口径",
					body: "在设置里打开「悬浮面板」，输入区旁出现可拖拽的悬浮球，点开是压缩监控：净节省、毛节省、负节省（压缩后再读全文的抵消）、缓存命中率与成本估算。设置页底部的「节省统计(本进程)」在首次裁剪前是空的；标注「持久化降级」说明统计只留在内存。"
				}
			],
			en: [
				{
					title: "Route compression and folding to local direct endpoints",
					body: "Compression/folding/estimator are on-demand calls: nothing runs an LLM while they are off or unconfigured (zero cost), and an explicit direct endpoint never follows the host. Prefer a local/LAN self-hosted OpenAI-compatible endpoint (Ollama, LM Studio, self-hosted llama.cpp, vLLM, SGLang, Strata, Ninfer, …): point the estimator at a /v1 URL with a small model; configure the two turn-tail fold tiers (≤2K input, 2–8K input) as sediment.foldMode: direct with foldBaseUrl / foldStrata* / foldLocal35*. Left on the host model, every trim shares provider/model with the conversation and adds cost on a premium API — not recommended as a default."
				},
				{
					title: "Pick a profile first, then the orthogonal switches",
					body: "Settings → Context compression selector: the cards at the top are the profiles (Balanced, Savings, PTC / Code-mode (absolute), …); a click applies and saves. Code skeleton compression, turn-tail sedimentation, and turn-tail intent summary below are orthogonal switches outside the profile (off by default), while the Auto Compact trigger level is the one parameter that follows the profile."
				},
				{
					title: "New sessions only — and sedimentation pulls originals out of view",
					body: "A session freezes its policy the first time the runtime observes it, so no visible change in the current session is not a failed save — open a new session; only “Save failed” means the save really failed. With turn-tail sedimentation on, each turn’s tool-call span becomes one sediment card and the replaced messages leave the transcript view (originals stay in the session log and can be retrieved by the card’s sequence numbers)."
				},
				{
					title: "Read savings in the monitor, mind the basis",
					body: "Turn on “Floating panel” in settings and a draggable ball appears next to the composer; it opens the compression monitor with net Δ, gross Δ, offsets (full reads after compression), cache hit rate, and cost estimates. The “Savings (this process)” card at the bottom of Settings stays empty until the first trim; a “persistence degraded” note means the numbers live in memory only."
				}
			]
		};
		//#endregion
		//#region src/client/CustomPolicyEditor.tsx
		function CustomPolicyEditor({ value, disabled, setValue, save, reset, settle, t }) {
			const valid = isCustomCompressionPolicy(value);
			const unitStep = value.unit === "tokens" ? 1 : .01;
			const unitMax = value.unit === "tokens" ? void 0 : 100;
			const unitBounds = unitMax === void 0 ? {} : { max: unitMax };
			const setBudget = (stage, patch) => {
				setValue({
					...value,
					[stage]: {
						...value[stage],
						...patch
					}
				});
			};
			const setHistory = (patch) => {
				setValue({
					...value,
					history: {
						...value.history,
						...patch
					}
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.custom,
				"aria-labelledby": "context-compression-custom-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-custom-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customTitle,
						children: t("custom.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("custom.sessionScope")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("custom.measurement")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("custom.unit") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							value: value.unit,
							disabled,
							onChange: (event) => {
								setValue({
									...value,
									unit: event.currentTarget.value
								});
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "tokens",
								children: t("custom.unit.tokens")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "context-percent",
								children: t("custom.unit.contextPercent")
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StageFields, {
						t,
						title: t("custom.fresh.enabled"),
						enabled: value.fresh.enabled,
						disabled,
						onEnabled: (enabled) => {
							setBudget("fresh", { enabled });
						},
						fields: [{
							label: t("custom.fresh.trigger"),
							value: value.fresh.trigger,
							set: (trigger) => {
								setBudget("fresh", { trigger });
							},
							...unitBounds
						}, {
							label: t("custom.fresh.target"),
							value: value.fresh.target,
							set: (target) => {
								setBudget("fresh", { target });
							},
							...unitBounds
						}],
						step: unitStep
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StageFields, {
						t,
						title: t("custom.aggregate.enabled"),
						enabled: value.aggregate.enabled,
						disabled,
						onEnabled: (enabled) => {
							setBudget("aggregate", { enabled });
						},
						fields: [{
							label: t("custom.aggregate.trigger"),
							value: value.aggregate.trigger,
							set: (trigger) => {
								setBudget("aggregate", { trigger });
							},
							...unitBounds
						}, {
							label: t("custom.aggregate.target"),
							value: value.aggregate.target,
							set: (target) => {
								setBudget("aggregate", { target });
							},
							...unitBounds
						}],
						step: unitStep
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StageFields, {
						t,
						title: t("custom.history.enabled"),
						enabled: value.history.enabled,
						disabled,
						onEnabled: (enabled) => {
							setHistory({ enabled });
						},
						fields: [
							{
								label: t("custom.history.trigger"),
								value: value.history.trigger,
								set: (trigger) => {
									setHistory({ trigger });
								},
								...unitBounds
							},
							{
								label: t("custom.history.keepRecentToolCalls"),
								value: value.history.keepRecentToolCalls,
								set: (keepRecentToolCalls) => {
									setHistory({ keepRecentToolCalls });
								},
								integer: true,
								allowZero: true
							},
							{
								label: t("custom.history.keepRecentTokens"),
								value: value.history.keepRecentTokens,
								set: (keepRecentTokens) => {
									setHistory({ keepRecentTokens });
								},
								allowZero: true,
								...unitBounds
							},
							{
								label: t("custom.history.minReclaim"),
								value: value.history.minReclaim,
								set: (minReclaim) => {
									setHistory({ minReclaim });
								},
								...unitBounds
							}
						],
						step: unitStep,
						fieldsEnabled: value.history.enabled || value.tailTrim.enabled
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("custom.prefixPolicy") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							value: value.prefixPolicy,
							disabled: disabled || !value.history.enabled,
							onChange: (event) => {
								setValue({
									...value,
									prefixPolicy: event.currentTarget.value
								});
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "preserve",
								children: t("custom.prefixPolicy.preserve")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "pressure-break",
								children: t("custom.prefixPolicy.pressureBreak")
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("custom.experimental")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StageFields, {
						t,
						title: t("custom.tailTrim.enabled"),
						enabled: value.tailTrim.enabled,
						disabled,
						onEnabled: (enabled) => {
							setValue({
								...value,
								tailTrim: {
									...value.tailTrim,
									enabled
								}
							});
						},
						fields: [{
							label: t("custom.tailTrim.trigger"),
							value: value.tailTrim.trigger,
							set: (trigger) => {
								setValue({
									...value,
									tailTrim: {
										...value.tailTrim,
										trigger
									}
								});
							},
							...unitBounds
						}],
						step: unitStep
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("custom.tailTrim.warning")
					}),
					valid ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.error,
						role: "alert",
						children: t("custom.invalid")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.actions,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							disabled: disabled || !valid,
							onClick: () => {
								settle(save);
							},
							children: t("custom.save")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							disabled,
							onClick: () => {
								settle(reset);
							},
							children: t("custom.reset")
						})]
					})
				]
			});
		}
		function StageFields({ title, enabled, disabled, onEnabled, fields, step, fieldsEnabled = enabled, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("fieldset", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.stage,
				disabled,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("legend", { children: title }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("custom.enabled") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							"aria-label": title,
							value: enabled ? "on" : "off",
							onChange: (event) => {
								onEnabled(event.currentTarget.value === "on");
							},
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "on",
								children: t("custom.enabled.on")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "off",
								children: t("custom.enabled.off")
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.fieldGrid,
						children: fields.map((field) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: field.label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "number",
								value: field.value,
								min: field.allowZero === true ? 0 : field.integer === true ? 1 : step,
								max: field.max,
								step: field.integer === true ? 1 : step,
								disabled: !fieldsEnabled || disabled,
								onChange: (event) => {
									field.set(Number(event.currentTarget.value));
								}
							})]
						}, field.label))
					})
				]
			});
		}
		/** Convert a legacy custom policy to V3 format. */
		function editableCustom(value) {
			if (value.version === 3) return structuredClone(value);
			return {
				version: 3,
				unit: value.unit,
				fresh: structuredClone(value.fresh),
				aggregate: structuredClone(value.aggregate),
				history: {
					enabled: value.history.enabled,
					trigger: value.history.trigger,
					keepRecentToolCalls: 10,
					keepRecentTokens: value.history.keepRecent,
					minReclaim: value.history.minReclaim
				},
				prefixPolicy: value.prefixPolicy,
				tailTrim: value.version === 1 ? {
					enabled: false,
					trigger: 7e5
				} : structuredClone(value.tailTrim)
			};
		}
		//#endregion
		//#region src/client/star-row-copy.ts
		/**
		* star-row 真源（面板 star 快车道行，v1）——纯 DOM 实现，零依赖。
		*
		* 副本约束：生成文件名 star-row-copy.ts，头部须保留 /** 块注释，单行 ≤140
		* 字宽（sidebar-fold 仓 lint 门禁：max-line + file-header）。
		*
		* 契约（对齐 panel-star-row spec）：
		*  - 渲染一行 <a>：GitHub 单色 SVG + `owner/name`；variant A 追加一句工程话术；
		*  - 整行即链接（A/L 档），新标签页打开；不做弹窗、不做按钮交互；
		*  - 文案内嵌 10 语，按 `document.documentElement.lang` 前缀自选
		*    （同 sidebar-fold `pickDictionary` 口径），不依赖宿主 locale 服务，
		*    避免逐仓动字典文件；
		*  - 样式一次性注入 <style data-dsh-star-row>，色随 currentColor，深浅主题自适应；
		*  - 副本由 _tools/star-row/sync.mjs 生成到各仓 `src/client/star-row-copy.ts`
		*    （文件名含 copy，locale 守卫豁免规则命中），改副本无效，改真源后重跑 sync。
		*
		* 每仓生成时在文件头部烘焙 REPO_URL / STAR_NS / STAR_VARIANT 三个常量。
		*/
		/** 生成段：REPO_URL / STAR_NS / STAR_VARIANT 由 sync 注入。 */
		const REPO_URL = "https://github.com/drscrewdriver/dsh-context-compression-improved";
		const STAR_NS = "context-compression";
		const STAR_LANGS = [
			"zh",
			"en",
			"ja",
			"ko",
			"fr",
			"de",
			"it",
			"ru",
			"es",
			"pt"
		];
		/** GitHub mark（Simple Icons / octicon 轮廓，24 视口），fill 随 currentColor。 */
		const GITHUB_MARK_PATH = "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332 -5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12";
		const STYLE_ID$1 = "dsh-star-row-style";
		const STYLE_CSS = [
			".dsh-star-row{display:flex;align-items:center;gap:7px;font-size:12px;",
			"line-height:1.5;color:inherit;text-decoration:none;opacity:.72;padding:3px 0;",
			"margin-top:6px;min-width:0;flex-wrap:wrap}",
			".dsh-star-row:hover{opacity:1;text-decoration:underline}",
			".dsh-star-row svg{width:14px;height:14px;flex:none;display:block}",
			".dsh-star-row .dsh-star-ask{opacity:.85;font-weight:400}"
		].join("");
		const STAR_FOOT_COPY = {
			zh: {
				ask: "觉得好用？",
				star: "去 GitHub 点个 Star",
				issue: "反馈建议 / 提 issue",
				support: "我已支持"
			},
			en: {
				ask: "Finding it useful?",
				star: "Star on GitHub",
				issue: "Feedback / open an issue",
				support: "Supported, thanks"
			},
			ja: {
				ask: "お役に立っていますか？",
				star: "GitHub でスター",
				issue: "ご意見・不具合報告",
				support: "サポートしました"
			},
			ko: {
				ask: "유용한가요?",
				star: "GitHub 에서 스타",
				issue: "피드백 / 이슈 열기",
				support: "지원했습니다"
			},
			fr: {
				ask: "Utile ?",
				star: "Une étoile sur GitHub",
				issue: "Retour / ouvrir un ticket",
				support: "Déjà soutenu"
			},
			de: {
				ask: "Hilfreich?",
				star: "Stern auf GitHub",
				issue: "Feedback / Issue öffnen",
				support: "Unterstützt, danke"
			},
			it: {
				ask: "Ti è utile?",
				star: "Stella su GitHub",
				issue: "Feedback / apri una issue",
				support: "Ho già supportato"
			},
			ru: {
				ask: "Полезно?",
				star: "Звезда на GitHub",
				issue: "Отзыв / открыть issue",
				support: "Уже поддержал"
			},
			es: {
				ask: "¿Te resulta útil?",
				star: "Danos una estrella",
				issue: "Sugerencias / abrir issue",
				support: "Ya lo apoyé"
			},
			pt: {
				ask: "Achou útil?",
				star: "Dê uma estrela no GitHub",
				issue: "Feedback / abrir uma issue",
				support: "Já apoiei"
			}
		};
		const STAR_FOOT_STYLE_ID = "dsh-star-foot-style";
		const STAR_FOOT_STYLE = [
			".dsh-star-foot{display:flex;flex-direction:column;align-items:flex-start;gap:6px;",
			"font-size:12px;line-height:1.6;color:inherit;opacity:.85;margin-top:10px}",
			".dsh-star-foot:hover{opacity:1}",
			".dsh-star-foot-line{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}",
			".dsh-star-foot .dsh-star-ver{opacity:.6;font-variant-numeric:tabular-nums}",
			".dsh-star-foot .dsh-star-dot{opacity:.4}",
			".dsh-star-foot .dsh-star-ask{opacity:.8;font-weight:400}",
			".dsh-star-btn{display:inline-flex;align-items:center;gap:4px;flex:none;appearance:none;",
			"font:inherit;font-size:11px;line-height:1.5;padding:2px 10px;border-radius:999px;",
			"border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;",
			"text-decoration:none;opacity:.75}",
			".dsh-star-btn:hover{opacity:1;text-decoration:none}",
			".dsh-star-foot-collapsed{display:flex;align-items:center;gap:8px;flex-wrap:wrap;",
			"font-size:12px;line-height:1.6;color:inherit;opacity:.72;margin-top:10px}",
			".dsh-star-foot-collapsed .dsh-star-row{display:inline-flex;align-items:center;gap:7px;",
			"color:inherit;text-decoration:none}",
			".dsh-star-foot-collapsed a{color:inherit;text-decoration:none}"
		].join("");
		/** 宿主语言标签归一：取 `documentElement.lang` 的前缀，命中 STAR_LANGS 即用。 */
		function starLang() {
			const low = (typeof document !== "undefined" && document.documentElement.lang || "").toLowerCase();
			for (const cand of STAR_LANGS) if (low.startsWith(cand)) return cand;
			return "en";
		}
		/** v4 确认键：只有按「我已支持」才写（v3 的 `v3.supported` 已作废，加载即清）。 */
		const STAR_SUPPORT_KEY = "dsh.star." + STAR_NS + ".v4.supported";
		/** 三个作废旧键：读到即清、不迁值。 */
		const STAR_SUPPORTED_KEY_V3 = "dsh.star." + STAR_NS + ".v3.supported";
		const STAR_DISMISS_KEY_V2 = "dsh.star." + STAR_NS + ".v2.dismissed";
		const STAR_DISMISS_KEY_V1 = "dsh.star." + STAR_NS + ".dismissed";
		/** 是否已确认支持过。隐私模式读失败按未确认处理（只影响本次会话）。 */
		function starSupported() {
			try {
				return localStorage.getItem(STAR_SUPPORT_KEY) === "1";
			} catch {
				return false;
			}
		}
		/** 加载即清三个旧键（v3.supported + v2 误点自动收敛的脏数据），不迁值。 */
		function cleanLegacyStarKeys() {
			try {
				if (localStorage.getItem(STAR_SUPPORTED_KEY_V3) !== null) localStorage.removeItem(STAR_SUPPORTED_KEY_V3);
				if (localStorage.getItem(STAR_DISMISS_KEY_V2) !== null) localStorage.removeItem(STAR_DISMISS_KEY_V2);
				if (localStorage.getItem(STAR_DISMISS_KEY_V1) !== null) localStorage.removeItem(STAR_DISMISS_KEY_V1);
			} catch {}
		}
		/** 记住「我已支持」。隐私模式写失败不报错：本次收敛、刷新复活。 */
		function starSupport() {
			try {
				localStorage.setItem(STAR_SUPPORT_KEY, "1");
			} catch {}
		}
		/** 一次性注入页脚样式。 */
		function injectFootStyle(d) {
			if (d.getElementById(STAR_FOOT_STYLE_ID)) return;
			const style = d.createElement("style");
			style.id = STAR_FOOT_STYLE_ID;
			style.textContent = STAR_FOOT_STYLE;
			d.head.appendChild(style);
		}
		/** 页脚里的一段：可点即 <a>，纯文字即 <span>。 */
		function footItem(d, tag, text, href) {
			const el = d.createElement(tag);
			el.className = "dsh-star-ask";
			if (tag === "a" && href) {
				const a = el;
				a.href = href;
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			}
			el.textContent = text;
			return el;
		}
		/** 描边胶囊动作：链接与按钮共用一套外观（issue 也不再是裸链接）。 */
		function footBtn(d, tag, text, href) {
			const el = d.createElement(tag);
			el.className = "dsh-star-btn";
			if (tag === "a" && href) {
				const a = el;
				a.href = href;
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			}
			if (tag === "button") el.type = "button";
			el.textContent = text;
			return el;
		}
		/** 分隔点。 */
		function footDot(d) {
			const dot = d.createElement("span");
			dot.className = "dsh-star-dot";
			dot.textContent = "·";
			return dot;
		}
		/** 收敛态：仓库地址（中性链接）+ 独立 💬 issue；星号话术与按钮都不再出现。 */
		function collapsedFoot(neutral, d, issuesUrl) {
			const box = d.createElement("div");
			box.className = "dsh-star-foot-collapsed";
			neutral.className = "dsh-star-row";
			box.appendChild(neutral);
			box.appendChild(footBtn(d, "a", "💬 " + (STAR_FOOT_COPY[starLang()] ?? STAR_FOOT_COPY.en).issue, issuesUrl));
			return box;
		}
		/**
		* S 档：两行页脚；非 S 档返回 null（走裸链接原路径）。
		* 已确认支持 → 收敛态；⭐ / 💬 仅跳转不收敛；只有「我已支持」按钮写 v4 新键并收敛。
		*/
		function extendedStarRow(neutral, d) {
			cleanLegacyStarKeys();
			const copy = STAR_FOOT_COPY[starLang()] ?? STAR_FOOT_COPY.en;
			const issuesUrl = REPO_URL.replace(/\/+$/, "") + "/issues/new";
			if (starSupported()) return collapsedFoot(neutral, d, issuesUrl);
			injectFootStyle(d);
			const row = d.createElement("div");
			row.className = "dsh-star-foot";
			const line1 = d.createElement("div");
			line1.className = "dsh-star-foot-line";
			const ver = d.createElement("span");
			ver.className = "dsh-star-ver";
			ver.textContent = "v0.27.5";
			line1.appendChild(ver);
			line1.appendChild(footDot(d));
			line1.appendChild(footItem(d, "span", copy.ask));
			line1.appendChild(footBtn(d, "a", "⭐ " + copy.star, REPO_URL));
			line1.appendChild(footDot(d));
			const support = d.createElement("button");
			support.type = "button";
			support.className = "dsh-star-btn dsh-star-support";
			support.textContent = copy.support;
			support.addEventListener("click", function() {
				starSupport();
				if (row.parentNode) row.parentNode.replaceChild(collapsedFoot(neutral, d, issuesUrl), row);
			});
			line1.appendChild(support);
			const line2 = d.createElement("div");
			line2.className = "dsh-star-foot-line";
			line2.appendChild(footBtn(d, "a", "💬 " + copy.issue, issuesUrl));
			row.appendChild(line1);
			row.appendChild(line2);
			return row;
		}
		/** 在目标文档上建出快车道行（一次性注入样式）。纯 DOM，React 仓经 ref 回调挂载。 */
		function mountStarRow(doc) {
			const d = doc ?? document;
			if (!d.getElementById(STYLE_ID$1)) {
				const tag = d.createElement("style");
				tag.id = STYLE_ID$1;
				tag.textContent = STYLE_CSS;
				d.head.appendChild(tag);
			}
			const match = REPO_URL.match(/github\.com\/([^/]+\/[^/#?]+)/);
			const repo = match ? match[1] : "drscrewdriver";
			const a = d.createElement("a");
			a.className = "dsh-star-row";
			a.href = REPO_URL;
			a.target = "_blank";
			a.rel = "noreferrer";
			a.dataset.starNs = STAR_NS;
			const svg = d.createElementNS("http://www.w3.org/2000/svg", "svg");
			svg.setAttribute("viewBox", "0 0 24 24");
			svg.setAttribute("aria-hidden", "true");
			const path = d.createElementNS("http://www.w3.org/2000/svg", "path");
			path.setAttribute("fill", "currentColor");
			path.setAttribute("d", GITHUB_MARK_PATH);
			svg.appendChild(path);
			a.appendChild(svg);
			const label = d.createElement("span");
			label.textContent = repo;
			a.appendChild(label);
			const row = extendedStarRow(a, d);
			if (row) return row;
			return a;
		}
		//#endregion
		//#region src/client/settings-section.tsx
		/**
		* Full-page Settings surface backed by the same durable selector state.
		*
		* Since v0.20.0 this module is ORCHESTRATION ONLY (spec §1, plan A):
		*
		*   status header → A profiles → B threshold → C capabilities → D routing → E advanced
		*
		* Every block is its own component fed by props; the section owns the save
		* plumbing (the `settle` wrapper) and nothing else. The retired
		* turn-tail intent-summary block is gone — a one-time banner explains where
		* it went (localStorage `cci.intent-summary-retired.v1`, D4).
		*
		* @module dsh-context-compression-improved/client/settings-section
		*/
		/** Full-page Settings surface backed by the same durable selector state. */
		function ContextCompressionSettingsSection(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsCompressionProfileControls, { ...props });
		}
		/** D4 one-time banner key. */
		const INTENT_RETIRED_FLAG = "cci.intent-summary-retired.v1";
		/**
		* One-time notice for users who had the retired intent-summary gate on.
		*
		* Not a first-run modal (spec §4): it is a dismissible strip at the top of the
		* settings section that says what retired, that the automatic migration went
		* to sediment `llm-first`, and where the endpoint lives now.
		*/
		function IntentSummaryRetiredNotice({ t }) {
			const readDismissed = () => {
				try {
					return typeof localStorage !== "undefined" && localStorage.getItem("cci.intent-summary-retired.v1") === "1";
				} catch {
					return false;
				}
			};
			const [dismissed, setDismissed] = (0, react.useState)(readDismissed);
			if (dismissed) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.llmNotice,
				role: "status",
				"aria-labelledby": "context-compression-intent-retired-title",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						id: "context-compression-intent-retired-title",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.autoCompactTitle,
						children: t("intentRetired.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: t("intentRetired.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.customNote,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
							className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.anchorLink,
							href: "#context-compression-routing",
							children: t("intentRetired.goRouting")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.btnChip,
						onClick: () => {
							try {
								localStorage.setItem(INTENT_RETIRED_FLAG, "1");
							} catch {}
							setDismissed(true);
						},
						children: t("intentRetired.dismiss")
					})
				]
			});
		}
		function SettingsCompressionProfileControls({ useCompression, select, saveCustom, resetCustom, savePtcCustom, resetPtcCustom, saveAutoCompact, saveCodeSkeleton, saveSediment, saveSedimentPatch, saveSedimentMode, saveForward, saveMonitorPanel, savePresetOptions, t }) {
			const state = useCompression((snapshot) => snapshot);
			const selectorAvailable = true;
			const [saving, setSaving] = (0, react.useState)(false);
			const [saveError, setSaveError] = (0, react.useState)(null);
			const [draft, setDraft] = (0, react.useState)(null);
			const [ptcDraft, setPtcDraft] = (0, react.useState)(null);
			const [guideOpen, setGuideOpen] = (0, react.useState)(() => !isGuideSkipped("context-compression"));
			const current = state.value?.profile ?? "balanced";
			const sediment = state.value?.sediment;
			const sedimentMode = sediment?.mode ?? ((sediment?.foldMode ?? "") === "" ? "mechanical" : "llm-first");
			const sedimentRouteConfigured = foldChannelReady(sediment, state.value?.presetOptions);
			(0, react.useEffect)(() => {
				const custom = state.value?.custom;
				setDraft((current === "custom" || current === "tokenpilot-inspired") && custom !== void 0 ? editableCustom(custom) : null);
			}, [current, state.value?.custom]);
			(0, react.useEffect)(() => {
				const ptcCustom = state.value?.ptcCustom;
				setPtcDraft(current === "ptc" && ptcCustom !== void 0 ? editableCustom(ptcCustom) : null);
			}, [current, state.value?.ptcCustom]);
			if (state.status === "unavailable") return null;
			const busy = state.status === "loading" || saving;
			const writable = state.writable && selectorAvailable;
			const selectProfile = (profile) => {
				if (!writable || profile === current) return;
				setSaveError(null);
				setSaving(true);
				select(profile).then(() => {
					setSaving(false);
				}, (error) => {
					setSaving(false);
					setSaveError(error instanceof Error && error.message !== "" ? error.message : t("status.saveFailed"));
				});
			};
			const settle = (operation) => {
				setSaveError(null);
				setSaving(true);
				operation().then(() => {
					setSaving(false);
				}, (error) => {
					setSaving(false);
					setSaveError(error instanceof Error && error.message !== "" ? error.message : t("status.saveFailed"));
				});
			};
			const threshold = state.value?.autoCompact?.thresholdPercent ?? AUTO_COMPACT_THRESHOLD_LIMITS.default;
			const cardMerge = state.value?.cardMerge;
			const lean = {
				leanSurface: sediment?.leanSurface ?? LEAN_FALLBACKS.leanSurface,
				leanPromptFree: sediment?.leanPromptFree ?? LEAN_FALLBACKS.leanPromptFree,
				leanToolDeny: sediment?.leanToolDeny ?? [...LEAN_FALLBACKS.leanToolDeny],
				leanCompactRatio: sediment?.leanCompactRatio ?? LEAN_FALLBACKS.leanCompactRatio,
				leanCompactImmediate: sediment?.leanCompactImmediate ?? LEAN_FALLBACKS.leanCompactImmediate,
				leanNoPtc: sediment?.leanNoPtc ?? LEAN_FALLBACKS.leanNoPtc
			};
			const segment = {
				segmentPrecompute: sediment?.segmentPrecompute ?? SEGMENT_FALLBACKS.segmentPrecompute,
				segmentApplyAt: sediment?.segmentApplyAt ?? SEGMENT_FALLBACKS.segmentApplyAt,
				segmentTtlMs: sediment?.segmentTtlMs ?? SEGMENT_FALLBACKS.segmentTtlMs,
				segmentCacheMax: sediment?.segmentCacheMax ?? SEGMENT_FALLBACKS.segmentCacheMax,
				segmentDiskCache: sediment?.segmentDiskCache ?? SEGMENT_FALLBACKS.segmentDiskCache,
				segmentMinTokens: sediment?.segmentMinTokens ?? SEGMENT_FALLBACKS.segmentMinTokens,
				segmentCacheGate: sediment?.segmentCacheGate ?? SEGMENT_FALLBACKS.segmentCacheGate,
				segmentMaxPerTurn: sediment?.segmentMaxPerTurn ?? SEGMENT_FALLBACKS.segmentMaxPerTurn
			};
			const takeover = {
				compactTakeover: sediment?.compactTakeover ?? TAKEOVER_FALLBACKS.compactTakeover,
				compactTriggerTokens: sediment?.compactTriggerTokens ?? TAKEOVER_FALLBACKS.compactTriggerTokens,
				compactUrgentTokens: sediment?.compactUrgentTokens ?? TAKEOVER_FALLBACKS.compactUrgentTokens,
				compactUpgradeConfirmed: sediment?.compactUpgradeConfirmed ?? TAKEOVER_FALLBACKS.compactUpgradeConfirmed,
				compactRetainTokens: sediment?.compactRetainTokens ?? TAKEOVER_FALLBACKS.compactRetainTokens,
				compactHeadroomTokens: sediment?.compactHeadroomTokens ?? TAKEOVER_FALLBACKS.compactHeadroomTokens,
				compactThresholdPercent: sediment?.compactThresholdPercent ?? TAKEOVER_FALLBACKS.compactThresholdPercent,
				compactBoundarySnap: sediment?.compactBoundarySnap ?? TAKEOVER_FALLBACKS.compactBoundarySnap,
				compactEarlyRequiresCoverage: sediment?.compactEarlyRequiresCoverage ?? TAKEOVER_FALLBACKS.compactEarlyRequiresCoverage,
				takeoverThrottleMs: sediment?.takeoverThrottleMs ?? TAKEOVER_FALLBACKS.takeoverThrottleMs,
				takeoverMaxPerTurn: sediment?.takeoverMaxPerTurn ?? TAKEOVER_FALLBACKS.takeoverMaxPerTurn
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.settingsSection,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.settingsTitle,
						children: t("settings.title")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.settingsDescription,
						children: t("settings.description")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.guideRestartRow,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GuideRestartButton, {
							ns: "context-compression",
							onOpen: () => {
								setGuideOpen(true);
							}
						})
					}),
					guideOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GuidePanel, {
						ns: "context-compression",
						steps: guideSteps(CCI_GUIDE_STEPS),
						onClose: () => {
							setGuideOpen(false);
						}
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IntentSummaryRetiredNotice, { t }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsStatusHeader, {
						profileLabel: t(`profile.${current}`),
						thresholdPercent: threshold,
						netSavedTokens: void 0,
						mode: sedimentMode,
						routeConfigured: sedimentRouteConfigured,
						t
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.profiles"),
						defaultOpen: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsProfiles, {
							current,
							disabled: busy || !writable,
							select: selectProfile,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.threshold"),
						defaultOpen: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsThreshold, {
							value: threshold,
							disabled: busy || !writable,
							save: saveAutoCompact,
							settle,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.capabilities"),
						defaultOpen: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsCapabilities, {
							profile: current,
							codeSkeleton: state.value?.codeSkeleton?.enabled ?? false,
							sedimentEnabled: sediment?.enabled ?? false,
							sedimentMode,
							sedimentRouteConfigured,
							forwardEnabled: sediment?.forwardEnabled !== false,
							monitorPanel: state.value?.monitorPanel?.enabled ?? false,
							presetOptions: state.value?.presetOptions,
							cardMerge,
							disabled: busy || !writable,
							saveCodeSkeleton,
							saveSediment,
							saveSedimentMode,
							saveForward,
							saveMonitorPanel,
							savePresetOptions,
							settle,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.routing"),
						defaultOpen: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsRouting, {
							profile: current,
							presetOptions: state.value?.presetOptions,
							sediment,
							mode: sedimentMode,
							disabled: busy || !writable,
							savePresetOptions,
							settle,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SettingsGroup, {
						title: t("group.advanced"),
						defaultOpen: true,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SavingsCard, { t }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.pricing,
								children: t("pricing.disclosure")
							}),
							current !== "custom" && current !== "tokenpilot-inspired" || draft === null || !writable ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CustomPolicyEditor, {
								value: draft,
								disabled: busy,
								setValue: setDraft,
								save: () => saveCustom(structuredClone(draft)),
								reset: async () => {
									try {
										if (typeof window !== "undefined" && window.confirm(t("custom.resetConfirm"))) resetCustom();
									} catch {}
								},
								settle,
								t
							}),
							current !== "ptc" || ptcDraft === null || !writable ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CustomPolicyEditor, {
								value: ptcDraft,
								disabled: busy,
								setValue: setPtcDraft,
								save: () => savePtcCustom(structuredClone(ptcDraft)),
								reset: resetPtcCustom,
								settle,
								t
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.takeover"),
						defaultOpen: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsTakeover, {
							digestEnabled: sediment?.digestEnabled === true,
							values: takeover,
							disabled: busy || !writable,
							save: saveSedimentPatch,
							settle,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.lean"),
						defaultOpen: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsLean, {
							values: lean,
							disabled: busy || !writable,
							save: saveSedimentPatch,
							settle,
							t
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsGroup, {
						title: t("group.segment"),
						defaultOpen: false,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSegment, {
							values: segment,
							disabled: busy || !writable,
							save: saveSedimentPatch,
							settle,
							t
						})
					}),
					saveError === null ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: _dsh_context_compression_css_466eb745356d_CompressionProfileSelector_module_css_default.error,
						role: "alert",
						children: saveError
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { ref: (n) => {
						if (n && !n.firstChild) n.appendChild(mountStarRow());
					} })
				]
			});
		}
		//#endregion
		//#region src/client/CompressionProfileControls.tsx
		/**
		* CompressionProfileControls: dropdown selector for compression profiles,
		* plus AutoCompactThresholdControls and CodeSkeletonControls sub-components.
		*
		* Extracted from CompressionProfileSelector.tsx to reduce god-module size.
		*
		* @module dsh-context-compression-improved/client/CompressionProfileControls
		*/
		//#endregion
		//#region src/client/decode.ts
		/** Browser-safe settings decoding shared by the client entry and node tests. */
		/**
		* Decode one stored context-compression settings document with exactly the
		* runtime schema's strictness: a plain object with only the known top-level keys
		* (`profile`, `custom`, `ptcCustom`, `autoCompact`, `codeSkeleton`, `monitorPanel`,
		* `sediment`, `presetOptions`), a supported profile, a valid Custom
		* document canonicalized to v3 exactly as the runtime resolver would, a
		* strictly-shaped autoCompact section (absent inherits the 80% default), and
		* a strictly-shaped codeSkeleton gate (absent inherits its default). `custom`
		* and `ptcCustom` are absent-inherits-default as well: on the configForms
		* path the Host only exposes the raw entry-config user layer, so a document
		* that stored `profile` alone is a valid partial document. Present-but-invalid
		* sections still reject the whole document (it decodes to `undefined`).
		*/
		function decodeSettings(value) {
			if (!isPlainRecord$1(value)) return void 0;
			if (Object.keys(value).some((key) => key !== "profile" && key !== "custom" && key !== "ptcCustom" && key !== "autoCompact" && key !== "codeSkeleton" && key !== "intentSummary" && key !== "monitorPanel" && key !== "sediment" && key !== "presetOptions")) return;
			const profile = value.profile;
			const hasCustom = Object.hasOwn(value, "custom");
			const customRaw = value.custom;
			const custom = !hasCustom ? structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY) : isCustomCompressionPolicy(customRaw) ? canonicalizeCustomPolicy(customRaw) : void 0;
			const hasPtcCustom = Object.hasOwn(value, "ptcCustom");
			const ptcCustomRaw = value.ptcCustom;
			const ptcCustom = !hasPtcCustom ? DEFAULT_PTC_COMPRESSION_POLICY : isCustomCompressionPolicy(ptcCustomRaw) ? canonicalizeCustomPolicy(ptcCustomRaw) : void 0;
			const autoCompact = decodeAutoCompactSettings(value.autoCompact);
			const codeSkeleton = decodeCodeSkeletonSettings(value.codeSkeleton);
			const monitorPanel = decodeMonitorPanelSettings(value.monitorPanel);
			const decodedSediment = decodeSedimentSettings(value.sediment);
			const sediment = decodedSediment === void 0 ? void 0 : migrateLegacyIntentSummary(value, decodedSediment);
			const presetOptions = decodePresetOptionsSettings(value.presetOptions);
			return typeof profile === "string" && COMPRESSION_PROFILES.includes(profile) && isCustomCompressionPolicy(custom) && ptcCustom !== void 0 && autoCompact !== void 0 && codeSkeleton !== void 0 && monitorPanel !== void 0 && sediment !== void 0 ? {
				profile,
				custom,
				ptcCustom,
				autoCompact,
				codeSkeleton,
				...monitorPanel === void 0 ? {} : { monitorPanel },
				sediment,
				...presetOptions === void 0 ? {} : { presetOptions }
			} : void 0;
		}
		//#endregion
		//#region src/client/fab-pos.ts
		const clamp01 = (v) => Math.max(0, Math.min(1, v));
		const isFin = (v) => typeof v === "number" && Number.isFinite(v);
		/** 除法结果的归一化兜底：±Infinity 夹到 1/0，NaN 视为无效。 */
		const divClamp = (px, vpSize) => {
			const q = px / vpSize;
			if (q === Infinity) return 1;
			if (q === -Infinity) return 0;
			if (!Number.isFinite(q)) return null;
			return clamp01(q);
		};
		/**
		* 读入 localStorage 存量形状并归一为比例态：
		* - {fx,fy} 均有限 → 夹回 [0,1] 直用；
		* - 否则 {x,y} 均有限（旧像素格式）→ 按当前视口除法换算（±Infinity 夹 1/0，NaN 拒）；
		* - 其余（非对象/数组/字段缺失/脏值）→ null，由调用方走默认位。
		*/
		function normalizeStored(raw, vp) {
			if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
			const r = raw;
			if (isFin(r.fx) && isFin(r.fy)) return {
				fx: clamp01(r.fx),
				fy: clamp01(r.fy)
			};
			if (!isFin(r.x) || !isFin(r.y)) return null;
			const fx = divClamp(r.x, vp.vw);
			const fy = divClamp(r.y, vp.vh);
			if (fx === null || fy === null) return null;
			return {
				fx,
				fy
			};
		}
		/** 像素 → 比例，4 位小数舍入；像素本身可为 clamp 后越内值（先夹再存）。 */
		function toRatio(pos, vp) {
			const fx = divClamp(pos.x, vp.vw);
			const fy = divClamp(pos.y, vp.vh);
			return {
				fx: fx === null ? 0 : fx,
				fy: fy === null ? 0 : fy
			};
		}
		/** 比例 → 像素（不做 clamp——落位后由接线层既有 clamp 收边）。 */
		function fromRatio(r, vp) {
			return {
				x: Math.round(clamp01(r.fx) * vp.vw),
				y: Math.round(clamp01(r.fy) * vp.vh)
			};
		}
		//#endregion
		//#region src/client/monitor-fab.ts
		/**
		* 压缩监控浮动球 + 面板(task: cci-monitor-fab;骨架整编自 pm 撤下的
		* `longtask-fab.ts` — d29bcb1^, VANILLA DOM overlay 模式: FAB + 面板
		* appendChild 到 document.body, position:fixed + JS 内联定位, Pointer Events
		* 拖拽 + localStorage 持久化 + 视口夹紧)。
		*
		* cci 客户端纪律:
		*  - body 级直挂 = 幂等单例,应用生命周期存续,不做 dispose(页面刷新自然回收);
		*  - 回声环过滤:自有节点带 `dsh-cci-parasite` 类,不参与宿主面板探测;
		*  - 数据面: `/api/.../monitor` 忙 2s / 闲 5s 自调度轮询(savings 卡同口径),
		*    fetch 失败静默降级 + 陈旧标记——监控面板永不打扰主流程;
		*  - 动作面: 仅会话覆盖(POST,复用 /ctx-summary 状态机),不做压缩执行。
		*
		* 显隐: `enabledOf()`(设置文档 monitorPanel.enabled)为总闸;总闸开才显示球;
		* 净节省为负时「点亮」呼吸态(负节省警示)。v1 监控全会话聚合(savings 卡同
		* 口径),覆盖作用于默认会话;会话级绑定待 cci 有输入栏座位后另行接线。
		*/
		const FAB_ID = "dsh-cci-monitor-fab";
		const PANEL_ID = "dsh-cci-monitor-panel";
		const STYLE_ID = "dsh-cci-monitor-style";
		const PARASITE = "dsh-cci-parasite";
		const POS_KEY = "dsh.cci.monitor.pos";
		const num = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
		function initMonitorFab(deps) {
			if (document.getElementById(FAB_ID) !== null) return;
			const { t } = deps;
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = `
#${FAB_ID} { position: fixed; z-index: 9999; width: 42px; height: 42px; border-radius: 50%;
  background: var(--dsw-alias-bg-overlay); backdrop-filter: blur(22px) saturate(180%);
  border: 1px solid var(--dsw-alias-border-l3); box-shadow: 0 8px 24px var(--dsw-alias-bg-mask-2);
  color: var(--dsw-alias-label-primary); font-size: 18px; line-height: 40px; text-align: center; cursor: grab;
  touch-action: none; user-select: none; display: none; transition: transform .18s; }
#${FAB_ID}:hover { transform: scale(1.08); }
#${FAB_ID}.lit { display: block; box-shadow: 0 0 0 5px var(--dsw-alias-state-warn-tertiary), 0 8px 24px var(--dsw-alias-bg-mask-2);
  animation: dsh-cci-mon-breathe 2.4s ease-in-out infinite; }
@keyframes dsh-cci-mon-breathe { 0%,100% { box-shadow: 0 0 0 4px var(--dsw-alias-state-warn-tertiary), 0 8px 24px var(--dsw-alias-bg-mask-2); }
  50% { box-shadow: 0 0 0 8px var(--dsw-alias-state-warn-tertiary), 0 8px 24px var(--dsw-alias-bg-mask-2); } }
#${PANEL_ID} { position: fixed; z-index: 9998; width: 336px; border-radius: 14px;
  background: var(--dsw-alias-bg-overlay); backdrop-filter: blur(26px) saturate(180%);
  border: 1px solid var(--dsw-alias-border-l2); box-shadow: 0 14px 44px var(--dsw-alias-bg-mask-2);
  color: var(--dsw-alias-label-primary); font-size: 12.5px; opacity: 0; pointer-events: none;
  transform: translateY(10px) scale(.92); transform-origin: 88% 100%;
  transition: opacity .22s cubic-bezier(.16,.8,.3,1.05), transform .22s cubic-bezier(.16,.8,.3,1.1); }
#${PANEL_ID}.open { opacity: 1; pointer-events: auto; transform: none; }
#${PANEL_ID} h4 { margin: 0; padding: 10px 14px 8px; font-size: 13px; cursor: grab;
  touch-action: none; user-select: none; border-bottom: 1px solid var(--dsw-alias-border-l2); }
#${PANEL_ID} .row { display: flex; align-items: center; gap: 8px; padding: 6px 14px; }
#${PANEL_ID} .row.label { width: 108px; flex: none; color: var(--dsw-alias-label-tertiary); }
#${PANEL_ID} .muted { color: var(--dsw-alias-label-tertiary); }
#${PANEL_ID} .neg { color: var(--dsw-alias-state-warn-label); }
#${PANEL_ID} button { font: inherit; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-on-color); padding: 4px 10px; cursor: pointer; }
#${PANEL_ID} button.ghost { background: transparent; }
#${PANEL_ID} button:disabled { opacity: .45; cursor: default; }
#${PANEL_ID} .stale { padding: 4px 14px 8px; color: var(--dsw-alias-state-warn-primary); display: none; }
#${PANEL_ID} .hint { margin: 0; padding: 8px 14px; color: var(--dsw-alias-state-warn-primary); display: none;
  border-bottom: 1px solid var(--dsw-alias-border-l2); }
#${PANEL_ID} .hint.show { display: block; }
#${PANEL_ID} .stale.show { display: block; }
#${PANEL_ID} .recent { max-height: 132px; overflow: auto; padding: 2px 14px 8px;
  color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
`;
			document.head.appendChild(style);
			const fab = document.createElement("div");
			fab.id = FAB_ID;
			fab.className = PARASITE;
			fab.textContent = "📉";
			fab.title = t("monitor.fab.title");
			const panel = document.createElement("div");
			panel.id = PANEL_ID;
			panel.className = PARASITE;
			panel.hidden = true;
			panel.innerHTML = `
<h4>${t("monitor.panel.title")}</h4>
<div class="hint" data-hint></div>
<div class="row"><span class="label">${t("monitor.panel.net")}</span><span data-net>–</span></div>
<div class="row"><span class="label">${t("monitor.panel.gross")}</span><span data-gross class="muted">–</span></div>
<div class="row"><span class="label">${t("monitor.panel.offsets")}</span><span data-offsets class="muted">–</span></div>
<div class="row"><span class="label">${t("monitor.panel.context")}</span><div class="bar"><i data-ctxbar></i></div><span data-ctxpct class="muted">–</span></div>
<div class="row"><span class="label">${t("monitor.panel.cacheHit")}</span><span data-cache class="muted">–</span></div>
<div class="row"><span class="label">${t("monitor.panel.cost")}</span><span data-cost class="muted">–</span></div>
<div class="row muted" data-sediment style="display:none"></div>
<div class="stale" data-stale>${t("monitor.panel.stale")}</div>
<div data-compwrap style="display:none">
  <div class="row"><span class="label">${t("monitor.panel.composition")}</span></div>
  <div class="row muted" data-compscope style="display:none"></div>
  <div class="recent" data-comp></div>
</div>
<div class="recent" data-recent></div>
`;
			document.body.append(fab, panel);
			const vpFab = () => ({
				vw: window.innerWidth,
				vh: window.innerHeight,
				w: 42,
				h: 42
			});
			let ratio;
			try {
				ratio = normalizeStored(JSON.parse(localStorage.getItem(POS_KEY) ?? "null"), vpFab());
			} catch {
				ratio = null;
			}
			let pos = ratio !== null ? fromRatio(ratio, vpFab()) : {
				x: Math.max(8, window.innerWidth - 66),
				y: Math.max(8, Math.round(window.innerHeight * .6))
			};
			const clamp = (p) => ({
				x: Math.max(8, Math.min(window.innerWidth - 50, p.x)),
				y: Math.max(8, Math.min(window.innerHeight - 50, p.y))
			});
			/** 像素态直接落位: clamp → 镜像回 ratio → 写 style（拖拽帧专用，不回推 ratio）。 */
			const paint = () => {
				pos = clamp(pos);
				ratio = toRatio(pos, vpFab());
				fab.style.left = `${pos.x}px`;
				fab.style.top = `${pos.y}px`;
			};
			/** 从存储比例全量重推导（init + resize）: 角落随视口缩放跟随，再夹回屏内。 */
			const place = () => {
				if (ratio !== null) pos = fromRatio(ratio, vpFab());
				paint();
			};
			place();
			window.addEventListener("resize", place);
			const makeDrag = (el, key) => {
				let active = false;
				let moved = false;
				let origin = {
					x: 0,
					y: 0
				};
				let startPos = {
					x: 0,
					y: 0
				};
				el.addEventListener("pointerdown", (e) => {
					active = true;
					moved = false;
					origin = {
						x: e.clientX,
						y: e.clientY
					};
					startPos = {
						x: pos.x,
						y: pos.y
					};
					el.setPointerCapture(e.pointerId);
				});
				el.addEventListener("pointermove", (e) => {
					if (!active) return;
					const next = clamp({
						x: startPos.x + (e.clientX - origin.x),
						y: startPos.y + (e.clientY - origin.y)
					});
					if (Math.abs(next.x - pos.x) > 2 || Math.abs(next.y - pos.y) > 2) moved = true;
					pos = key === "fab" ? next : pos;
					if (key === "fab") paint();
				});
				el.addEventListener("pointerup", () => {
					active = false;
					if (moved && key === "fab") try {
						localStorage.setItem(POS_KEY, JSON.stringify(ratio ?? toRatio(pos, vpFab())));
					} catch {}
				});
				el.addEventListener("pointercancel", () => {
					active = false;
				});
			};
			let suppressClick = false;
			makeDrag(fab, "fab");
			let open = false;
			fab.addEventListener("click", () => {
				if (suppressClick) {
					suppressClick = false;
					return;
				}
				open = !open;
				if (open) {
					panel.hidden = false;
					const px = Math.max(8, Math.min(window.innerWidth - 344, pos.x - 300));
					const py = pos.y - 300 < 8 ? pos.y + 46 : Math.max(8, pos.y - 300);
					panel.style.left = `${px}px`;
					panel.style.top = `${py}px`;
					panel.offsetHeight;
					panel.classList.add("open");
				} else {
					panel.classList.remove("open");
					setTimeout(() => {
						panel.hidden = true;
					}, 240);
				}
			});
			makeDrag(panel.querySelector("h4"), "panel");
			let stale = false;
			const fmtTokens = (n) => num(n).toLocaleString("en-US");
			const lead = (exact, estimated) => {
				const ex = num(exact);
				const es = num(estimated);
				return ex !== 0 ? {
					v: ex,
					est: false
				} : {
					v: es,
					est: es !== 0
				};
			};
			const render = (snap) => {
				const stockSource = (kind) => snap.sessionTotals?.[kind];
				const fmtArm = (source, negative) => {
					if (source === void 0) return "–";
					const l = lead(source.exact, source.estimated);
					if (!negative) return l.est ? `${fmtTokens(l.v)} est` : fmtTokens(l.v);
					return l.v === 0 ? "0" : l.est ? `-${fmtTokens(l.v)} est` : `-${fmtTokens(l.v)}`;
				};
				const net = num(stockSource("net")?.exact) + num(stockSource("net")?.estimated);
				const netEl = panel.querySelector("[data-net]");
				netEl.textContent = fmtArm(stockSource("net"), false);
				netEl.classList.toggle("neg", net < 0);
				const suggest = snap.suggestion?.suggest === true;
				fab.classList.toggle("lit", suggest || net < 0);
				const hint = panel.querySelector("[data-hint]");
				if (suggest) {
					const pct = typeof snap.suggestion?.occupancyPct === "number" ? Math.round(snap.suggestion.occupancyPct * 100) : null;
					hint.textContent = t("monitor.panel.suggest").replace("{pct}", String(pct ?? "–"));
					hint.classList.add("show");
				} else hint.classList.remove("show");
				panel.querySelector("[data-gross]").textContent = fmtArm(stockSource("gross"), false);
				panel.querySelector("[data-offsets]").textContent = fmtArm(stockSource("offsets"), true);
				const deltaSeg = (tokens, sign) => {
					const value = num(tokens);
					return value === 0 ? "" : ` · Δ${sign > 0 ? "+" : "-"}${fmtTokens(Math.abs(value))}`;
				};
				const lastSaving = snap.lastDelta?.saving;
				const lastOffset = snap.lastDelta?.offset;
				const netDelta = lastSaving === void 0 && lastOffset === void 0 ? "" : num(lastSaving?.seq) >= num(lastOffset?.seq) ? deltaSeg(lastSaving?.tokens, 1) : deltaSeg(lastOffset?.tokens, -1);
				netEl.textContent += netDelta;
				panel.querySelector("[data-gross]").textContent += deltaSeg(lastSaving?.tokens, 1);
				panel.querySelector("[data-offsets]").textContent += deltaSeg(lastOffset?.tokens, -1);
				const compRows = Array.isArray(snap.composition) ? snap.composition.slice(0, 5) : [];
				panel.querySelector("[data-compwrap]").style.display = compRows.length === 0 ? "none" : "";
				const scopeEl = panel.querySelector("[data-compscope]");
				const scopeId = typeof snap.compositionSession === "string" ? snap.compositionSession.replace(/^session-/, "").slice(0, 8) : "";
				scopeEl.style.display = scopeId !== "" ? "" : "none";
				if (scopeId !== "") scopeEl.textContent = `${t("monitor.panel.compositionScope")} ${scopeId}`;
				if (compRows.length > 0) panel.querySelector("[data-comp]").textContent = compRows.map((row) => {
					const e = row;
					const est = e.basis === "exact-tokenizer" || e.basis === "mixed" ? "" : " est";
					return `${e.component === "projection" ? `${t("monitor.panel.compositionBackfill")}(projection)` : String(e.component ?? "–")}: +${fmtTokens(e.tokens)}${est} · ${String(e.events ?? "–")}×`;
				}).join("\n");
				const h4El = panel.querySelector("h4");
				h4El.textContent = t("monitor.panel.title") + (snap.persisted?.persisted === false ? " ⚠" : "");
				const ctxBar = panel.querySelector("[data-ctxbar]");
				const ctxPct = panel.querySelector("[data-ctxpct]");
				const ctxPctNum = typeof snap.context?.pct === "number" ? snap.context.pct : null;
				if (ctxPctNum === null) {
					ctxBar.style.width = "0%";
					ctxPct.textContent = "–";
				} else {
					ctxBar.style.width = `${Math.min(100, Math.round(ctxPctNum * 100))}%`;
					ctxBar.parentElement?.classList.toggle("hot", ctxPctNum >= .7);
					ctxPct.textContent = `${Math.round(ctxPctNum * 100)}%`;
				}
				const hit = snap.usage?.cacheHitRate;
				panel.querySelector("[data-cache]").textContent = typeof hit === "number" ? `${Math.round(hit * 100)}%` : "–";
				const pricing = snap.pricing;
				panel.querySelector("[data-cost]").textContent = pricing?.actualCost === void 0 && pricing?.estimatedSavedCost === void 0 ? "–" : `${pricing?.actualCost ?? "–"} / -${pricing?.estimatedSavedCost ?? "–"} ${String(pricing?.currency ?? "")}`.trim();
				const sediment = snap.sediment;
				const sedimentEl = panel.querySelector("[data-sediment]");
				if (sediment !== void 0 && sediment !== null && typeof sediment === "object") {
					sedimentEl.style.display = "";
					sedimentEl.textContent = sediment.conservative === true ? `${t("monitor.panel.sedimentConservative")} (${String(sediment.reason ?? "–")})` : `${t("monitor.panel.sedimentCuts")} ${String(sediment.cuts ?? 0)}`;
				} else sedimentEl.style.display = "none";
				const recent = Array.isArray(snap.recentOffsets) ? snap.recentOffsets.slice(0, 3) : [];
				const recentEl = panel.querySelector("[data-recent]");
				recentEl.style.display = recent.length === 0 ? "none" : "";
				if (recent.length > 0) recentEl.textContent = recent.map((entry) => {
					const e = entry;
					return `${String(e.component ?? "–")}: ${fmtTokens(e.tokens)}`;
				}).join("\n");
			};
			const markStale = (isStale) => {
				stale = isStale;
				panel.querySelector("[data-stale]").classList.toggle("show", stale);
			};
			const tick = async () => {
				const enabled = deps.enabledOf();
				fab.style.display = enabled ? "block" : "none";
				if (!enabled) {
					if (open) {
						open = false;
						panel.classList.remove("open");
						panel.hidden = true;
					}
					setTimeout(tick, 5e3);
					return;
				}
				try {
					const snap = await deps.fetchSnapshot(deps.sessionIdOf());
					markStale(false);
					render(snap);
				} catch {
					markStale(true);
				}
				setTimeout(tick, open ? 2e3 : 5e3);
			};
			setTimeout(tick, deps.initialDelayMs ?? 1500);
		}
		//#endregion
		//#region src/client/locales.ts
		/** Simplified Chinese copy for the context-compression selector. */
		const zh = {
			"nav": "上下文压缩选择器",
			"settings.title": "上下文压缩选择器",
			"settings.description": "为当前会话选择压缩 Profile，并配置该 Profile 提供的参数。",
			"label": "上下文压缩",
			"status.loading": "加载中",
			"status.unavailable": "不可用",
			"status.presetUnavailable": "此会话的 preset 未提供上下文压缩，或能力尚未确认。",
			"status.minimalUnavailable": "极简模式不会为此会话加载上下文压缩能力，因此选择器在本会话中等效为关闭，仅保留 Harness 原生行为。切换到标准、PTC／Coding、创造模式，或支持该能力的自定义 preset 后即可配置。",
			"status.saveFailed": "保存失败，请重试",
			"llm.title": "压缩使用 LLM 能力",
			"llm.recommend": "压缩、轮尾折叠与估计器均为按需 LLM 调用：未启用或未配置时完全不走 LLM（零费用）。建议显式指定本地或局域网自建 OpenAI 兼容端点（Ollama、LM Studio、自建 llama.cpp、vLLM、SGLang、Strata、Ninfer 等）；指定端点后不会跟随宿主；「宿主模型」与对话共用 provider/model，高价 API 下每轮裁剪都会增加费用，不推荐作为默认。",
			"llm.status": "估计器：{estimator} · 轮尾折叠：{fold}",
			"llm.route.off": "未配置（纯规则 / 机械卡，无 LLM 调用）",
			"llm.route.host": "宿主模型 {route}（与对话共用 provider/model；高价 API 下每轮裁剪都会增费）",
			"llm.route.direct": "直连端点 {route}（推荐本地）",
			"llm.hostWarning": "⚠ 仍有通道停在宿主模型：与对话共用 provider/model，高价 API 下每轮裁剪/折叠都会增加费用；请改为直连本地端点。",
			"llm.foldHint": "折叠两层端点走部署配置：sediment.foldMode: direct + foldBaseUrl + foldStrata*（≤2K 输入档）与 foldLocal35*（2~8K 输入档）。",
			"estimator.hostWarning": "宿主通道与对话共用 provider/model：估计调用会消耗对话 token 与费用；建议改为直连本地端点。",
			"pricing.disclosure": "DeepSeek 官方价格目录复核于 2026-08-25。Asia/Shanghai 周一至周五 09:00–12:00、14:00–18:00 为峰时，其余为谷时；跨边界请求按成本区间处理。",
			"profile.balanced": "平衡模式",
			"profile.cache-strict": "Cache Strict（前缀保护）",
			"profile.savings": "节省模式",
			"profile.adaptive": "Adaptive（保守成本）",
			"profile.tokenpilot-inspired": "TokenPilot 启发模式",
			"profile.ptc": "PTC 模式（绝对水位）",
			"detail.ptc": "为代码模式与大量小结果会话提供与窗口无关的绝对水位；存量越过阈值即触发历史老化，阈值可在设置中独立编辑",
			"estimator.title": "估计器（可选）",
			"estimator.description": "辅助小模型零样本判断旧文件读取是否仍有引用价值，仅建议性加速历史清理；未配置或失败时自动退回纯规则通道，不影响主流程。",
			"estimator.mode": "通道",
			"estimator.mode.off": "关闭（纯规则）",
			"estimator.mode.host": "宿主模型（复用已配置供应商）",
			"estimator.mode.direct": "直连 OpenAI 兼容端点",
			"estimator.inactive": "估计器只随「TokenPilot 启发模式」提供：该模式的预设选项（去重指针、摘要定位块、读取状态语义与估计器通道）不会合并进其他 Profile，因此当前 Profile「{profile}」下没有可配置的估计器通道。选择「TokenPilot 启发模式」后，本区块会出现「通道」选择，可复用已配置供应商（宿主模型）或直连 OpenAI 兼容端点。",
			"estimator.provider": "供应商",
			"estimator.provider.placeholder": "留空则跟随会话默认模型，可从下拉选择或自定义输入",
			"estimator.model.placeholder": "留空则跟随会话默认模型，可从下拉选择或自定义输入",
			"estimator.hostReuse": "宿主通道直接复用你在 DSH 中已配置的供应商与凭据，无需填写 API Key；此通道也不接收 API Key。",
			"estimator.hostRoute": "当前生效路由：{route}。",
			"estimator.hostUnresolved": "尚未确定（请在 DSH 设置中选择默认模型，或在此指定供应商与模型）",
			"estimator.baseUrl": "端点地址（/v1）",
			"estimator.model": "模型",
			"estimator.apiKey": "API Key（仅写入，不回显）",
			"estimator.apiKey.placeholder": "输入端点密钥并失焦保存",
			"estimator.apiKey.set": "已设置 · 输入新值覆盖",
			"estimator.apiKey.clear": "清除",
			"estimator.apiKey.overwrite": "已设置保密值，输入新值并失焦即可覆盖。",
			"detail.tokenpilot-inspired": "在平衡模式之上叠加去重指针、恢复豁免、摘要定位块、前缀稳定与读取状态语义；估计器需另行配置端点",
			"profile.custom": "Custom／实验模式",
			"profile.native": "原生对照",
			"profile.off": "插件关闭",
			"profile.current": "当前选择",
			"detail.balanced": "确定性压缩新工具结果；高水位时老化旧结果",
			"detail.cache-strict": "仅在确认容量压力时老化已发送历史；服务端缓存命中仍是 best-effort",
			"detail.savings": "使用更小目标并更早清理旧工具结果；不保证每个请求更便宜",
			"detail.adaptive": "Fresh／Aggregate 与平衡模式一致；仅当紧邻官方 usage 与当前官方价格证明历史压缩明确更省钱时老化历史，否则保留",
			"detail.custom": "为新会话选择已实现的压缩阶段和计量阈值",
			"detail.native": "只使用 DeepSeek Harness 原生头尾裁剪",
			"detail.off": "关闭确定性选择器；原生 auto-compact 仍由 Harness 配置决定",
			"profile.flash-tuned": "Flash 特化模式",
			"detail.flash-tuned": "为 DeepSeek V4.1 Flash 优化的激进裁剪档：低触发值、小目标、骨架常开、净收益门槛 800",
			"autoCompact.title": "Auto Compact 触发水位",
			"autoCompact.description": "模型驱动 Auto Compact 在请求占用达到该水位时触发。调整后，标准 Profile 的 History 触发值、最小回收量与近期尾窗随水位联动；修改只影响新会话。",
			"autoCompact.inputLabel": "Auto Compact 阈值（%）",
			"autoCompact.sliderLabel": "Auto Compact 阈值滑杆",
			"autoCompact.quick": "快捷值",
			"autoCompact.riskLow": "低于推荐范围：更早触发会增加摘要调用与前缀重建。",
			"autoCompact.riskHigh": "高于推荐范围：上下文容量为请求与输出共享，过晚触发会减少单次大输出、推理与工具 schema 的余量。",
			"autoCompact.invalid": "Auto Compact 阈值必须是 50–90 之间的整数。",
			"autoCompact.save": "保存 Auto Compact 阈值",
			"autoCompact.summaryHint": "Auto Compact 阈值：{percent}%。可在设置中修改。",
			"codeSkeleton.title": "代码骨架压缩（备选）",
			"codeSkeleton.description": "正交开关：独立于上方 Profile。开启后，首次曝光的超大源码类工具结果会先尝试保留导入与声明的骨架（省略函数体并保留错误行），失败时自动回退到原头部裁剪；需要精确 tokenizer，修改只影响新会话。",
			"codeSkeleton.enabled": "代码骨架压缩",
			"codeSkeleton.enabled.on": "开",
			"codeSkeleton.enabled.off": "关（默认）",
			"sediment.title": "轮尾沉降（实验）",
			"sediment.description": "开启后，每个正常收尾的回合结束时，该轮的工具调用区间会被一张沉降卡（错误原文逐字摘录 + 文件清单/代码骨架 + 省略统计）持久替换，压低窗口占用、推迟官方大压缩。注意：被替换的原消息将从对话视图撤出（原文仍在会话日志，可按卡片里的序号用回捞工具找回）；仅对新观察会话生效。",
			"sediment.enabled": "轮尾沉降",
			"sediment.enabled.on": "开",
			"sediment.enabled.off": "关（默认）",
			"monitor.fab.title": "压缩监控",
			"monitor.panel.title": "压缩监控",
			"monitor.panel.net": "会话干净节省 Δ",
			"monitor.panel.gross": "会话毛节省 Δ",
			"monitor.panel.offsets": "召回重查抵消 Δ",
			"monitor.panel.totalNet": "总净节省(全部会话)",
			"monitor.panel.totalGross": "总毛节省(全部会话)",
			"monitor.panel.totalOffsets": "总抵消(全部会话)",
			"monitor.panel.compositionBackfill": "回填估算",
			"monitor.panel.cumulative": "累计(按 N 次 call)",
			"monitor.panel.money": "省钱估计",
			"monitor.panel.composition": "怎么省的(按压缩路径)",
			"monitor.panel.compositionScope": "最近压缩会话",
			"monitor.panel.context": "上下文占用",
			"monitor.panel.suggest": "上下文占用已达 {pct}%——临近灾难性遗忘区，建议压缩或裁剪历史",
			"monitor.panel.cacheHit": "缓存命中率",
			"monitor.panel.cost": "成本（实际 / 省估）",
			"monitor.panel.sedimentCuts": "沉降刀数",
			"monitor.panel.sedimentConservative": "沉降：保守模式（净节省负反馈）",
			"monitor.panel.stale": "快照不可达——显示上次数据",
			"monitorPanel.title": "压缩监控悬浮面板",
			"monitorPanel.description": "开启后，输入区旁出现可拖拽的悬浮球，点开即监控当前压缩状态：净节省（精确口径）、缓存命中率、成本估算、回合末意图摘要门控与最近抵消；面板内可临时覆盖当前会话的意图摘要开关。统计经 SQLite 持久化，跨宿主重启保留。",
			"monitorPanel.enabled": "悬浮面板",
			"monitorPanel.enabled.on": "开",
			"monitorPanel.enabled.off": "关（默认）",
			"custom.title": "Custom 策略",
			"custom.settingsHint": "具体参数请前往“设置 > 上下文压缩选择器”中编辑。",
			"custom.sessionScope": "保存后的修改会在当前压缩运行时随后首次观察某个 Session 时生效；已被该运行时观察的 Session 继续使用其冻结策略。",
			"custom.measurement": "首选 DeepSeek 精确 tokenizer；不可用时回退到带校准的 tokenizer estimate，绝不使用 chars/4。缓存归因仍未知。",
			"custom.unit": "规范单位",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "上下文百分比",
			"custom.enabled": "是否启用",
			"custom.enabled.on": "开",
			"custom.enabled.off": "关",
			"custom.fresh.enabled": "启用 Fresh",
			"custom.fresh.trigger": "Fresh 触发值",
			"custom.fresh.target": "Fresh 目标值",
			"custom.aggregate.enabled": "启用 Aggregate",
			"custom.aggregate.trigger": "Aggregate 触发值",
			"custom.aggregate.target": "Aggregate 目标值",
			"custom.history.enabled": "启用 History",
			"custom.history.trigger": "History 触发值",
			"custom.history.keepRecentToolCalls": "保护近期工具调用数",
			"custom.history.keepRecentTokens": "保护近期工具结果尾窗",
			"custom.history.minReclaim": "最小回收量",
			"custom.prefixPolicy": "已发送前缀策略",
			"custom.prefixPolicy.preserve": "仅在容量压力时改写",
			"custom.prefixPolicy.pressureBreak": "允许常规历史老化",
			"custom.experimental": "Experimental：以下功能仅用于 Custom，不会加入标准 Profile。",
			"custom.tailTrim.enabled": "启用 TailTrim（实验）",
			"custom.tailTrim.trigger": "TailTrim 触发值",
			"custom.tailTrim.warning": "TailTrim 只在精确 tokenizer 可用时，把一个完整、已结束且非错误的纯工具组替换为可恢复引用；它与 History 共用近期工具调用数、工具结果尾窗和最小回收参数。它会改写已发送前缀，可能降低缓存命中。",
			"custom.save": "保存 Custom 策略",
			"custom.reset": "重置 Custom 策略",
			"custom.invalid": "Custom 策略参数无效。",
			"savings.title": "节省统计(本进程)",
			"savings.netExact": "净节省(精确口径)",
			"savings.netEstimated": "净节省(估算口径)",
			"savings.gross": "毛节省(压缩落盘时)",
			"savings.offsets": "负节省(压缩后再读全文的抵消)",
			"savings.empty": "尚无压缩记录——发生首次裁剪后这里会显示净节省。",
			"savings.basisExact": "精确",
			"savings.basisEstimated": "估算",
			"savings.basisNote": "口径分列不混算:精确 = DeepSeek tokenizer;估算 = chars/4。先取骨架后取全文会计负节省(净额可能为负)。",
			"savings.requests": "请求轮次",
			"savings.cacheHit": "缓存命中率",
			"savings.actualCost": "实际成本(官方牌价)",
			"savings.savedMoney": "估算节省金额(按输入价)",
			"savings.perSession": "会话",
			"savings.focus": "聚焦",
			"savings.degraded": "持久化降级——统计仅内存",
			"savings.persisted": "已持久化",
			"savings.pageNext": "下一页",
			"savings.pagePrev": "上一页",
			"savings.sessions": "会话账本",
			"savings.money": "省钱估计(缓存分权)",
			"savings.cumulative": "累计(按 N 次 call)",
			"statusHeader.title": "当前状态",
			"statusHeader.profile": "生效档位",
			"statusHeader.threshold": "触发水位",
			"statusHeader.netSaved": "净节省",
			"statusHeader.mode": "轮尾沉降",
			"statusHeader.routePending": "待配端点",
			"sediment.mode": "模式",
			"sediment.mechanical": "机械",
			"sediment.llmFirst": "LLM 优先",
			"sediment.modeNeedsRoute": "已选「LLM 优先」，但折叠路由没有端点——每回合不会调用模型。",
			"sediment.goRouting": "去「路由与费用」配端点",
			"group.profiles": "档位",
			"group.threshold": "触发水位",
			"group.capabilities": "能力开关",
			"group.routing": "路由与费用",
			"group.advanced": "高级",
			"group.collapse": "收起",
			"group.expand": "展开",
			"group.takeover": "全量压缩接管",
			"takeover.title": "全量压缩接管：触发带 / 保留边界",
			"takeover.description": "接管宿主系统全量压缩：窗口 ≥ 400k 时按绝对带触发（承压带先省、强制带保命），尾部逐字保留到设置的 token 数并吸附到自然断点。关闭时逐字沿用宿主行为。",
			"takeover.digestLabel": "逐轮 digest（总开关）",
			"takeover.digestHint": "关闭时压缩行完全等于宿主行；只有打开才把行换成插件引擎（需重启）。",
			"takeover.switchLabel": "接管全量压缩",
			"takeover.dangerConfirm": "接管后，压缩的触发点与保留边界都由本插件决定，不再是宿主的 80% 比例。确认开启？",
			"takeover.switchHint": "关 = 立即回宿主（零成本回滚）；开 = 触发带即时生效，行配置需重启。",
			"takeover.triggerLabel": "承压带（tokens）",
			"takeover.urgentLabel": "强制带（tokens）",
			"takeover.upgradeLabel": "允许抬到 500k",
			"takeover.upgradeDanger": "非常规：只有确认窗口远大于 400k 才用；未勾选时强制带 > 400000 会被拒。",
			"takeover.upgradeRequired": "强制带超过 400000 必须先勾选「允许抬到 500k」",
			"takeover.urgentAboveTrigger": "强制带必须大于承压带",
			"takeover.retainLabel": "尾部逐字保留（tokens）",
			"takeover.headroomLabel": "单次输出预留（tokens）",
			"takeover.ratioLabel": "比例阈值（%）",
			"takeover.ratioFollow": "留空 = 跟随 Auto Compact 滑块",
			"takeover.snapLabel": "保留边界吸附",
			"takeover.snap.natural": "自然断点（推荐）",
			"takeover.snap.round": "整轮起点",
			"takeover.snap.off": "不吸附",
			"takeover.coverageLabel": "承压带要求 digest 覆盖",
			"takeover.coverageHint": "覆盖不足就等，到强制带才走贵路径（省钱）；强制带不受此限。",
			"takeover.throttleLabel": "强制压缩最小间隔（ms）",
			"takeover.maxPerTurnLabel": "每 turn 最多压缩次数",
			"takeover.restartHint": "比例阈值与单次输出预留写进组合行，改动需重启；触发带与保留边界即时生效。",
			"takeover.notSidecar": "这不是边车：它替换宿主的压缩引擎入口。想退回宿主，关掉「接管全量压缩」即可。",
			"profileGroup.main": "主力档位",
			"profileGroup.advanced": "成本优化",
			"profileGroup.experimental": "实验与对照",
			"capabilities.title": "能力开关矩阵",
			"capabilities.capability": "能力",
			"capabilities.impact": "影响",
			"capabilities.state": "状态",
			"capabilities.locked": "需切到「TokenPilot 启发」档位",
			"capabilities.on": "开",
			"capabilities.off": "关",
			"capabilities.cardMergeKnobs": "只读：最多 {maxCards} 张 / 最小 {minTokens} tok / 回本 {breakEven} 轮",
			"capabilities.code-skeleton": "代码骨架",
			"capabilities.code-skeleton.impact": "大段代码保留结构骨架而非全文",
			"capabilities.code-skeleton.hint": "独立开关，默认开；与档位无关。",
			"capabilities.sediment": "轮尾沉降",
			"capabilities.sediment.impact": "整个回合压成一张沉降卡",
			"capabilities.sediment.hint": "模式可选机械（零 LLM）或 LLM 优先（先调模型，失败退机械）。",
			"capabilities.forward": "进度板前瞻",
			"capabilities.forward.impact": "压缩时参考进度表的「接下来要做什么」",
			"capabilities.forward.hint": "需装 dsh-progress-union 且该会话进度板已开启；未装时此开关无效果。关闭后既不读板，卡片也不出「后续任务」段。",
			"capabilities.forward.note": "需 dsh-progress-union 活板",
			"capabilities.monitor-panel": "监控面板",
			"capabilities.monitor-panel.impact": "显示浮窗，不改变压缩行为",
			"capabilities.monitor-panel.hint": "只影响可见性。",
			"capabilities.dedupe": "去重指针",
			"capabilities.dedupe.impact": "重复工具结果改写成指针",
			"capabilities.dedupe.hint": "仅在「TokenPilot 启发」档位生效。",
			"capabilities.summary-locator": "摘要定位",
			"capabilities.summary-locator.impact": "为摘要补上原文定位",
			"capabilities.summary-locator.hint": "仅在「TokenPilot 启发」档位生效。",
			"capabilities.prefix-stabilizer": "前缀稳定",
			"capabilities.prefix-stabilizer.impact": "减少前缀抖动带来的缓存失效",
			"capabilities.prefix-stabilizer.hint": "仅在「TokenPilot 启发」档位生效。",
			"capabilities.read-state": "读取状态",
			"capabilities.read-state.impact": "压缩读取类结果的重复回读",
			"capabilities.read-state.hint": "仅在「TokenPilot 启发」档位生效。",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "合并相邻小卡片（实验性）",
			"capabilities.card-merge.hint": "只读展示三个阈值。",
			"routing.title": "路由与费用",
			"routing.description": "所有可能产生模型调用的路径都在这里；没配端点就不会花钱。",
			"routing.foldRoute": "沉降叙事路由",
			"routing.estimatorRoute": "估计器路由",
			"routing.estimatorNote": "仅「TokenPilot 启发」档位使用",
			"routing.costNote": "宿主模型路由与对话共用 provider/model：每落一次沉降就多一次调用费用。",
			"routing.foldMissing": "沉降已设为「LLM 优先」但折叠路由为空：运行时按未配置降级为机械（零调用）。",
			"autoCompact.effective": "生效值",
			"custom.resetConfirm": "确定重置自定义策略？",
			"intentRetired.title": "回合末意图摘要已退役",
			"intentRetired.description": "该能力已并入轮尾沉降。原先开启的用户已自动迁移到「LLM 优先」；迁移只迁开关、不复制端点（零调用即零成本的安全落点）。",
			"intentRetired.goRouting": "去「路由与费用」配端点",
			"intentRetired.dismiss": "知道了",
			"group.lean": "lean 等效层（节省档）",
			"lean.title": "lean 等效层：阈值 / 工具面 / 提示词",
			"lean.description": "不加一句提示词、不强制 PTC：本层只用宿主已有的三个机制——更早的比例阈值、工具面裁剪、以及把自己那两段引导归零。",
			"lean.surfaceLabel": "生效范围",
			"lean.surface.auto": "auto（节省档）",
			"lean.surface.on": "强制开",
			"lean.surface.off": "强制关",
			"lean.surfaceHint": "auto = 仅在「节省」档生效；on/off 强制。lean 生效时接管块四的 350k/400k 触发带，两者互斥。",
			"lean.ratioLabel": "压缩阈值比例",
			"lean.promptFreeLabel": "提示词归零",
			"lean.promptFreeHint": "不注册本插件的两段常驻引导，工具描述也不再拼接 PTC 说明（工具本身仍可用）。",
			"lean.immediateLabel": "阈值即时生效",
			"lean.immediateHint": "关（默认）= 阈值写进行 config，与 lean-v3 同形、需重启；开 = 运行期覆盖，立即生效。",
			"lean.noPtcLabel": "不强制 PTC",
			"lean.noPtcHint": "从不调用 presentAs：部署本身是 PTC 时保持宿主选择，不改呈现。",
			"lean.denyLabel": "工具面裁剪名单",
			"lean.denyHint": "只裁继承层（全局/祖先层）的工具；agent 自身层注册的名字裁不掉，下面会标「裁不掉」。未知名字跳过并告警。",
			"lean.restartHint": "生效时机：阈值走行 config，需重启；工具面与提示词在下一次装配即时生效。",
			"group.segment": "断点预压缩（缓存 / 落卡）",
			"segment.title": "断点预压缩：预计算 / 落卡时机 / 缓存上界",
			"segment.description": "断点一出现就在后台把该段压成卡片（只计算、不写入），到落卡时机才替换。三个开销闸都在这里：缓存条数、单段最小体量、每轮最多落几张。",
			"segment.precomputeLabel": "启用预计算（总开关）",
			"segment.precomputeHint": "关掉后整条管线不运行，其余字段都不生效。",
			"segment.applyAtLabel": "落卡时机",
			"segment.applyAt.turn-end": "轮末（默认，整轮卡）",
			"segment.applyAt.pre-step": "下一步之前（提前替换）",
			"segment.applyAt.off": "不落卡（只预计算）",
			"segment.applyAtHint": "只有 pre-step 档会真正提前替换上下文；turn-end 只在轮末记账。",
			"segment.minTokensLabel": "可压单元最小体量（token）",
			"segment.maxPerTurnLabel": "每轮最多落几张",
			"segment.ttlLabel": "缓存存活期（毫秒）",
			"segment.cacheMaxLabel": "每会话缓存条数上限",
			"segment.diskCacheLabel": "把草稿落到磁盘",
			"segment.diskCacheHint": "重启后可复用；过期或损坏的行按无效处理。",
			"segment.gateLabel": "缓存代价闸",
			"segment.gate.strict": "strict（仅 pre-step 档生效）",
			"segment.gate.off": "off（不设闸）",
			"segment.gateHint": "strict 只在 pre-step 档生效：命中缓存也必须便宜才替换。",
			"segment.restartHint": "生效时机：容器开关与阈值下一次装配即时生效；已写入的行 config 需重启。",
			"segment.notSidecar": "这不是边车：预计算复用宿主的压缩引擎，落卡走同一条事务。",
			"lean.notSidecar": "这不是边车：它复用宿主的压缩引擎与工具注册，只是在节省档把固定开销归零。",
			"lean.masked": "已裁",
			"lean.unmaskable": "裁不掉（agent 层或保留名）",
			"lean.unknown": "未知（已跳过）",
			"lean.pending": "未应用",
			"lean.maskUnavailable": "读回不可用（本会话尚未裁剪）"
		};
		/** English copy matching every simplified Chinese selector key. */
		const en = {
			"nav": "Context compression selector",
			"settings.title": "Context compression selector",
			"settings.description": "Choose a compression profile for the current session and configure the parameters it provides.",
			"label": "Context compression",
			"status.loading": "Loading",
			"status.unavailable": "Unavailable",
			"status.presetUnavailable": "This session’s preset does not provide context compression, or availability is not yet confirmed.",
			"status.minimalUnavailable": "Minimal mode does not load context compression for this session. The selector is effectively off and Harness native behavior remains. Switch to Standard, PTC / Coding, Creative, or a capable custom preset to configure it.",
			"status.saveFailed": "Save failed. Try again.",
			"llm.title": "LLM usage for compression",
			"llm.recommend": "Compression, turn-tail folding and the estimator are on-demand LLM calls only: with them off or unconfigured, no LLM is called at all (zero cost). Prefer an explicit local/LAN self-hosted OpenAI-compatible endpoint (Ollama, LM Studio, self-hosted llama.cpp, vLLM, SGLang, Strata, Ninfer, …); once set, it never follows the host. The host model shares provider/model with the conversation, so every trim adds cost on a premium API — not recommended as a default.",
			"llm.status": "Estimator: {estimator} · Turn-tail fold: {fold}",
			"llm.route.off": "not configured (rule-only / mechanical card, no LLM calls)",
			"llm.route.host": "host model {route} (shares provider/model with the conversation; each trim adds cost on a premium API)",
			"llm.route.direct": "direct endpoint {route} (local recommended)",
			"llm.hostWarning": "⚠ A channel is still on the host model: it shares one provider/model with the conversation, so every trim/fold adds cost on a premium API. Switch it to a local direct endpoint.",
			"llm.foldHint": "The two fold tiers come from deployment config: sediment.foldMode: direct with foldBaseUrl + foldStrata* (≤2K input) and foldLocal35* (2–8K input).",
			"estimator.hostWarning": "Host channel shares provider/model with the conversation: estimator calls spend conversation tokens and money. Prefer a local direct endpoint.",
			"pricing.disclosure": "DeepSeek official prices checked 2026-08-25. Peak Mon–Fri 09:00–12:00 and 14:00–18:00 Asia/Shanghai; otherwise off-peak. Cross-boundary requests use a cost range.",
			"profile.balanced": "Balanced",
			"profile.cache-strict": "Cache Strict (prefix protection)",
			"profile.savings": "Savings",
			"profile.adaptive": "Adaptive (conservative cost)",
			"profile.tokenpilot-inspired": "TokenPilot-inspired",
			"profile.ptc": "PTC / Code-mode (absolute)",
			"detail.ptc": "Window-independent absolute watermarks for code-mode and many-small-result sessions; history aging starts once live results cross the threshold, and the thresholds stay independently editable",
			"estimator.title": "Estimator (optional)",
			"estimator.description": "A small auxiliary model zero-shots whether old file reads are still likely referenced, advisory-only for history aging; unconfigured or failing endpoints fall back to rule-only behavior.",
			"estimator.mode": "Channel",
			"estimator.mode.off": "Off (rule-only)",
			"estimator.mode.host": "Host model (reuse configured providers)",
			"estimator.mode.direct": "Direct OpenAI-compatible endpoint",
			"estimator.inactive": "The estimator ships only with the TokenPilot-inspired profile: that profile’s preset options (dedupe pointers, summary locators, read-state semantics, and the estimator channel) are never merged into another profile, so the current profile “{profile}” has no estimator channel to configure. Select TokenPilot-inspired and this section gains a Channel choice — reuse configured providers (host model) or a direct OpenAI-compatible endpoint.",
			"estimator.provider": "Provider",
			"estimator.provider.placeholder": "Empty follows the session default model; pick from the dropdown or type a custom id",
			"estimator.model.placeholder": "Empty follows the session default model; pick from the dropdown or type a custom id",
			"estimator.hostReuse": "The host channel reuses the providers and credentials you already configured in DSH, so no API key is needed — and none is accepted here.",
			"estimator.hostRoute": "Effective route: {route}.",
			"estimator.hostUnresolved": "not determined yet (choose a default model in DSH settings, or name a provider and model here)",
			"estimator.baseUrl": "Endpoint base URL (/v1)",
			"estimator.model": "Model",
			"estimator.apiKey": "API key (write-only, never echoed)",
			"estimator.apiKey.placeholder": "Type the endpoint key; blur to save",
			"estimator.apiKey.set": "Set · type a new value to overwrite",
			"estimator.apiKey.clear": "Clear",
			"estimator.apiKey.overwrite": "A secret is stored; type a new value and blur to overwrite it.",
			"detail.tokenpilot-inspired": "Layered on Balanced: dedupe pointers, recovery exemption, summary locators, prefix stabilization, and read-state semantics; the estimator needs an endpoint configured separately",
			"profile.custom": "Custom / Experimental",
			"profile.native": "Native baseline",
			"profile.off": "Plugin off",
			"profile.current": "Current profile",
			"detail.balanced": "Reduce fresh tool results deterministically; age old results at high watermarks",
			"detail.cache-strict": "Age sent history only under confirmed capacity pressure; provider cache hits remain best-effort",
			"detail.savings": "Use smaller targets and age old tool results earlier; does not guarantee a cheaper request",
			"detail.adaptive": "Use Balanced Fresh/Aggregate; age history only when adjacent official usage and current official prices prove a clear saving",
			"detail.custom": "Choose implemented stages and measured thresholds for new sessions",
			"detail.native": "Use only the Harness native head/tail pruner",
			"detail.off": "Disable the deterministic selector; native auto-compact remains separately configured",
			"profile.flash-tuned": "Flash-tuned mode",
			"detail.flash-tuned": "Aggressive profile optimized for DeepSeek V4.1 Flash: low triggers, small targets, skeleton on, netGain 800",
			"autoCompact.title": "Auto Compact trigger level",
			"autoCompact.description": "Model-driven Auto Compact triggers once request usage crosses this level. Standard-profile History triggers, minimum reclaim, and the recent tail follow the level; changes affect new sessions only.",
			"autoCompact.inputLabel": "Auto Compact threshold (%)",
			"autoCompact.sliderLabel": "Auto Compact threshold slider",
			"autoCompact.quick": "Quick values",
			"autoCompact.riskLow": "Below the recommended band: triggering earlier increases summarization calls and prefix rebuilds.",
			"autoCompact.riskHigh": "Above the recommended band: context capacity is shared by requests and output, so triggering later reduces headroom for single large outputs, reasoning, and tool schemas.",
			"autoCompact.invalid": "The Auto Compact threshold must be an integer between 50 and 90.",
			"autoCompact.save": "Save Auto Compact threshold",
			"autoCompact.summaryHint": "Auto Compact threshold: {percent}%. Change it in Settings.",
			"codeSkeleton.title": "Code skeleton compression (opt-in)",
			"codeSkeleton.description": "Orthogonal switch, independent of the profiles above. When enabled, an oversized fresh source-code tool result first tries a skeleton that keeps imports and declarations (bodies elided, error lines kept) and falls back to the original head pruning on failure. Requires the exact tokenizer; changes affect new sessions only.",
			"codeSkeleton.enabled": "Code skeleton compression",
			"codeSkeleton.enabled.on": "On",
			"codeSkeleton.enabled.off": "Off (default)",
			"sediment.title": "Turn-tail sedimentation (experimental)",
			"sediment.description": "When on, each completed turn replaces its tool-call span with one durable sediment card (verbatim error lines + file manifests / code skeletons + omission stats), shrinking the live window and deferring the official compaction. Note: replaced messages leave the transcript view (originals stay in the session log and can be retrieved by the card's sequence numbers); applies to newly observed sessions only.",
			"sediment.enabled": "Turn-tail sedimentation",
			"sediment.enabled.on": "On",
			"sediment.enabled.off": "Off (default)",
			"monitor.fab.title": "Compression monitor",
			"monitor.panel.title": "Compression monitor",
			"monitor.panel.net": "Net Δ",
			"monitor.panel.gross": "Gross Δ",
			"monitor.panel.offsets": "Recall-recheck Δ",
			"monitor.panel.totalNet": "Total net (all sessions)",
			"monitor.panel.totalGross": "Total gross (all sessions)",
			"monitor.panel.totalOffsets": "Total offsets (all sessions)",
			"monitor.panel.compositionBackfill": "backfill est.",
			"monitor.panel.cumulative": "Cumulative (by N calls)",
			"monitor.panel.money": "Money estimate",
			"monitor.panel.composition": "How it saves (by path)",
			"monitor.panel.compositionScope": "Latest compressed session",
			"monitor.panel.context": "Context occupancy",
			"monitor.panel.suggest": "Context occupancy reached {pct}% — nearing the catastrophic-forgetting zone; consider compressing or trimming history",
			"monitor.panel.cacheHit": "Cache hit rate",
			"monitor.panel.cost": "Cost (actual / saved est.)",
			"monitor.panel.sedimentCuts": "Sediment cuts",
			"monitor.panel.sedimentConservative": "Sediment: conservative mode (net-savings feedback)",
			"monitor.panel.stale": "Snapshot unreachable — showing last data",
			"monitorPanel.title": "Compression monitor panel",
			"monitorPanel.description": "When on, a draggable floating bubble appears next to the input area — open it to watch live compression state: net savings (exact basis), cache hit rate, cost estimate, the turn-tail intent-summary gate and recent offsets. The panel can temporarily override the current session's intent-summary switch. Stats persist in SQLite and survive host restarts.",
			"monitorPanel.enabled": "Monitor panel",
			"monitorPanel.enabled.on": "On",
			"monitorPanel.enabled.off": "Off (default)",
			"custom.title": "Custom policy",
			"custom.settingsHint": "Edit detailed parameters in Settings > Context compression selector.",
			"custom.sessionScope": "Saved changes apply when the current compression runtime next observes a Session for the first time. A Session already observed by that runtime keeps its frozen policy.",
			"custom.measurement": "Exact DeepSeek tokenizer first; tokenizer estimate with calibration fallback. Never chars/4. Cache attribution remains unknown.",
			"custom.unit": "Canonical unit",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "Context percent",
			"custom.enabled": "Enabled",
			"custom.enabled.on": "On",
			"custom.enabled.off": "Off",
			"custom.fresh.enabled": "Enable Fresh",
			"custom.fresh.trigger": "Fresh trigger",
			"custom.fresh.target": "Fresh target",
			"custom.aggregate.enabled": "Enable Aggregate",
			"custom.aggregate.trigger": "Aggregate trigger",
			"custom.aggregate.target": "Aggregate target",
			"custom.history.enabled": "Enable History",
			"custom.history.trigger": "History trigger",
			"custom.history.keepRecentToolCalls": "Protected recent tool calls",
			"custom.history.keepRecentTokens": "Protected recent tool-result tail",
			"custom.history.minReclaim": "Minimum reclaim",
			"custom.prefixPolicy": "Sent-prefix policy",
			"custom.prefixPolicy.preserve": "Preserve until capacity pressure",
			"custom.prefixPolicy.pressureBreak": "Allow routine history aging",
			"custom.experimental": "Experimental: these controls are Custom-only and never added to standard profiles.",
			"custom.tailTrim.enabled": "Enable TailTrim (experimental)",
			"custom.tailTrim.trigger": "TailTrim trigger",
			"custom.tailTrim.warning": "TailTrim requires the exact tokenizer and replaces at most one complete, finished, non-error tool-only group with a recoverable reference. It shares Protected recent tool calls, Protected recent tool-result tail, and Minimum reclaim with History. It rewrites a sent prefix and may reduce cache hits.",
			"custom.save": "Save Custom policy",
			"custom.reset": "Reset Custom policy",
			"custom.invalid": "Custom policy values are invalid.",
			"savings.title": "Savings (this process)",
			"savings.netExact": "Net saved (exact basis)",
			"savings.netEstimated": "Net saved (estimated basis)",
			"savings.gross": "Gross saved (at publish time)",
			"savings.offsets": "Offsets (compressed content re-read in full)",
			"savings.empty": "No compression yet — net savings appear after the first reduction lands.",
			"savings.basisExact": "exact",
			"savings.basisEstimated": "estimated",
			"savings.basisNote": "Bases are reported separately, never merged: exact = DeepSeek tokenizer; estimated = chars/4. A skeleton followed by a full read counts as negative savings (net can go below zero).",
			"savings.requests": "Requests",
			"savings.cacheHit": "Cache hit rate",
			"savings.actualCost": "Actual cost (official prices)",
			"savings.savedMoney": "Estimated saved cost (input price)",
			"savings.perSession": "Session",
			"savings.focus": "focus",
			"savings.degraded": "Persistence degraded — stats are in-memory only",
			"savings.persisted": "Persisted",
			"savings.pageNext": "Next",
			"savings.pagePrev": "Prev",
			"savings.sessions": "Session ledger",
			"savings.money": "Money saved (cache-weighted)",
			"savings.cumulative": "Cumulative (across N calls)",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Full-compaction takeover",
			"takeover.title": "Full-compaction takeover: bands and retain boundary",
			"takeover.description": "Take over the Host's global compaction: with a window of 400k or more, compaction follows the absolute bands (the pressure band economises first, the forced band keeps the session alive) and the tail is kept verbatim up to the configured token count, snapped to a natural breakpoint. Off means the Host behaviour, verbatim.",
			"takeover.digestLabel": "Per-turn digest (master switch)",
			"takeover.digestHint": "Off keeps the row byte-identical to the Host's; only ON swaps the row for this plugin's engine (requires a restart).",
			"takeover.switchLabel": "Take over full compaction",
			"takeover.dangerConfirm": "The trigger point and the retain boundary become this plugin's decision instead of the Host's 80% ratio. Turn it on?",
			"takeover.switchHint": "Off returns to the Host immediately (zero-cost rollback); on applies the bands at once, the row config after a restart.",
			"takeover.triggerLabel": "Pressure band (tokens)",
			"takeover.urgentLabel": "Forced band (tokens)",
			"takeover.upgradeLabel": "Allow raising to 500k",
			"takeover.upgradeDanger": "Unusual: only for windows confirmed far above 400k; without this bit an urgent band above 400000 is rejected.",
			"takeover.upgradeRequired": "A forced band above 400000 requires \"Allow raising to 500k\" first",
			"takeover.urgentAboveTrigger": "The forced band must be greater than the pressure band",
			"takeover.retainLabel": "Verbatim tail kept (tokens)",
			"takeover.headroomLabel": "Single-output headroom (tokens)",
			"takeover.ratioLabel": "Ratio threshold (%)",
			"takeover.ratioFollow": "Empty = follow the Auto Compact slider",
			"takeover.snapLabel": "Retain boundary snap",
			"takeover.snap.natural": "Natural breakpoint (recommended)",
			"takeover.snap.round": "Whole turn start",
			"takeover.snap.off": "No snap",
			"takeover.coverageLabel": "Pressure band requires digest coverage",
			"takeover.coverageHint": "Below coverage it waits and takes the expensive path only in the forced band (cheaper); the forced band ignores this.",
			"takeover.throttleLabel": "Minimum gap between forced compactions (ms)",
			"takeover.maxPerTurnLabel": "Compactions per turn (max)",
			"takeover.restartHint": "The ratio threshold and the headroom are written into the composition row and need a restart; bands and the retain boundary apply immediately.",
			"takeover.notSidecar": "This is not a sidecar: it replaces the Host's compaction engine entry. Turn the takeover off to go back.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "lean equivalent tier (savings)",
			"lean.title": "lean tier: threshold / tool surface / prompts",
			"lean.description": "No added prompt, no forced PTC: this tier only uses mechanisms the Host already exposes — an earlier ratio threshold, tool-surface trimming, and zeroing this plugin's own two guidance sections.",
			"lean.surfaceLabel": "Applies to",
			"lean.surface.auto": "auto (savings profile)",
			"lean.surface.on": "force on",
			"lean.surface.off": "force off",
			"lean.surfaceHint": "auto = only on the Savings profile; on/off force it. While lean is active it replaces the takeover 350k/400k bands — the two are mutually exclusive.",
			"lean.ratioLabel": "Compact ratio",
			"lean.promptFreeLabel": "Prompt-free",
			"lean.promptFreeHint": "Registers neither of this plugin's two standing sections and drops the PTC note from the descriptions (the tools stay callable).",
			"lean.immediateLabel": "Threshold takes effect immediately",
			"lean.immediateHint": "Off (default) writes the threshold into the row config, exactly like lean-v3, and needs a restart; on overrides at runtime.",
			"lean.noPtcLabel": "Never force PTC",
			"lean.noPtcHint": "Never calls presentAs: a PTC deployment keeps its own presentation.",
			"lean.denyLabel": "Tool-surface deny list",
			"lean.denyHint": "Only inherited-layer (global/ancestor) tools can be masked; a name registered in the agent's own scope is reported as unmaskable below. Unknown names are skipped with a warning.",
			"lean.restartHint": "Timing: the threshold lives in row config (restart); the tool mask and prompts apply on the next assembly.",
			"group.segment": "Breakpoint pre-condensation (cache / landing)",
			"segment.title": "Breakpoint pre-condensation: precompute / landing / cache bounds",
			"segment.description": "As soon as a breakpoint appears, the span is condensed into a card in the background (compute only, no write); the replacement happens only at the landing moment. Every cost bound lives here: cache entries, minimum span size, and cards per turn.",
			"segment.precomputeLabel": "Enable precompute (master switch)",
			"segment.precomputeHint": "Off means the whole pipeline does not run and every other field is inert.",
			"segment.applyAtLabel": "Landing moment",
			"segment.applyAt.turn-end": "Turn end (default, whole-turn card)",
			"segment.applyAt.pre-step": "Before the next step (early replacement)",
			"segment.applyAt.off": "No landing (precompute only)",
			"segment.applyAtHint": "Only pre-step really replaces the context early; turn-end only books it at turn end.",
			"segment.minTokensLabel": "Minimum compactable span (tokens)",
			"segment.maxPerTurnLabel": "Cards per turn (max)",
			"segment.ttlLabel": "Cache lifetime (ms)",
			"segment.cacheMaxLabel": "Cached entries per session (max)",
			"segment.diskCacheLabel": "Mirror drafts to disk",
			"segment.diskCacheHint": "Reusable after a restart; expired or corrupt rows are ignored.",
			"segment.gateLabel": "Cache cost gate",
			"segment.gate.strict": "strict (pre-step only)",
			"segment.gate.off": "off (no gate)",
			"segment.gateHint": "strict applies only on the pre-step tier: a cache hit still has to be cheap to replace.",
			"segment.restartHint": "Timing: the container switch and thresholds apply on the next assembly; a written row config needs a restart.",
			"segment.notSidecar": "This is not a sidecar: precompute reuses the Host compaction engine and lands through the same transaction.",
			"lean.notSidecar": "This is not a sidecar: it reuses the Host's compaction engine and tool registry, and only zeroes fixed cost on the savings tier.",
			"lean.masked": "trimmed",
			"lean.unmaskable": "cannot be trimmed (agent scope or reserved)",
			"lean.unknown": "unknown (skipped)",
			"lean.pending": "not applied",
			"lean.maskUnavailable": "no read-back yet (nothing masked this session)"
		};
		//#endregion
		//#region src/client/locales/de.ts
		/** German copy matching every simplified Chinese selector key. */
		const de = {
			"nav": "Kontextkomprimierung wählen",
			"settings.title": "Kontextkomprimierung wählen",
			"settings.description": "Wählen Sie ein Komprimierungsprofil für die aktuelle Sitzung und konfigurieren Sie dessen Parameter.",
			"label": "Kontextkomprimierung",
			"status.loading": "Wird geladen",
			"status.unavailable": "Nicht verfügbar",
			"status.presetUnavailable": "Das Preset dieser Sitzung bietet keine Kontextkomprimierung, oder die Verfügbarkeit ist noch nicht bestätigt.",
			"status.minimalUnavailable": "Der Minimalmodus lädt für diese Sitzung keine Kontextkomprimierung. Die Auswahl ist aus und das native Harness-Verhalten gilt. Wechseln Sie zu Standard, PTC / Coding, Kreativ oder zu einem kompatiblen eigenen Preset, um sie zu konfigurieren.",
			"status.saveFailed": "Speichern fehlgeschlagen. Bitte erneut versuchen.",
			"pricing.disclosure": "Offizielle DeepSeek-Preise, geprüft am 2026-08-25. Spitzenzeiten Mo–Fr 09:00–12:00 und 14:00–18:00 (Asia/Shanghai), sonst Nebenzeiten. Anfragen über eine Grenze hinweg verwenden eine Kostenspanne.",
			"profile.balanced": "Ausbalanciert",
			"profile.cache-strict": "Cache Strict (Präfixschutz)",
			"profile.savings": "Sparen",
			"profile.adaptive": "Adaptiv (kostenbewusst)",
			"profile.tokenpilot-inspired": "TokenPilot-inspiriert",
			"profile.ptc": "PTC / Codemodus (absolut)",
			"detail.ptc": "Fensterunabhängige absolute Wasserstände für den Codemodus und Sitzungen mit vielen kleinen Ergebnissen; die Historienalterung startet, sobald der Umfang die Schwelle überschreitet, Schwellen separat editierbar",
			"estimator.title": "Schätzer (optional)",
			"estimator.description": "Ein kleines Hilfsmodell schätzt ohne Beispiele, ob alte Datei-Lesevorgänge wahrscheinlich noch referenziert werden; nur beratend für das Altern des Verlaufs. Ohne Konfiguration oder bei Fehlern greift reines Regelverhalten.",
			"estimator.mode": "Kanal",
			"estimator.mode.off": "Aus (nur Regeln)",
			"estimator.mode.host": "Host-Modell (nutzt konfigurierte Anbieter)",
			"estimator.mode.direct": "Direkter OpenAI-kompatibler Endpunkt",
			"estimator.inactive": "Der Schätzer gehört nur zum Profil „TokenPilot-inspiriert“: dessen Preset-Optionen (Deduplizierungszeiger, Zusammenfassungsanker, Lesestatus-Semantik und der Schätzer-Kanal) werden nie in ein anderes Profil übernommen, daher hat das aktuelle Profil „{profile}“ keinen Schätzer-Kanal. Wählen Sie „TokenPilot-inspiriert“, dann erhält dieser Bereich eine Kanalwahl — konfigurierte Anbieter nutzen (Host-Modell) oder ein direkter OpenAI-kompatibler Endpunkt.",
			"estimator.provider": "Anbieter",
			"estimator.provider.placeholder": "Leer folgt dem Standardmodell der Sitzung; aus der Liste wählen oder eigene ID eingeben",
			"estimator.model.placeholder": "Leer folgt dem Standardmodell der Sitzung; aus der Liste wählen oder eigene ID eingeben",
			"estimator.hostReuse": "Der Host-Kanal nutzt die in DSH bereits konfigurierten Anbieter und Zugangsdaten — kein API-Schlüssel nötig, und hier wird keiner akzeptiert.",
			"estimator.hostRoute": "Aktuelle Route: {route}.",
			"estimator.hostUnresolved": "noch unbestimmt (wählen Sie ein Standardmodell in den DSH-Einstellungen oder geben Sie hier Anbieter und Modell an)",
			"estimator.baseUrl": "Basis-URL des Endpunkts (/v1)",
			"estimator.model": "Modell",
			"estimator.apiKey": "API-Schlüssel (nur schreiben, nie angezeigt)",
			"estimator.apiKey.placeholder": "Endpunkt-Schlüssel eingeben; Speichern beim Verlassen des Felds",
			"estimator.apiKey.set": "Gesetzt · neuen Wert eingeben, um ihn zu überschreiben",
			"estimator.apiKey.clear": "Löschen",
			"estimator.apiKey.overwrite": "Ein Geheimnis ist gespeichert; neuen Wert eingeben und das Feld verlassen, um ihn zu überschreiben.",
			"detail.tokenpilot-inspired": "Auf Ausbalanciert aufsetzend: Deduplizierungszeiger, Wiederherstellungs-Freistellung, Zusammenfassungsanker, Präfixstabilisierung und Lesestatus-Semantik; der Schätzer braucht einen separat konfigurierten Endpunkt",
			"profile.custom": "Eigene / Experimentell",
			"profile.native": "Native Referenz",
			"profile.off": "Plugin aus",
			"profile.current": "Aktuelles Profil",
			"detail.balanced": "Reduziert frische Tool-Ergebnisse deterministisch; altert alte Ergebnisse bei hohem Füllstand",
			"detail.cache-strict": "Altert den gesendeten Verlauf nur bei bestätigter Kapazitätslast; Anbieter-Cache-Treffer bleiben Best-Effort",
			"detail.savings": "Nutzt kleinere Ziele und altert alte Tool-Ergebnisse früher; günstigere Anfragen sind nicht garantiert",
			"detail.adaptive": "Nutzt Fresh/Aggregate von Ausbalanciert; altert den Verlauf nur, wenn benachbarte offizielle Nutzung und aktuelle offizielle Preise eine klare Ersparnis belegen",
			"detail.custom": "Wählen Sie umgesetzte Stufen und gemessene Schwellenwerte für neue Sitzungen",
			"detail.native": "Nutzt nur die native Kopf-/Schwanz-Kürzung von Harness",
			"detail.off": "Deaktiviert die deterministische Auswahl; natives Auto-Compact bleibt separat konfiguriert",
			"autoCompact.title": "Auto-Compact-Auslöseschwelle",
			"autoCompact.description": "Das modellgetriebene Auto Compact löst aus, sobald die Anfrage-Auslastung diese Schwelle überschreitet. History-Auslöser des Standardprofils, Mindest-Freigabe und das neue Ende folgen der Schwelle; Änderungen wirken nur auf neue Sitzungen.",
			"autoCompact.inputLabel": "Auto-Compact-Schwelle (%)",
			"autoCompact.sliderLabel": "Schieberegler für die Auto-Compact-Schwelle",
			"autoCompact.quick": "Schnellwerte",
			"autoCompact.riskLow": "Unter dem empfohlenen Bereich: früheres Auslösen erhöht Zusammenfassungsaufrufe und Präfix-Neuaufbauten.",
			"autoCompact.riskHigh": "Über dem empfohlenen Bereich: die Kontextkapazität teilen sich Anfragen und Ausgabe, späteres Auslösen verkleinert den Spielraum für einzelne große Ausgaben, Reasoning und Tool-Schemata.",
			"autoCompact.invalid": "Die Auto-Compact-Schwelle muss eine ganze Zahl zwischen 50 und 90 sein.",
			"autoCompact.save": "Auto-Compact-Schwelle speichern",
			"autoCompact.summaryHint": "Auto-Compact-Schwelle: {percent} %. In den Einstellungen änderbar.",
			"codeSkeleton.title": "Code-Skelettkomprimierung (opt-in)",
			"codeSkeleton.description": "Unabhängiger Schalter, losgelöst von den Profilen oben. Aktiviert versucht ein überdimensioniertes frisches Quellcode-Tool-Ergebnis zuerst ein Skelett, das Imports und Deklarationen hält (Rümpfe ausgelassen, Fehlerzeilen behalten), und fällt bei Scheitern auf die ursprüngliche Kopf-Kürzung zurück. Erfordert den exakten Tokenizer; wirkt nur auf neue Sitzungen.",
			"codeSkeleton.enabled": "Code-Skelettkomprimierung",
			"codeSkeleton.enabled.on": "Ein",
			"codeSkeleton.enabled.off": "Aus (Standard)",
			"sediment.title": "Wendelsenkung (experimentell)",
			"sediment.description": "Wenn aktiv, ersetzt jeder abgeschlossene Turn sein Tool-Call-Fenster durch eine dauerhafte Sedimentkarte (Fehlerzeilen wörtlich + Dateilisten/Code-Skelette + Auslassungsstatistik), verkleinert das Fenstervolumen und verschiebt die offizielle Komprimierung. Hinweis: ersetzte Meldungen verschwinden aus der Transkript-Ansicht (Originale bleiben im Sitzungsprotokoll und sind über die Sequenznummern der Karte wiederholbar); gilt nur für neu beobachtete Sitzungen.",
			"sediment.enabled": "Wendelsenkung",
			"sediment.enabled.on": "Ein",
			"sediment.enabled.off": "Aus (Standard)",
			"monitor.fab.title": "Komprimierungs-Monitor",
			"monitor.panel.title": "Komprimierungs-Monitor",
			"monitor.panel.net": "Sitzung Netto Δ",
			"monitor.panel.gross": "Sitzung Brutto Δ",
			"monitor.panel.offsets": "Ausgleiche Δ",
			"monitor.panel.totalNet": "Gesamt netto (alle)",
			"monitor.panel.totalGross": "Gesamt brutto (alle)",
			"monitor.panel.totalOffsets": "Gesamt Ausgleiche (alle)",
			"monitor.panel.compositionBackfill": "Backfill-Schätzung",
			"monitor.panel.cumulative": "Kumuliert (N Calls)",
			"monitor.panel.money": "Geldschätzung",
			"monitor.panel.composition": "Einsparung nach Pfad",
			"monitor.panel.compositionScope": "Zuletzt komprimierte Sitzung",
			"monitor.panel.context": "Kontextbelegung",
			"monitor.panel.suggest": "Kontextbelegung bei {pct}% — nahe der katastrophalen Vergessenszone; Komprimieren oder Kürzen des Verlaufs empfohlen",
			"monitor.panel.cacheHit": "Cache-Trefferquote",
			"monitor.panel.cost": "Kosten (ist / gespart gesch.)",
			"monitor.panel.sedimentCuts": "Sediment-Schnitte",
			"monitor.panel.sedimentConservative": "Sediment: konservativer Modus (Netto-Spar-Rückkopplung)",
			"monitor.panel.stale": "Snapshot nicht erreichbar — letzte Daten",
			"monitorPanel.title": "Komprimierungs-Monitorpanel",
			"monitorPanel.description": "Aktiviert erscheint neben dem Eingabebereich eine ziehbare Schwebekugel — öffne sie, um den Live-Komprimierungszustand zu beobachten: Nettoeinsparung (exakte Basis), Cache-Trefferquote, Kostenschätzung, das Turn-Tail-Gate und letzte Ausgleiche. Das Panel kann den Intent-Zusammenfassungsschalter der aktuellen Sitzung temporär übersteuern. Statistiken werden in SQLite persistiert und überstehen Host-Neustarts.",
			"monitorPanel.enabled": "Monitorpanel",
			"monitorPanel.enabled.on": "Ein",
			"monitorPanel.enabled.off": "Aus (Standard)",
			"custom.title": "Eigene Strategie",
			"custom.settingsHint": "Detaillierte Parameter unter Einstellungen > Kontextkomprimierung wählen bearbeiten.",
			"custom.sessionScope": "Gespeicherte Änderungen greifen, wenn die aktuelle Compression-Runtime eine Sitzung zum ersten Mal beobachtet. Eine von dieser Runtime bereits beobachtete Sitzung behält ihre eingefrorene Strategie.",
			"custom.measurement": "Zuerst der exakte DeepSeek-Tokenizer; sonst Tokenizer-Schätzung mit Kalibrierung als Rückfallebene. Nie chars/4. Die Cache-Zuordnung bleibt unbekannt.",
			"custom.unit": "Kanonische Einheit",
			"custom.unit.tokens": "Token",
			"custom.unit.contextPercent": "Kontextprozent",
			"custom.enabled": "Aktiviert",
			"custom.enabled.on": "Ein",
			"custom.enabled.off": "Aus",
			"custom.fresh.enabled": "Fresh aktivieren",
			"custom.fresh.trigger": "Fresh-Auslöser",
			"custom.fresh.target": "Fresh-Ziel",
			"custom.aggregate.enabled": "Aggregate aktivieren",
			"custom.aggregate.trigger": "Aggregate-Auslöser",
			"custom.aggregate.target": "Aggregate-Ziel",
			"custom.history.enabled": "History aktivieren",
			"custom.history.trigger": "History-Auslöser",
			"custom.history.keepRecentToolCalls": "Geschützte letzte Tool-Aufrufe",
			"custom.history.keepRecentTokens": "Geschütztes neues Ende der Tool-Ergebnisse",
			"custom.history.minReclaim": "Mindest-Freigabe",
			"custom.prefixPolicy": "Richtlinie für gesendete Präfixe",
			"custom.prefixPolicy.preserve": "Bewahren bis Kapazitätsdruck",
			"custom.prefixPolicy.pressureBreak": "Reguläres Verlaufsaltern erlauben",
			"custom.experimental": "Experimentell: diese Regler gehören nur zum eigenen Profil und kommen nie in Standardprofile.",
			"custom.tailTrim.enabled": "TailTrim aktivieren (experimentell)",
			"custom.tailTrim.trigger": "TailTrim-Auslöser",
			"custom.tailTrim.warning": "TailTrim erfordert den exakten Tokenizer und ersetzt höchstens eine vollständige, abgeschlossene, fehlerfreie Gruppe nur aus Tools durch eine wiederherstellbare Referenz. Es teilt sich mit History die geschützten letzten Tool-Aufrufe, das geschützte neue Ende der Tool-Ergebnisse und die Mindest-Freigabe. Es schreibt ein gesendetes Präfix um und kann Cache-Treffer verringern.",
			"custom.save": "Eigene Strategie speichern",
			"custom.reset": "Eigene Strategie zurücksetzen",
			"custom.invalid": "Werte der eigenen Strategie sind ungültig.",
			"savings.title": "Einsparungen (dieser Prozess)",
			"savings.netExact": "Netto gespeichert (exakte Basis)",
			"savings.netEstimated": "Netto gespeichert (geschätzte Basis)",
			"savings.gross": "Brutto gespeichert (bei Veröffentlichung)",
			"savings.offsets": "Abschläge (komprimiert, später vollständig gelesen)",
			"savings.empty": "Noch keine Komprimierung — Nettoeinsparungen erscheinen nach der ersten Reduktion.",
			"savings.basisExact": "exakt",
			"savings.basisEstimated": "geschätzt",
			"savings.basisNote": "Basen werden getrennt ausgewiesen, nie gemischt: exakt = DeepSeek-Tokenizer; geschätzt = chars/4. Erst Skelett, dann Volltext zählt als negative Einsparung (Netto kann unter null fallen).",
			"savings.requests": "Requests",
			"savings.cacheHit": "Cache hit rate",
			"savings.actualCost": "Actual cost (official prices)",
			"savings.savedMoney": "Estimated saved cost (input price)",
			"savings.perSession": "Session",
			"savings.focus": "Fokus",
			"savings.degraded": "Persistierung degradiert — Statistiken nur im Speicher",
			"savings.persisted": "Persistiert",
			"savings.pageNext": "Weiter",
			"savings.pagePrev": "Zurück",
			"savings.sessions": "Sitzungskonto",
			"savings.money": "Geld gespart (cache-gewichtet)",
			"savings.cumulative": "Kumuliert (über N Calls)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "LLM-Nutzung für die Kompression",
			"llm.recommend": "Kompression, Turn-Ende-Faltung und der Schätzer rufen alle ein LLM auf. Bevorzugen Sie einen lokalen oder im LAN selbst gehosteten OpenAI-kompatiblen Endpunkt — Ollama, LM Studio, selbst gehostetes llama.cpp, vLLM, SGLang, Strata, Ninfer und ähnliche Runtimes —, damit jeder Schnitt keine Konversations-Tokens oder Kosten verbraucht.",
			"llm.status": "Schätzer: {estimator} · Turn-Ende-Faltung: {fold}",
			"llm.route.off": "nicht konfiguriert (nur Regeln / mechanische Karte, keine LLM-Aufrufe)",
			"llm.route.host": "Host-Modell {route} (teilt provider/model mit der Konversation; verbraucht Konversations-Tokens)",
			"llm.route.direct": "direkter Endpunkt {route} (lokal empfohlen)",
			"llm.hostWarning": "Ein Kanal läuft noch auf dem Host-Modell: Kompression und Konversation teilen ein provider/model, jeder Schnitt/jede Faltung verbraucht Konversations-Tokens und Kosten.",
			"llm.foldHint": "Die zwei Faltungsstufen kommen aus der Deployment-Konfiguration: sediment.foldMode: direct mit foldBaseUrl + foldStrata* (≤2K Eingabe) und foldLocal35* (2–8K Eingabe).",
			"estimator.hostWarning": "Der Host-Kanal teilt provider/model mit der Konversation: Schätzer-Aufrufe verbrauchen Konversations-Tokens und Kosten. Lokalen direkten Endpunkt bevorzugen.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Vollkomprimierung übernehmen",
			"takeover.title": "Vollkomprimierung übernehmen: Bänder und Haltegrenze",
			"takeover.description": "Übernimmt die globale Komprimierung des Hosts: ab einem Fenster von 400k richten sich die Auslöser nach den absoluten Bändern, und das Ende bleibt bis zur eingestellten Tokenzahl wörtlich erhalten (an einem natürlichen Bruch ausgerichtet). Aus = wörtlich das Host-Verhalten.",
			"takeover.digestLabel": "Digest pro Turn (Hauptschalter)",
			"takeover.digestHint": "Aus lässt die Zeile byte-identisch zum Host; nur AN tauscht sie gegen die Engine dieses Plugins (Neustart nötig).",
			"takeover.switchLabel": "Vollkomprimierung übernehmen",
			"takeover.dangerConfirm": "Auslösepunkt und Haltegrenze werden dann von diesem Plugin bestimmt, nicht mehr vom 80%-Verhältnis des Hosts. Einschalten?",
			"takeover.switchHint": "Aus = sofort zurück zum Host (Rücknahme ohne Kosten); an = Bänder sofort, Zeilenkonfiguration nach Neustart.",
			"takeover.triggerLabel": "Druckband (Tokens)",
			"takeover.urgentLabel": "Zwangband (Tokens)",
			"takeover.upgradeLabel": "Anhebung auf 500k erlauben",
			"takeover.upgradeDanger": "Unüblich: nur für Fenster deutlich über 400k; ohne diesen Haken wird ein Zwangband über 400000 abgelehnt.",
			"takeover.upgradeRequired": "Ein Zwangband über 400000 erfordert zuerst „Anhebung auf 500k erlauben“",
			"takeover.urgentAboveTrigger": "Das Zwangband muss größer als das Druckband sein",
			"takeover.retainLabel": "Wörtlich gehaltenes Ende (Tokens)",
			"takeover.headroomLabel": "Reserve für eine Ausgabe (Tokens)",
			"takeover.ratioLabel": "Verhältnis-Schwelle (%)",
			"takeover.ratioFollow": "Leer = Auto-Compact-Regler folgen",
			"takeover.snapLabel": "Ausrichtung der Haltegrenze",
			"takeover.snap.natural": "Natürlicher Bruch (empfohlen)",
			"takeover.snap.round": "Beginn einer ganzen Runde",
			"takeover.snap.off": "Keine Ausrichtung",
			"takeover.coverageLabel": "Druckband verlangt Digest-Abdeckung",
			"takeover.coverageHint": "Bei zu geringer Abdeckung wird gewartet; erst das Zwangband nimmt den teuren Weg (spart Geld). Das Zwangband ignoriert das.",
			"takeover.throttleLabel": "Mindestabstand erzwungener Komprimierungen (ms)",
			"takeover.maxPerTurnLabel": "Komprimierungen pro Turn (max.)",
			"takeover.restartHint": "Verhältnis-Schwelle und Reserve stehen in der Kompositionszeile und brauchen einen Neustart; Bänder und Haltegrenze gelten sofort.",
			"takeover.notSidecar": "Das ist kein Sidecar: es ersetzt den Engine-Eintrag des Hosts. Ausschalten bringt den Host zurück.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "lean-Stufe (Sparprofil)",
			"lean.title": "lean-Stufe: Schwelle / Werkzeugflaeche / Prompts",
			"lean.description": "Kein zusaetzlicher Prompt, kein erzwungenes PTC: Diese Stufe nutzt nur vorhandene Host-Mechanismen - eine fruehere Verhaeltnisschwelle, das Kuerzen der Werkzeugflaeche und das Nullsetzen der beiden eigenen Hinweistexte.",
			"lean.surfaceLabel": "Gilt fuer",
			"lean.surface.auto": "auto (Sparprofil)",
			"lean.surface.on": "erzwungen an",
			"lean.surface.off": "erzwungen aus",
			"lean.surfaceHint": "auto = nur im Sparprofil; on/off erzwingt es. Bei aktivem lean ersetzt es die 350k/400k-Baender der Uebernahme - beide schliessen sich aus.",
			"lean.ratioLabel": "Verdichtungsverhaeltnis",
			"lean.promptFreeLabel": "Promptfrei",
			"lean.promptFreeHint": "Registriert keine der beiden stehenden Abschnitte und entfernt den PTC-Hinweis aus den Beschreibungen (die Werkzeuge bleiben aufrufbar).",
			"lean.immediateLabel": "Schwelle sofort wirksam",
			"lean.immediateHint": "Aus (Standard) schreibt die Schwelle in die Zeilenkonfiguration (Neustart noetig); an ueberschreibt zur Laufzeit.",
			"lean.noPtcLabel": "PTC nie erzwingen",
			"lean.noPtcHint": "Ruft nie presentAs auf: eine PTC-Bereitstellung behaelt ihre Darstellung.",
			"lean.denyLabel": "Sperrliste der Werkzeugflaeche",
			"lean.denyHint": "Nur geerbte Werkzeuge (global/Vorfahren) lassen sich sperren; Namen im eigenen Agent-Bereich gelten unten als nicht sperrbar. Unbekannte Namen werden mit Warnung uebersprungen.",
			"lean.restartHint": "Zeitpunkt: die Schwelle liegt in der Zeilenkonfiguration (Neustart); Sperrliste und Prompts wirken bei der naechsten Zusammenstellung.",
			"lean.notSidecar": "Dies ist kein Sidecar: es nutzt die Verdichtungs-Engine und Registry des Hosts wieder und nullt nur die Fixkosten im Sparprofil.",
			"group.segment": "Vorkompression an Haltepunkten (Cache / Landung)",
			"segment.title": "Vorkompression: Berechnung / Landung / Cache-Grenzen",
			"segment.description": "Sobald ein Haltepunkt erscheint, wird der Abschnitt im Hintergrund zu einer Karte verdichtet (nur rechnen, nicht schreiben); ersetzt wird erst zum Landezeitpunkt. Alle Kostengrenzen stehen hier: Cache-Eintraege, minimale Abschnittsgroesse, Karten pro Zug.",
			"segment.precomputeLabel": "Vorberechnung aktivieren (Hauptschalter)",
			"segment.precomputeHint": "Aus bedeutet: die Pipeline laeuft nicht und alle anderen Felder wirken nicht.",
			"segment.applyAtLabel": "Landezeitpunkt",
			"segment.applyAt.turn-end": "Zugende (Standard, Ganzzug-Karte)",
			"segment.applyAt.pre-step": "Vor dem naechsten Schritt (frueh ersetzen)",
			"segment.applyAt.off": "Keine Landung (nur Vorberechnung)",
			"segment.applyAtHint": "Nur pre-step ersetzt den Kontext wirklich frueh; turn-end bucht nur am Zugende.",
			"segment.minTokensLabel": "Minimale verdichtbare Groesse (Token)",
			"segment.maxPerTurnLabel": "Karten pro Zug (max)",
			"segment.ttlLabel": "Cache-Lebensdauer (ms)",
			"segment.cacheMaxLabel": "Cache-Eintraege pro Sitzung (max)",
			"segment.diskCacheLabel": "Entwuerfe auf Platte spiegeln",
			"segment.diskCacheHint": "Nach einem Neustart wiederverwendbar; abgelaufene oder defekte Zeilen gelten als ungueltig.",
			"segment.gateLabel": "Cache-Kostenschwelle",
			"segment.gate.strict": "strict (nur pre-step)",
			"segment.gate.off": "off (keine Schwelle)",
			"segment.gateHint": "strict wirkt nur in der pre-step-Stufe: auch ein Cache-Treffer muss billig sein.",
			"segment.restartHint": "Zeitpunkt: Schalter und Schwellen wirken bei der naechsten Montage; eine geschriebene Zeilenkonfiguration braucht einen Neustart.",
			"segment.notSidecar": "Das ist kein Sidecar: die Vorberechnung nutzt die Verdichtungs-Engine des Hosts und landet ueber dieselbe Transaktion.",
			"lean.masked": "gesperrt",
			"lean.unmaskable": "nicht sperrbar (Agent-Bereich oder reserviert)",
			"lean.unknown": "unbekannt (uebersprungen)",
			"lean.pending": "nicht angewendet",
			"lean.maskUnavailable": "noch kein Ruecklesen (in dieser Sitzung nichts gesperrt)"
		};
		//#endregion
		//#region src/client/locales/es.ts
		/** Spanish copy matching every simplified Chinese selector key. */
		const es = {
			"nav": "Selector de compresión de contexto",
			"settings.title": "Selector de compresión de contexto",
			"settings.description": "Elige un perfil de compresión para la sesión actual y configura los parámetros que ofrece.",
			"label": "Compresión de contexto",
			"status.loading": "Cargando",
			"status.unavailable": "No disponible",
			"status.presetUnavailable": "El preset de esta sesión no ofrece compresión de contexto, o su disponibilidad aún no está confirmada.",
			"status.minimalUnavailable": "El modo minimal no carga compresión de contexto en esta sesión: el selector queda apagado y se mantiene el comportamiento nativo de Harness. Cambia a Standard, PTC / Coding, Creative o a un preset personalizado compatible para configurarlo.",
			"status.saveFailed": "No se pudo guardar. Inténtalo de nuevo.",
			"pricing.disclosure": "Precios oficiales de DeepSeek verificados el 2026-08-25. Horas pico de lunes a viernes 09:00–12:00 y 14:00–18:00 (Asia/Shanghai); el resto, horas valle. Las solicitudes que cruzan el límite usan un rango de costo.",
			"profile.balanced": "Equilibrado",
			"profile.cache-strict": "Cache Strict (protección del prefijo)",
			"profile.savings": "Ahorro",
			"profile.adaptive": "Adaptativo (costo conservador)",
			"profile.tokenpilot-inspired": "Inspirado en TokenPilot",
			"profile.ptc": "PTC / modo código (absoluto)",
			"detail.ptc": "Marcas de agua absolutas independientes de la ventana para el modo código y sesiones con muchos resultados pequeños; el envejecimiento del historial se activa al superar el umbral, umbrales editables por separado",
			"estimator.title": "Estimador (opcional)",
			"estimator.description": "Un pequeño modelo auxiliar estima sin ejemplos si las lecturas antiguas de archivos probablemente aún se referencian; solo consultivo para el envejecimiento del historial. Sin configuración o ante fallos, se vuelve al comportamiento basado solo en reglas.",
			"estimator.mode": "Canal",
			"estimator.mode.off": "Desactivado (solo reglas)",
			"estimator.mode.host": "Modelo host (reutiliza los proveedores configurados)",
			"estimator.mode.direct": "Endpoint directo compatible con OpenAI",
			"estimator.inactive": "El estimador solo existe en el perfil Inspirado en TokenPilot: las opciones de preset de ese perfil (punteros de deduplicación, localizadores de resumen, semántica del estado de lectura y el canal del estimador) nunca se fusionan en otro perfil, así que el perfil actual «{profile}» no tiene canal de estimador que configurar. Elige Inspirado en TokenPilot y esta sección mostrará la elección de canal — reutilizar los proveedores configurados (modelo host) o un endpoint directo compatible con OpenAI.",
			"estimator.provider": "Proveedor",
			"estimator.provider.placeholder": "Vacío sigue el modelo predeterminado de la sesión; elige del menú o escribe un id personalizado",
			"estimator.model.placeholder": "Vacío sigue el modelo predeterminado de la sesión; elige del menú o escribe un id personalizado",
			"estimator.hostReuse": "El canal host reutiliza los proveedores y credenciales ya configurados en DSH: no hace falta clave de API — y aquí no se acepta ninguna.",
			"estimator.hostRoute": "Ruta efectiva: {route}.",
			"estimator.hostUnresolved": "aún sin determinar (elige un modelo predeterminado en los ajustes de DSH, o indica aquí un proveedor y un modelo)",
			"estimator.baseUrl": "URL base del endpoint (/v1)",
			"estimator.model": "Modelo",
			"estimator.apiKey": "Clave de API (solo escritura, nunca se muestra)",
			"estimator.apiKey.placeholder": "Escribe la clave del endpoint; sal del campo para guardar",
			"estimator.apiKey.set": "Configurada · escribe un valor nuevo para sobrescribirla",
			"estimator.apiKey.clear": "Borrar",
			"estimator.apiKey.overwrite": "Hay un secreto guardado; escribe un valor nuevo y sal del campo para sobrescribirlo.",
			"detail.tokenpilot-inspired": "Superpuesto a Equilibrado: punteros de deduplicación, exención de recuperación, localizadores de resumen, estabilización del prefijo y semántica del estado de lectura; el estimador requiere un endpoint configurado aparte",
			"profile.custom": "Personalizado / Experimental",
			"profile.native": "Referencia nativa",
			"profile.off": "Plugin desactivado",
			"profile.current": "Perfil actual",
			"detail.balanced": "Reduce de forma determinista los resultados frescos de las herramientas; envejece los antiguos en niveles altos",
			"detail.cache-strict": "Envejece el historial enviado solo bajo presión de capacidad confirmada; los aciertos de caché del proveedor siguen siendo best-effort",
			"detail.savings": "Usa objetivos más pequeños y envejece antes los resultados antiguos de las herramientas; una solicitud más barata no está garantizada",
			"detail.adaptive": "Usa Fresh/Aggregate de Equilibrado; envejece el historial solo si el uso oficial adyacente y los precios oficiales vigentes prueban un ahorro claro",
			"detail.custom": "Elige las etapas implementadas y los umbrales medidos para las nuevas sesiones",
			"detail.native": "Usa solo el recorte nativo de inicio/fin de Harness",
			"detail.off": "Desactiva el selector determinista; el auto-compact nativo se configura aparte",
			"autoCompact.title": "Nivel de activación de Auto Compact",
			"autoCompact.description": "El Auto Compact pilotado por el modelo se activa cuando la ocupación de la solicitud supera este nivel. Los disparadores History del perfil estándar, la recuperación mínima y la cola reciente siguen al nivel; los cambios afectan solo a sesiones nuevas.",
			"autoCompact.inputLabel": "Umbral de Auto Compact (%)",
			"autoCompact.sliderLabel": "Deslizador del umbral de Auto Compact",
			"autoCompact.quick": "Valores rápidos",
			"autoCompact.riskLow": "Por debajo del rango recomendado: activar antes aumenta las llamadas de resumen y las reconstrucciones del prefijo.",
			"autoCompact.riskHigh": "Por encima del rango recomendado: la capacidad del contexto se comparte entre solicitudes y salida, activar más tarde reduce el margen para salidas grandes individuales, razonamiento y esquemas de herramientas.",
			"autoCompact.invalid": "El umbral de Auto Compact debe ser un entero entre 50 y 90.",
			"autoCompact.save": "Guardar el umbral de Auto Compact",
			"autoCompact.summaryHint": "Umbral de Auto Compact: {percent}%. Se puede cambiar en Ajustes.",
			"codeSkeleton.title": "Compresión de esqueleto del código (opcional)",
			"codeSkeleton.description": "Interruptor ortogonal, independiente de los perfiles de arriba. Al activarlo, un resultado de herramienta de código fuente demasiado grande prueba primero un esqueleto que conserva imports y declaraciones (cuerpos omitidos, líneas de error conservadas) y, si falla, vuelve al recorte de cabeza original. Requiere el tokenizador exacto; afecta solo a sesiones nuevas.",
			"codeSkeleton.enabled": "Compresión de esqueleto del código",
			"codeSkeleton.enabled.on": "Activado",
			"codeSkeleton.enabled.off": "Desactivado (predeterminado)",
			"sediment.title": "Sedimentación de fin de turno (experimental)",
			"sediment.description": "Si se activa, cada turno completado sustituye su rango de llamadas a herramientas por una tarjeta de sedimentación persistente (líneas de error literales + listas de archivos/esqueletos de código + estadísticas de omisión), reduciendo la ventana y posponiendo la compactación oficial. Nota: los mensajes sustituidos salen de la vista del transcript (los originales quedan en el registro de sesión y se recuperan por los números de secuencia de la tarjeta); solo afecta a sesiones nuevas.",
			"sediment.enabled": "Sedimentación de fin de turno",
			"sediment.enabled.on": "Activado",
			"sediment.enabled.off": "Desactivado (predeterminado)",
			"monitor.fab.title": "Monitor de compresión",
			"monitor.panel.title": "Monitor de compresión",
			"monitor.panel.net": "Sesión neto Δ",
			"monitor.panel.gross": "Sesión bruto Δ",
			"monitor.panel.offsets": "Compensaciones Δ",
			"monitor.panel.totalNet": "Neto total (todo)",
			"monitor.panel.totalGross": "Bruto total (todo)",
			"monitor.panel.totalOffsets": "Compensaciones totales",
			"monitor.panel.compositionBackfill": "est. retroactiva",
			"monitor.panel.cumulative": "Acumulado (N llamadas)",
			"monitor.panel.money": "Est. de ahorro",
			"monitor.panel.composition": "Cómo ahorra (por ruta)",
			"monitor.panel.compositionScope": "Sesión comprimida reciente",
			"monitor.panel.context": "Ocupación del contexto",
			"monitor.panel.suggest": "La ocupación del contexto alcanzó el {pct} % — cerca de la zona de olvido catastrófico; se recomienda comprimir o recortar el historial",
			"monitor.panel.cacheHit": "Tasa de acierto de caché",
			"monitor.panel.cost": "Coste (real / ahorro est.)",
			"monitor.panel.sedimentCuts": "Cortes de sedimento",
			"monitor.panel.sedimentConservative": "Sedimento: modo conservador (retroalimentación de ahorro neto)",
			"monitor.panel.stale": "Instantánea inalcanzable — se muestran los últimos datos",
			"monitorPanel.title": "Panel de monitor de compresión",
			"monitorPanel.description": "Al activarlo, junto al área de entrada aparece una burbuja flotante arrastrable — ábrela para observar el estado de compresión en vivo: ahorro neto (base exacta), tasa de acierto de caché, estimación de coste, la puerta de resumen de intención del turno y compensaciones recientes. El panel puede invalidar temporalmente el interruptor de resumen de intención de la sesión actual. Las estadísticas se persisten en SQLite y sobreviven al reinicio del host.",
			"monitorPanel.enabled": "Panel de monitor",
			"monitorPanel.enabled.on": "Sí",
			"monitorPanel.enabled.off": "No (predeterminado)",
			"custom.title": "Política personalizada",
			"custom.settingsHint": "Edita los parámetros detallados en Ajustes > Selector de compresión de contexto.",
			"custom.sessionScope": "Los cambios guardados se aplican cuando el runtime de compresión actual observa una Session por primera vez. Una Session ya observada por ese runtime conserva su política congelada.",
			"custom.measurement": "Primero el tokenizador exacto de DeepSeek; si no, estimación del tokenizador con calibración de respaldo. Nunca chars/4. La atribución de caché sigue siendo desconocida.",
			"custom.unit": "Unidad canónica",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "Porcentaje del contexto",
			"custom.enabled": "Activado",
			"custom.enabled.on": "Activado",
			"custom.enabled.off": "Desactivado",
			"custom.fresh.enabled": "Activar Fresh",
			"custom.fresh.trigger": "Disparador de Fresh",
			"custom.fresh.target": "Objetivo de Fresh",
			"custom.aggregate.enabled": "Activar Aggregate",
			"custom.aggregate.trigger": "Disparador de Aggregate",
			"custom.aggregate.target": "Objetivo de Aggregate",
			"custom.history.enabled": "Activar History",
			"custom.history.trigger": "Disparador de History",
			"custom.history.keepRecentToolCalls": "Llamadas a herramientas recientes protegidas",
			"custom.history.keepRecentTokens": "Cola reciente de resultados de herramientas protegida",
			"custom.history.minReclaim": "Recuperación mínima",
			"custom.prefixPolicy": "Política del prefijo enviado",
			"custom.prefixPolicy.preserve": "Conservar hasta presión de capacidad",
			"custom.prefixPolicy.pressureBreak": "Permitir el envejecimiento habitual del historial",
			"custom.experimental": "Experimental: estos controles sirven solo al perfil personalizado y nunca se añaden a los perfiles estándar.",
			"custom.tailTrim.enabled": "Activar TailTrim (experimental)",
			"custom.tailTrim.trigger": "Disparador de TailTrim",
			"custom.tailTrim.warning": "TailTrim requiere el tokenizador exacto y sustituye como máximo un grupo completo, terminado y sin errores compuesto solo por herramientas por una referencia recuperable. Comparte con History las llamadas a herramientas recientes protegidas, la cola reciente de resultados de herramientas protegida y la recuperación mínima. Reescribe un prefijo enviado y puede reducir los aciertos de caché.",
			"custom.save": "Guardar la política personalizada",
			"custom.reset": "Restablecer la política personalizada",
			"custom.invalid": "Los valores de la política personalizada no son válidos.",
			"savings.title": "Ahorro (este proceso)",
			"savings.netExact": "Ahorro neto (base exacta)",
			"savings.netEstimated": "Ahorro neto (base estimada)",
			"savings.gross": "Ahorro bruto (al publicar)",
			"savings.offsets": "Compensaciones (contenido comprimido y luego releído completo)",
			"savings.empty": "Aún sin compresión: el ahorro neto aparece tras la primera reducción.",
			"savings.basisExact": "exacta",
			"savings.basisEstimated": "estimada",
			"savings.basisNote": "Las bases se informan por separado, nunca mezcladas: exacta = tokenizador DeepSeek; estimada = chars/4. Esqueleto seguido de lectura completa cuenta como ahorro negativo (el neto puede ser negativo).",
			"savings.requests": "Anfragen",
			"savings.cacheHit": "Cache-Trefferquote",
			"savings.actualCost": "Tatsächliche Kosten (offizielle Preise)",
			"savings.savedMoney": "Geschätzte Einsparung (Eingabepreis)",
			"savings.perSession": "Sitzung",
			"savings.focus": "foco",
			"savings.degraded": "Persistencia degradada — estadísticas solo en memoria",
			"savings.persisted": "Persistido",
			"savings.pageNext": "Siguiente",
			"savings.pagePrev": "Anterior",
			"savings.sessions": "Libro de sesiones",
			"savings.money": "Dinero ahorrado (ponderado por caché)",
			"savings.cumulative": "Acumulado (en N llamadas)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "Uso de LLM para la compresión",
			"llm.recommend": "La compresión, el plegado de fin de turno y el estimador llaman a un LLM. Prefiere un endpoint local o autoalojado en LAN compatible con OpenAI — Ollama, LM Studio, llama.cpp autoalojado, vLLM, SGLang, Strata, Ninfer y runtimes similares — para que cada recorte no gaste tokens ni coste de conversación.",
			"llm.status": "Estimador: {estimator} · Plegado de fin de turno: {fold}",
			"llm.route.off": "no configurado (solo reglas / tarjeta mecánica, sin llamadas LLM)",
			"llm.route.host": "modelo anfitrión {route} (comparte provider/model con la conversación; gasta tokens de conversación)",
			"llm.route.direct": "endpoint directo {route} (local recomendado)",
			"llm.hostWarning": "Algún canal sigue en el modelo anfitrión: compresión y conversación comparten un mismo provider/model, cada recorte/plegado gasta tokens y coste de conversación.",
			"llm.foldHint": "Los dos niveles de plegado vienen de la configuración de despliegue: sediment.foldMode: direct con foldBaseUrl + foldStrata* (entrada ≤2K) y foldLocal35* (entrada 2–8K).",
			"estimator.hostWarning": "El canal anfitrión comparte provider/model con la conversación: las llamadas del estimador gastan tokens y coste. Prefiere un endpoint local directo.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Toma de la compactación completa",
			"takeover.title": "Toma de la compactación completa: bandas y límite de retención",
			"takeover.description": "Toma el control de la compactación global del Host: con una ventana de 400k o más, el disparo sigue las bandas absolutas y la cola se conserva literalmente hasta el número de tokens configurado, ajustada a un punto de corte natural. Apagado = comportamiento del Host, literal.",
			"takeover.digestLabel": "Digest por turno (interruptor maestro)",
			"takeover.digestHint": "Apagado deja la fila idéntica al Host; solo ENCENDIDO la cambia por el motor de este plugin (requiere reinicio).",
			"takeover.switchLabel": "Tomar la compactación completa",
			"takeover.dangerConfirm": "El punto de disparo y el límite de retención pasan a decidirlos este plugin, no la proporción del 80% del Host. ¿Activarlo?",
			"takeover.switchHint": "Apagado vuelve al Host al instante (retorno sin coste); encendido aplica las bandas ya, la configuración de la fila tras reiniciar.",
			"takeover.triggerLabel": "Banda de presión (tokens)",
			"takeover.urgentLabel": "Banda forzada (tokens)",
			"takeover.upgradeLabel": "Permitir subir a 500k",
			"takeover.upgradeDanger": "Poco común: solo para ventanas confirmadas muy por encima de 400k; sin esta marca se rechaza una banda forzada superior a 400000.",
			"takeover.upgradeRequired": "Una banda forzada superior a 400000 exige antes «Permitir subir a 500k»",
			"takeover.urgentAboveTrigger": "La banda forzada debe ser mayor que la banda de presión",
			"takeover.retainLabel": "Cola conservada literalmente (tokens)",
			"takeover.headroomLabel": "Reserva por salida (tokens)",
			"takeover.ratioLabel": "Umbral de proporción (%)",
			"takeover.ratioFollow": "Vacío = seguir el control de Auto Compact",
			"takeover.snapLabel": "Ajuste del límite de retención",
			"takeover.snap.natural": "Corte natural (recomendado)",
			"takeover.snap.round": "Inicio de turno completo",
			"takeover.snap.off": "Sin ajuste",
			"takeover.coverageLabel": "La banda de presión exige cobertura del digest",
			"takeover.coverageHint": "Sin cobertura suficiente espera; solo la banda forzada toma la ruta costosa (ahorra dinero). La banda forzada no lo respeta.",
			"takeover.throttleLabel": "Intervalo mínimo entre compactaciones forzadas (ms)",
			"takeover.maxPerTurnLabel": "Compactaciones por turno (máx.)",
			"takeover.restartHint": "El umbral de proporción y la reserva van en la fila de composición y necesitan reinicio; las bandas y el límite de retención se aplican de inmediato.",
			"takeover.notSidecar": "No es un sidecar: sustituye la entrada del motor de compactación del Host. Apágalo para volver.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "capa lean (ahorro)",
			"lean.title": "capa lean: umbral / superficie de herramientas / prompts",
			"lean.description": "Sin prompts nuevos y sin forzar PTC: esta capa solo usa mecanismos que el Host ya expone: un umbral de proporcion mas temprano, recorte de la superficie de herramientas y poner a cero las dos secciones de guia propias.",
			"lean.surfaceLabel": "Se aplica a",
			"lean.surface.auto": "auto (perfil de ahorro)",
			"lean.surface.on": "forzar activo",
			"lean.surface.off": "forzar inactivo",
			"lean.surfaceHint": "auto = solo en el perfil de ahorro; on/off lo fuerza. Con lean activo reemplaza las bandas 350k/400k de la toma de control: son mutuamente excluyentes.",
			"lean.ratioLabel": "Proporcion de compactado",
			"lean.promptFreeLabel": "Sin prompts",
			"lean.promptFreeHint": "No registra ninguna de las dos secciones permanentes y quita la nota PTC de las descripciones (las herramientas siguen disponibles).",
			"lean.immediateLabel": "Umbral inmediato",
			"lean.immediateHint": "Apagado (por defecto) escribe el umbral en la config de la fila (requiere reinicio); encendido lo sobrescribe en ejecucion.",
			"lean.noPtcLabel": "Nunca forzar PTC",
			"lean.noPtcHint": "Nunca llama a presentAs: un despliegue PTC conserva su presentacion.",
			"lean.denyLabel": "Lista de bloqueo de herramientas",
			"lean.denyHint": "Solo se pueden recortar herramientas heredadas (global/ancestro); un nombre registrado en el propio agente se marca abajo como no recortable. Los desconocidos se omiten con aviso.",
			"lean.restartHint": "Momento: el umbral vive en la config de la fila (reinicio); el recorte y los prompts se aplican en el siguiente ensamblado.",
			"lean.notSidecar": "No es un sidecar: reutiliza el motor de compactado y el registro del Host, y solo anula el coste fijo en el perfil de ahorro.",
			"group.segment": "Precondensación por punto de corte (caché / aterrizaje)",
			"segment.title": "Precondensación: precálculo / aterrizaje / límites de caché",
			"segment.description": "En cuanto aparece un punto de corte, el tramo se condensa en segundo plano en una tarjeta (solo cálculo, sin escritura); la sustitución ocurre en el momento de aterrizaje. Aquí están todos los límites de coste: entradas de caché, tamaño mínimo y tarjetas por turno.",
			"segment.precomputeLabel": "Activar el precálculo (interruptor maestro)",
			"segment.precomputeHint": "Apagado significa que el flujo no se ejecuta y los demás campos no actúan.",
			"segment.applyAtLabel": "Momento de aterrizaje",
			"segment.applyAt.turn-end": "Fin de turno (por defecto, tarjeta de turno completo)",
			"segment.applyAt.pre-step": "Antes del siguiente paso (sustitución anticipada)",
			"segment.applyAt.off": "Sin aterrizaje (solo precálculo)",
			"segment.applyAtHint": "Solo pre-step sustituye realmente el contexto antes; turn-end solo lo registra al final.",
			"segment.minTokensLabel": "Tamaño mínimo compactable (tokens)",
			"segment.maxPerTurnLabel": "Tarjetas por turno (máx.)",
			"segment.ttlLabel": "Vida de la caché (ms)",
			"segment.cacheMaxLabel": "Entradas de caché por sesión (máx.)",
			"segment.diskCacheLabel": "Copiar borradores a disco",
			"segment.diskCacheHint": "Reutilizables tras reiniciar; las filas caducadas o corruptas se ignoran.",
			"segment.gateLabel": "Puerta de coste de la caché",
			"segment.gate.strict": "strict (solo pre-step)",
			"segment.gate.off": "off (sin puerta)",
			"segment.gateHint": "strict solo actúa en el nivel pre-step: incluso un acierto de caché debe ser barato.",
			"segment.restartHint": "Momento: el interruptor y los umbrales actúan en el próximo ensamblado; la configuración de fila ya escrita requiere reinicio.",
			"segment.notSidecar": "No es un sidecar: el precálculo reutiliza el motor de compactación del Host y aterriza en la misma transacción.",
			"lean.masked": "recortado",
			"lean.unmaskable": "no recortable (ambito del agente o reservado)",
			"lean.unknown": "desconocido (omitido)",
			"lean.pending": "no aplicado",
			"lean.maskUnavailable": "sin lectura aun (nada recortado en esta sesion)"
		};
		//#endregion
		//#region src/client/locales/fr.ts
		/** French copy matching every simplified Chinese selector key. */
		const fr = {
			"nav": "Sélecteur de compression du contexte",
			"settings.title": "Sélecteur de compression du contexte",
			"settings.description": "Choisissez un profil de compression pour la session en cours et configurez ses paramètres.",
			"label": "Compression du contexte",
			"status.loading": "Chargement",
			"status.unavailable": "Indisponible",
			"status.presetUnavailable": "Le preset de cette session ne fournit pas de compression du contexte, ou sa disponibilité n’est pas encore confirmée.",
			"status.minimalUnavailable": "Le mode minimal ne charge pas la compression du contexte pour cette session : le sélecteur est éteint et le comportement natif de Harness s’applique. Passez à Standard, PTC / Coding, Créatif ou à un preset personnalisé compatible pour le configurer.",
			"status.saveFailed": "Échec de l’enregistrement. Réessayez.",
			"pricing.disclosure": "Tarifs officiels DeepSeek vérifiés le 2026-08-25. Heures pleines du lundi au vendredi 09:00–12:00 et 14:00–18:00 (Asia/Shanghai) ; heures creuses sinon. Les requêtes à cheval sur deux plages utilisent une fourchette de coût.",
			"profile.balanced": "Équilibré",
			"profile.cache-strict": "Cache Strict (protection du préfixe)",
			"profile.savings": "Économies",
			"profile.adaptive": "Adaptatif (coût prudent)",
			"profile.tokenpilot-inspired": "Inspiré de TokenPilot",
			"profile.ptc": "PTC / mode code (absolu)",
			"detail.ptc": "Repères absolus indépendants de la fenêtre pour le mode code et les sessions à nombreux petits résultats ; l’ancienneté de l’historique démarre dès que le volume dépasse le seuil, seuils modifiables séparément",
			"estimator.title": "Estimateur (optionnel)",
			"estimator.description": "Un petit modèle auxiliaire estime sans exemples si les anciennes lectures de fichiers ont encore des chances d’être référencées ; indicatif seulement, pour le vieillissement de l’historique. Sans configuration ou en cas d’échec, retour aux règles seules.",
			"estimator.mode": "Canal",
			"estimator.mode.off": "Désactivé (règles seules)",
			"estimator.mode.host": "Modèle hôte (réutilise les fournisseurs configurés)",
			"estimator.mode.direct": "Point de terminaison compatible OpenAI direct",
			"estimator.inactive": "L’estimateur n’existe qu’avec le profil Inspiré de TokenPilot : les options de preset de ce profil (pointeurs de déduplication, localisateurs de résumé, sémantique d’état de lecture et canal d’estimation) ne sont jamais fusionnées dans un autre profil, donc le profil actuel « {profile} » n’a aucun canal d’estimateur à configurer. Sélectionnez Inspiré de TokenPilot et cette section gagne un choix de canal — réutiliser les fournisseurs configurés (modèle hôte) ou un point de terminaison compatible OpenAI direct.",
			"estimator.provider": "Fournisseur",
			"estimator.provider.placeholder": "Vide : suit le modèle par défaut de la session ; choisissez dans la liste ou saisissez un identifiant personnalisé",
			"estimator.model.placeholder": "Vide : suit le modèle par défaut de la session ; choisissez dans la liste ou saisissez un identifiant personnalisé",
			"estimator.hostReuse": "Le canal hôte réutilise les fournisseurs et identifiants déjà configurés dans DSH : aucune clé d’API n’est nécessaire — et aucune n’est acceptée ici.",
			"estimator.hostRoute": "Route effective : {route}.",
			"estimator.hostUnresolved": "pas encore déterminé (choisissez un modèle par défaut dans les réglages DSH, ou indiquez ici un fournisseur et un modèle)",
			"estimator.baseUrl": "URL de base du point de terminaison (/v1)",
			"estimator.model": "Modèle",
			"estimator.apiKey": "Clé d’API (écriture seule, jamais renvoyée)",
			"estimator.apiKey.placeholder": "Saisissez la clé du point de terminaison ; quittez le champ pour enregistrer",
			"estimator.apiKey.set": "Définie · saisissez une nouvelle valeur pour la remplacer",
			"estimator.apiKey.clear": "Effacer",
			"estimator.apiKey.overwrite": "Un secret est enregistré ; saisissez une nouvelle valeur et quittez le champ pour la remplacer.",
			"detail.tokenpilot-inspired": "Superposé à Équilibré : pointeurs de déduplication, exemption de récupération, localisateurs de résumé, stabilisation du préfixe et sémantique d’état de lecture ; l’estimateur demande un point de terminaison configuré à part",
			"profile.custom": "Personnalisé / Expérimental",
			"profile.native": "Référence native",
			"profile.off": "Plugin désactivé",
			"profile.current": "Profil actuel",
			"detail.balanced": "Réduit de façon déterministe les résultats d’outils frais ; vieillit les anciens résultats aux seuils hauts",
			"detail.cache-strict": "Vieillit l’historique envoyé seulement sous pression de capacité confirmée ; les hits de cache du fournisseur restent non garantis",
			"detail.savings": "Vise des cibles plus petites et vieillit plus tôt les anciens résultats d’outils ; une requête moins chère n’est pas garantie",
			"detail.adaptive": "Utilise Fresh/Aggregate d’Équilibré ; ne vieillit l’historique que si l’usage officiel voisin et les prix officiels courants prouvent une économie nette",
			"detail.custom": "Choisissez les étapes implémentées et les seuils mesurés des nouvelles sessions",
			"detail.native": "Utilise uniquement l’élagage début/fin natif de Harness",
			"detail.off": "Désactive le sélecteur déterministe ; l’auto-compact natif reste configuré à part",
			"autoCompact.title": "Seuil de déclenchement d’Auto Compact",
			"autoCompact.description": "L’Auto Compact piloté par le modèle se déclenche dès que l’occupation de la requête dépasse ce niveau. Les déclenchements History du profil standard, la récupération minimale et la fenêtre récente suivent ce niveau ; les changements ne touchent que les nouvelles sessions.",
			"autoCompact.inputLabel": "Seuil Auto Compact (%)",
			"autoCompact.sliderLabel": "Curseur du seuil Auto Compact",
			"autoCompact.quick": "Valeurs rapides",
			"autoCompact.riskLow": "Sous la plage recommandée : déclencher plus tôt augmente les appels de résumé et les reconstructions de préfixe.",
			"autoCompact.riskHigh": "Au-dessus de la plage recommandée : la capacité du contexte est partagée entre requêtes et sortie, déclencher plus tard réduit la marge pour les grandes sorties, le raisonnement et les schémas d’outils.",
			"autoCompact.invalid": "Le seuil Auto Compact doit être un entier entre 50 et 90.",
			"autoCompact.save": "Enregistrer le seuil Auto Compact",
			"autoCompact.summaryHint": "Seuil Auto Compact : {percent} %. Modifiable dans les réglages.",
			"codeSkeleton.title": "Compression du code en squelette (opt-in)",
			"codeSkeleton.description": "Interrupteur orthogonal, indépendant des profils ci-dessus. Activé, un résultat d’outil code source surdimensionné tente d’abord un squelette gardant imports et déclarations (corps omis, lignes d’erreur conservées), puis revient à l’élagage de tête d’origine en cas d’échec. Exige le tokenizer exact ; ne touche que les nouvelles sessions.",
			"codeSkeleton.enabled": "Compression du code en squelette",
			"codeSkeleton.enabled.on": "Activé",
			"codeSkeleton.enabled.off": "Désactivé (par défaut)",
			"sediment.title": "Sédimentation de fin de tour (expérimental)",
			"sediment.description": "Si activé, chaque tour terminé remplace sa plage d'appels d'outils par une carte de sédimentation durable (lignes d'erreur littérales + listes de fichiers/squelettes de code + statistiques d'omission), réduisant la fenêtre et repoussant la compaction officielle. Note : les messages remplacés quittent la vue du transcript (les originaux restent dans le journal de session et sont récupérables via les numéros de séquence de la carte) ; ne s'applique qu'aux nouvelles sessions.",
			"sediment.enabled": "Sédimentation de fin de tour",
			"sediment.enabled.on": "Activé",
			"sediment.enabled.off": "Désactivé (par défaut)",
			"monitor.fab.title": "Monitor de compression",
			"monitor.panel.title": "Monitor de compression",
			"monitor.panel.net": "Session net Δ",
			"monitor.panel.gross": "Session brut Δ",
			"monitor.panel.offsets": "Compensations Δ",
			"monitor.panel.totalNet": "Net total (tout)",
			"monitor.panel.totalGross": "Brut total (tout)",
			"monitor.panel.totalOffsets": "Compensations totales",
			"monitor.panel.compositionBackfill": "est. rétroactif",
			"monitor.panel.cumulative": "Cumul (N appels)",
			"monitor.panel.money": "Est. économies",
			"monitor.panel.composition": "Économies par chemin",
			"monitor.panel.compositionScope": "Dernière session compressée",
			"monitor.panel.context": "Occupation du contexte",
			"monitor.panel.suggest": "Occupation du contexte à {pct} % — zone de perte de contexte imminente ; pensez à lancer une compression ou à réduire les anciens échanges",
			"monitor.panel.cacheHit": "Taux de réussite du cache",
			"monitor.panel.cost": "Coût (réel / écon. est.)",
			"monitor.panel.sedimentCuts": "Coupes de sédimentation",
			"monitor.panel.sedimentConservative": "Sédimentation : mode conservateur (rétroaction sur économie nette)",
			"monitor.panel.stale": "Instantané injoignable — dernières données",
			"monitorPanel.title": "Panneau de monitorage de compression",
			"monitorPanel.description": "Activé, une bulle flottante déplaçable apparaît près de la zone de saisie — ouvrez-la pour observer l'état de compression en direct : économie nette (base exacte), taux de réussite du cache, estimation de coût, la porte de résumé d'intention du tour et les compensations récentes. Le panneau peut contourner temporairement l'interrupteur de résumé d'intention de la session courante. Les statistiques sont persistées en SQLite et survivent au redémarrage de l'hôte.",
			"monitorPanel.enabled": "Panneau de monitorage",
			"monitorPanel.enabled.on": "Activé",
			"monitorPanel.enabled.off": "Désactivé (par défaut)",
			"custom.title": "Stratégie personnalisée",
			"custom.settingsHint": "Modifiez les paramètres détaillés dans Réglages > Sélecteur de compression du contexte.",
			"custom.sessionScope": "Les changements enregistrés s’appliquent quand le runtime de compression actuel observe une Session pour la première fois. Une Session déjà observée par ce runtime garde sa stratégie figée.",
			"custom.measurement": "Tokenizer DeepSeek exact d’abord ; sinon estimation par tokenizer avec calibration en repli. Jamais chars/4. L’attribution du cache reste inconnue.",
			"custom.unit": "Unité canonique",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "Pourcentage du contexte",
			"custom.enabled": "Activé",
			"custom.enabled.on": "Activé",
			"custom.enabled.off": "Désactivé",
			"custom.fresh.enabled": "Activer Fresh",
			"custom.fresh.trigger": "Déclenchement Fresh",
			"custom.fresh.target": "Cible Fresh",
			"custom.aggregate.enabled": "Activer Aggregate",
			"custom.aggregate.trigger": "Déclenchement Aggregate",
			"custom.aggregate.target": "Cible Aggregate",
			"custom.history.enabled": "Activer History",
			"custom.history.trigger": "Déclenchement History",
			"custom.history.keepRecentToolCalls": "Appels d’outils récents protégés",
			"custom.history.keepRecentTokens": "Fin récente des résultats d’outils protégée",
			"custom.history.minReclaim": "Récupération minimale",
			"custom.prefixPolicy": "Politique du préfixe envoyé",
			"custom.prefixPolicy.preserve": "Préserver jusqu’à pression de capacité",
			"custom.prefixPolicy.pressureBreak": "Autoriser le vieillissement courant de l’historique",
			"custom.experimental": "Expérimental : ces réglages ne servent qu’au profil Personnalisé et ne sont jamais ajoutés aux profils standards.",
			"custom.tailTrim.enabled": "Activer TailTrim (expérimental)",
			"custom.tailTrim.trigger": "Déclenchement TailTrim",
			"custom.tailTrim.warning": "TailTrim exige le tokenizer exact et remplace au plus un groupe complet, terminé et sans erreur, composé uniquement d’outils, par une référence récupérable. Il partage avec History les appels d’outils récents protégés, la fin récente des résultats d’outils protégée et la récupération minimale. Il réécrit un préfixe envoyé et peut réduire les hits de cache.",
			"custom.save": "Enregistrer la stratégie personnalisée",
			"custom.reset": "Réinitialiser la stratégie personnalisée",
			"custom.invalid": "Valeurs de la stratégie personnalisée invalides.",
			"savings.title": "Économies (ce processus)",
			"savings.netExact": "Économie nette (base exacte)",
			"savings.netEstimated": "Économie nette (base estimée)",
			"savings.gross": "Économie brute (à la publication)",
			"savings.offsets": "Compensations (contenu compressé puis relu intégralement)",
			"savings.empty": "Aucune compression pour l’instant — l’économie nette apparaît après la première réduction.",
			"savings.basisExact": "exacte",
			"savings.basisEstimated": "estimée",
			"savings.basisNote": "Les bases sont présentées séparément, jamais mélangées : exacte = tokenizer DeepSeek ; estimée = chars/4. Un squelette suivi d’une lecture complète compte comme économie négative (le net peut être négatif).",
			"savings.requests": "Solicitudes",
			"savings.cacheHit": "Tasa de aciertos de caché",
			"savings.actualCost": "Coste real (precios oficiales)",
			"savings.savedMoney": "Ahorro estimado (precio de entrada)",
			"savings.perSession": "Sesión",
			"savings.focus": "focus",
			"savings.degraded": "Persistance dégradée — statistiques en mémoire uniquement",
			"savings.persisted": "Persisté",
			"savings.pageNext": "Suivant",
			"savings.pagePrev": "Précédent",
			"savings.sessions": "Registre des sessions",
			"savings.money": "Argent économisé (pondéré cache)",
			"savings.cumulative": "Cumulé (sur N appels)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "Utilisation du LLM pour la compression",
			"llm.recommend": "La compression, le pliage de fin de tour et l’estimateur appellent tous un LLM. Préférez un point de terminaison local ou auto-hébergé sur le LAN compatible OpenAI — Ollama, LM Studio, llama.cpp auto-hébergé, vLLM, SGLang, Strata, Ninfer et runtimes similaires — pour que chaque découpe ne consomme ni tokens ni frais de conversation.",
			"llm.status": "Estimateur : {estimator} · Pliage de fin de tour : {fold}",
			"llm.route.off": "non configuré (règles seules / carte mécanique, aucun appel LLM)",
			"llm.route.host": "modèle hôte {route} (partage provider/model avec la conversation ; consomme les tokens de conversation)",
			"llm.route.direct": "point de terminaison direct {route} (local recommandé)",
			"llm.hostWarning": "Un canal reste sur le modèle hôte : la compression et la conversation partagent un même provider/model, chaque découpe/pliage dépense des tokens et des frais de conversation.",
			"llm.foldHint": "Les deux paliers de pliage viennent de la configuration de déploiement : sediment.foldMode: direct avec foldBaseUrl + foldStrata* (≤2K d’entrée) et foldLocal35* (2–8K d’entrée).",
			"estimator.hostWarning": "Le canal hôte partage provider/model avec la conversation : les appels de l’estimateur dépensent tokens et frais de conversation. Préférez un point de terminaison local direct.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Reprise de la compaction complète",
			"takeover.title": "Reprise de la compaction complète : bandes et limite de rétention",
			"takeover.description": "Prend en charge la compaction globale de l'Hôte : dès une fenêtre de 400k, le déclenchement suit des bandes absolues et la fin est conservée mot pour mot jusqu'au nombre de tokens configuré, alignée sur une coupure naturelle. Désactivé = comportement de l'Hôte, à l'identique.",
			"takeover.digestLabel": "Digest par tour (interrupteur principal)",
			"takeover.digestHint": "Désactivé, la ligne reste identique à celle de l'Hôte ; seul ACTIVÉ la remplace par le moteur de ce plugin (redémarrage requis).",
			"takeover.switchLabel": "Reprendre la compaction complète",
			"takeover.dangerConfirm": "Le point de déclenchement et la limite de rétention deviennent la décision de ce plugin, plus le ratio de 80 % de l'Hôte. Activer ?",
			"takeover.switchHint": "Désactivé = retour immédiat à l'Hôte (retour sans coût) ; activé = bandes immédiates, configuration de ligne après redémarrage.",
			"takeover.triggerLabel": "Bande de pression (tokens)",
			"takeover.urgentLabel": "Bande forcée (tokens)",
			"takeover.upgradeLabel": "Autoriser l'élévation à 500k",
			"takeover.upgradeDanger": "Inhabituel : réservé aux fenêtres confirmées bien au-dessus de 400k ; sans cette case, une bande forcée au-delà de 400000 est refusée.",
			"takeover.upgradeRequired": "Une bande forcée au-delà de 400000 exige d'abord « Autoriser l'élévation à 500k »",
			"takeover.urgentAboveTrigger": "La bande forcée doit être supérieure à la bande de pression",
			"takeover.retainLabel": "Fin conservée mot pour mot (tokens)",
			"takeover.headroomLabel": "Réserve pour une sortie (tokens)",
			"takeover.ratioLabel": "Seuil de ratio (%)",
			"takeover.ratioFollow": "Vide = suivre le curseur Auto Compact",
			"takeover.snapLabel": "Alignement de la limite de rétention",
			"takeover.snap.natural": "Coupure naturelle (recommandé)",
			"takeover.snap.round": "Début d'un tour complet",
			"takeover.snap.off": "Aucun alignement",
			"takeover.coverageLabel": "La bande de pression exige la couverture du digest",
			"takeover.coverageHint": "Sous le seuil de couverture, il attend ; seule la bande forcée prend le chemin coûteux (économie). La bande forcée l'ignore.",
			"takeover.throttleLabel": "Intervalle minimal entre compactions forcées (ms)",
			"takeover.maxPerTurnLabel": "Compactions par tour (max)",
			"takeover.restartHint": "Le seuil de ratio et la réserve sont écrits dans la ligne de composition et nécessitent un redémarrage ; bandes et limite de rétention s'appliquent aussitôt.",
			"takeover.notSidecar": "Ce n'est pas un sidecar : cela remplace l'entrée du moteur de compaction de l'Hôte. Désactivez pour revenir.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "niveau lean (economie)",
			"lean.title": "niveau lean : seuil / surface d'outils / prompts",
			"lean.description": "Aucun prompt ajoute, aucun PTC force : ce niveau n'utilise que des mecanismes deja offerts par l'hote - un seuil de ratio plus tot, le retrait d'outils et la mise a zero des deux sections de guidage propres.",
			"lean.surfaceLabel": "S'applique a",
			"lean.surface.auto": "auto (profil economie)",
			"lean.surface.on": "forcer actif",
			"lean.surface.off": "forcer inactif",
			"lean.surfaceHint": "auto = uniquement sur le profil economie ; on/off le force. Actif, lean remplace les bandes 350k/400k de la prise en charge : les deux s'excluent.",
			"lean.ratioLabel": "Ratio de compactage",
			"lean.promptFreeLabel": "Sans prompts",
			"lean.promptFreeHint": "N'enregistre aucune des deux sections permanentes et retire la note PTC des descriptions (les outils restent appelables).",
			"lean.immediateLabel": "Seuil immediat",
			"lean.immediateHint": "Desactive (defaut) ecrit le seuil dans la config de ligne (redemarrage) ; active, il le remplace a l'execution.",
			"lean.noPtcLabel": "Ne jamais forcer PTC",
			"lean.noPtcHint": "N'appelle jamais presentAs : un deploiement PTC garde sa presentation.",
			"lean.denyLabel": "Liste d'exclusion des outils",
			"lean.denyHint": "Seuls les outils herites (global/ancetre) peuvent etre retires ; un nom enregistre dans le scope de l'agent est signale plus bas comme non retirable. Les noms inconnus sont ignores avec un avertissement.",
			"lean.restartHint": "Moment : le seuil vit dans la config de ligne (redemarrage) ; le retrait et les prompts s'appliquent a l'assemblage suivant.",
			"lean.notSidecar": "Ce n'est pas un sidecar : il reutilise le moteur de compactage et le registre de l'hote, et ne remet a zero que le cout fixe en profil economie.",
			"group.segment": "Précondensation par point de rupture (cache / dépôt)",
			"segment.title": "Précondensation : précalcul / dépôt / bornes de cache",
			"segment.description": "Dès qu'un point de rupture apparaît, le segment est condensé en arrière-plan en une carte (calcul seulement, aucune écriture) ; le remplacement n'a lieu qu'au moment du dépôt. Toutes les bornes de coût sont ici : entrées de cache, taille minimale et cartes par tour.",
			"segment.precomputeLabel": "Activer le précalcul (interrupteur principal)",
			"segment.precomputeHint": "Désactivé : le pipeline ne tourne pas et les autres champs sont sans effet.",
			"segment.applyAtLabel": "Moment du dépôt",
			"segment.applyAt.turn-end": "Fin de tour (par défaut, carte de tour entier)",
			"segment.applyAt.pre-step": "Avant l'étape suivante (remplacement anticipé)",
			"segment.applyAt.off": "Sans dépôt (précalcul seul)",
			"segment.applyAtHint": "Seul pre-step remplace réellement le contexte en avance ; turn-end ne fait que comptabiliser en fin de tour.",
			"segment.minTokensLabel": "Taille minimale compactable (jetons)",
			"segment.maxPerTurnLabel": "Cartes par tour (max)",
			"segment.ttlLabel": "Durée de vie du cache (ms)",
			"segment.cacheMaxLabel": "Entrées en cache par session (max)",
			"segment.diskCacheLabel": "Copier les brouillons sur disque",
			"segment.diskCacheHint": "Réutilisables après redémarrage ; les lignes expirées ou corrompues sont ignorées.",
			"segment.gateLabel": "Seuil de coût du cache",
			"segment.gate.strict": "strict (pre-step seulement)",
			"segment.gate.off": "off (sans seuil)",
			"segment.gateHint": "strict ne s'applique qu'au niveau pre-step : même un succès de cache doit rester bon marché.",
			"segment.restartHint": "Chronologie : l'interrupteur et les seuils s'appliquent au prochain assemblage ; la configuration de ligne déjà écrite exige un redémarrage.",
			"segment.notSidecar": "Ce n'est pas un sidecar : le précalcul réutilise le moteur de compactage de l'hôte et dépose via la même transaction.",
			"lean.masked": "retire",
			"lean.unmaskable": "non retirable (scope agent ou reserve)",
			"lean.unknown": "inconnu (ignore)",
			"lean.pending": "non applique",
			"lean.maskUnavailable": "pas encore de lecture (rien retire dans cette session)"
		};
		//#endregion
		//#region src/client/locales/it.ts
		/** Italian copy matching every simplified Chinese selector key. */
		const it = {
			"nav": "Selettore di compressione del contesto",
			"settings.title": "Selettore di compressione del contesto",
			"settings.description": "Scegli un profilo di compressione per la sessione corrente e configura i parametri che offre.",
			"label": "Compressione del contesto",
			"status.loading": "Caricamento",
			"status.unavailable": "Non disponibile",
			"status.presetUnavailable": "Il preset di questa sessione non fornisce la compressione del contesto, oppure la disponibilità non è ancora confermata.",
			"status.minimalUnavailable": "La modalità minima non carica la compressione del contesto per questa sessione: il selettore resta spento e vale il comportamento nativo di Harness. Passa a Standard, PTC / Coding, Creativa o a un preset personalizzato compatibile per configurarlo.",
			"status.saveFailed": "Salvataggio non riuscito. Riprova.",
			"pricing.disclosure": "Prezzi ufficiali DeepSeek verificati il 2026-08-25. Ore di picco lun–ven 09:00–12:00 e 14:00–18:00 (Asia/Shanghai); altrimenti ore non di picco. Le richieste a cavallo dei limiti usano un intervallo di costo.",
			"profile.balanced": "Bilanciato",
			"profile.cache-strict": "Cache Strict (protezione del prefisso)",
			"profile.savings": "Risparmio",
			"profile.adaptive": "Adattivo (costo prudente)",
			"profile.tokenpilot-inspired": "Ispirato a TokenPilot",
			"profile.ptc": "PTC / modalità codice (assoluto)",
			"detail.ptc": "Soglie assolute indipendenti dalla finestra per la modalità codice e sessioni con molti risultati piccoli; l’invecchiamento della cronologia parte al superamento della soglia, soglie modificabili separatamente",
			"estimator.title": "Stimatore (opzionale)",
			"estimator.description": "Un piccolo modello ausiliario stima senza esempi se le vecchie letture di file sono probabilmente ancora referenziate; solo consultivo per l’invecchiamento della cronologia. Senza configurazione o in caso di errore si ripiega sul solo comportamento a regole.",
			"estimator.mode": "Canale",
			"estimator.mode.off": "Disattivato (solo regole)",
			"estimator.mode.host": "Modello host (riusa i provider configurati)",
			"estimator.mode.direct": "Endpoint compatibile OpenAI diretto",
			"estimator.inactive": "Lo stimatore esiste solo nel profilo Ispirato a TokenPilot: le opzioni di preset di quel profilo (puntatori di deduplica, localizzatori di riassunto, semantica dello stato di lettura e il canale dello stimatore) non vengono mai unite in un altro profilo, quindi il profilo attuale «{profile}» non ha un canale dello stimatore da configurare. Seleziona Ispirato a TokenPilot e questa sezione offrirà la scelta del canale — riutilizzare i provider configurati (modello host) o un endpoint compatibile OpenAI diretto.",
			"estimator.provider": "Provider",
			"estimator.provider.placeholder": "Vuoto segue il modello predefinito della sessione; scegli dal menu o digita un id personalizzato",
			"estimator.model.placeholder": "Vuoto segue il modello predefinito della sessione; scegli dal menu o digita un id personalizzato",
			"estimator.hostReuse": "Il canale host riusa i provider e le credenziali già configurati in DSH: nessuna chiave API necessaria — e qui non ne viene accettata alcuna.",
			"estimator.hostRoute": "Route effettiva: {route}.",
			"estimator.hostUnresolved": "non ancora determinato (scegli un modello predefinito nelle impostazioni DSH, o indica qui un provider e un modello)",
			"estimator.baseUrl": "URL di base dell’endpoint (/v1)",
			"estimator.model": "Modello",
			"estimator.apiKey": "Chiave API (sola scrittura, mai mostrata)",
			"estimator.apiKey.placeholder": "Digita la chiave dell’endpoint; esci dal campo per salvare",
			"estimator.apiKey.set": "Impostata · digita un nuovo valore per sovrascriverla",
			"estimator.apiKey.clear": "Cancella",
			"estimator.apiKey.overwrite": "Un segreto è salvato; digita un nuovo valore ed esci dal campo per sovrascriverlo.",
			"detail.tokenpilot-inspired": "Sovrapposto a Bilanciato: puntatori di deduplica, esenzione dal recupero, localizzatori di riassunto, stabilizzazione del prefisso e semantica dello stato di lettura; lo stimatore richiede un endpoint configurato a parte",
			"profile.custom": "Personalizzato / Sperimentale",
			"profile.native": "Riferimento nativo",
			"profile.off": "Plugin disattivato",
			"profile.current": "Profilo attuale",
			"detail.balanced": "Riduce in modo deterministico i risultati freschi dei tool; invecchia i risultati vecchi alle soglie alte",
			"detail.cache-strict": "Invecchia la cronologia inviata solo sotto pressione di capacità confermata; i hit della cache del provider restano best-effort",
			"detail.savings": "Usa obiettivi più piccoli e invecchia prima i vecchi risultati dei tool; una richiesta più economica non è garantita",
			"detail.adaptive": "Usa Fresh/Aggregate di Bilanciato; invecchia la cronologia solo se l’uso ufficiale adiacente e i prezzi ufficiali correnti provano un risparmio netto",
			"detail.custom": "Scegli le fasi implementate e le soglie misurate per le nuove sessioni",
			"detail.native": "Usa solo la potatura inizio/coda nativa di Harness",
			"detail.off": "Disattiva il selettore deterministico; l’auto-compact nativo resta configurato a parte",
			"autoCompact.title": "Soglia di attivazione di Auto Compact",
			"autoCompact.description": "L’Auto Compact pilotato dal modello si attiva quando l’occupazione della richiesta supera questa soglia. Gli attivatori History del profilo standard, il recupero minimo e la coda recente seguono la soglia; le modifiche valgono solo per le nuove sessioni.",
			"autoCompact.inputLabel": "Soglia Auto Compact (%)",
			"autoCompact.sliderLabel": "Cursore della soglia Auto Compact",
			"autoCompact.quick": "Valori rapidi",
			"autoCompact.riskLow": "Sotto la fascia consigliata: attivare prima aumenta le chiamate di riassunto e le ricostruzioni del prefisso.",
			"autoCompact.riskHigh": "Sopra la fascia consigliata: la capacità del contesto è condivisa da richieste e output, attivare dopo riduce il margine per singole grandi uscite, reasoning e schemi dei tool.",
			"autoCompact.invalid": "La soglia Auto Compact deve essere un intero tra 50 e 90.",
			"autoCompact.save": "Salva la soglia Auto Compact",
			"autoCompact.summaryHint": "Soglia Auto Compact: {percent}%. Modificabile nelle impostazioni.",
			"codeSkeleton.title": "Compressione a scheletro del codice (opt-in)",
			"codeSkeleton.description": "Interruttore ortogonale, indipendente dai profili sopra. Attivato, un risultato tool di codice sorgente sovradimensionato prova prima uno scheletro che conserva import e dichiarazioni (corpi omessi, righe di errore tenute) e, in caso di fallimento, ripiega sulla potatura della testa originale. Richiede il tokenizer esatto; vale solo per le nuove sessioni.",
			"codeSkeleton.enabled": "Compressione a scheletro del codice",
			"codeSkeleton.enabled.on": "Attivato",
			"codeSkeleton.enabled.off": "Disattivato (predefinito)",
			"sediment.title": "Sedimentazione di fine turno (sperimentale)",
			"sediment.description": "Se attiva, ogni turno completato sostituisce il suo intervallo di chiamate tool con una carta di sedimentazione durevole (righe di errore letterali + elenchi file/scheletri di codice + statistiche di omissione), riducendo la finestra e rinviando la compattazione ufficiale. Nota: i messaggi sostituiti escono dalla vista del transcript (gli originali restano nel log di sessione e sono recuperabili tramite i numeri di sequenza della carta); vale solo per le nuove sessioni.",
			"sediment.enabled": "Sedimentazione di fine turno",
			"sediment.enabled.on": "Attiva",
			"sediment.enabled.off": "Disattiva (predefinito)",
			"monitor.fab.title": "Monitor compressione",
			"monitor.panel.title": "Monitor compressione",
			"monitor.panel.net": "Sessione netto Δ",
			"monitor.panel.gross": "Sessione lordo Δ",
			"monitor.panel.offsets": "Compensazioni Δ",
			"monitor.panel.totalNet": "Netto totale (tutto)",
			"monitor.panel.totalGross": "Lordo totale (tutto)",
			"monitor.panel.totalOffsets": "Compensazioni totali",
			"monitor.panel.compositionBackfill": "stima retroattiva",
			"monitor.panel.cumulative": "Cumulato (N chiamate)",
			"monitor.panel.money": "Stima risparmio",
			"monitor.panel.composition": "Come risparmia (per percorso)",
			"monitor.panel.compositionScope": "Sessione compressa recente",
			"monitor.panel.context": "Occupazione del contesto",
			"monitor.panel.suggest": "Occupazione del contesto al {pct}% — vicini alla zona di dimenticanza catastrofica; consigliato comprimere o tagliare la cronologia",
			"monitor.panel.cacheHit": "Tasso di hit della cache",
			"monitor.panel.cost": "Costo (effettivo / stimo)",
			"monitor.panel.sedimentCuts": "Tagli di sedimentazione",
			"monitor.panel.sedimentConservative": "Sedimentazione: modalità conservativa (feedback su risparmio netto)",
			"monitor.panel.stale": "Snapshot non raggiungibile — ultimi dati",
			"monitorPanel.title": "Pannello di monitoraggio compressione",
			"monitorPanel.description": "Quando attivo, accanto all'area di input appare una bolla flottante trascinabile — aprila per osservare lo stato di compressione in tempo reale: risparmio netto (base esatta), tasso di hit della cache, stima dei costi, la soglia del riepilogo di intento del turno e le compensazioni recenti. Il pannello può ignorare temporaneamente l'interruttore del riepilogo di intento della sessione corrente. Le statistiche sono persistite in SQLite e sopravvivono al riavvio dell'host.",
			"monitorPanel.enabled": "Pannello di monitoraggio",
			"monitorPanel.enabled.on": "On",
			"monitorPanel.enabled.off": "Off (predefinito)",
			"custom.title": "Politica personalizzata",
			"custom.settingsHint": "Modifica i parametri dettagliati in Impostazioni > Selettore di compressione del contesto.",
			"custom.sessionScope": "Le modifiche salvate si applicano quando l’attuale runtime di compressione osserva una Sessione per la prima volta. Una Sessione già osservata da quel runtime mantiene la sua politica congelata.",
			"custom.measurement": "Prima il tokenizer DeepSeek esatto; altrimenti stima del tokenizer con calibrazione di riserva. Mai chars/4. L’attribuzione della cache resta sconosciuta.",
			"custom.unit": "Unità canonica",
			"custom.unit.tokens": "Token",
			"custom.unit.contextPercent": "Percentuale del contesto",
			"custom.enabled": "Attivo",
			"custom.enabled.on": "Attivato",
			"custom.enabled.off": "Disattivato",
			"custom.fresh.enabled": "Attiva Fresh",
			"custom.fresh.trigger": "Trigger Fresh",
			"custom.fresh.target": "Obiettivo Fresh",
			"custom.aggregate.enabled": "Attiva Aggregate",
			"custom.aggregate.trigger": "Trigger Aggregate",
			"custom.aggregate.target": "Obiettivo Aggregate",
			"custom.history.enabled": "Attiva History",
			"custom.history.trigger": "Trigger History",
			"custom.history.keepRecentToolCalls": "Chiamate ai tool recenti protette",
			"custom.history.keepRecentTokens": "Coda recente dei risultati dei tool protetta",
			"custom.history.minReclaim": "Recupero minimo",
			"custom.prefixPolicy": "Politica del prefisso inviato",
			"custom.prefixPolicy.preserve": "Conserva finché non c’è pressione di capacità",
			"custom.prefixPolicy.pressureBreak": "Consenti l’invecchiamento ordinario della cronologia",
			"custom.experimental": "Sperimentale: questi controlli servono solo al profilo personalizzato e non vengono mai aggiunti ai profili standard.",
			"custom.tailTrim.enabled": "Attiva TailTrim (sperimentale)",
			"custom.tailTrim.trigger": "Trigger TailTrim",
			"custom.tailTrim.warning": "TailTrim richiede il tokenizer esatto e sostituisce al massimo un gruppo completo, concluso e senza errori composto solo da tool con un riferimento recuperabile. Condivide con History le chiamate ai tool recenti protette, la coda recente dei risultati dei tool protetta e il recupero minimo. Riscrive un prefisso inviato e può ridurre i hit della cache.",
			"custom.save": "Salva la politica personalizzata",
			"custom.reset": "Reimposta la politica personalizzata",
			"custom.invalid": "I valori della politica personalizzata non sono validi.",
			"savings.title": "Risparmi (questo processo)",
			"savings.netExact": "Risparmio netto (base esatta)",
			"savings.netEstimated": "Risparmio netto (base stimata)",
			"savings.gross": "Risparmio lordo (alla pubblicazione)",
			"savings.offsets": "Compensazioni (contenuto compresso e poi riletto per intero)",
			"savings.empty": "Nessuna compressione — il risparmio netto appare dopo la prima riduzione.",
			"savings.basisExact": "esatta",
			"savings.basisEstimated": "stimata",
			"savings.basisNote": "Le basi sono riportate separatamente, mai miste: esatta = tokenizer DeepSeek; stimata = chars/4. Uno scheletro seguito dalla lettura completa conta come risparmio negativo (il netto può scendere sotto zero).",
			"savings.requests": "Requêtes",
			"savings.cacheHit": "Taux de cache",
			"savings.actualCost": "Coût réel (tarifs officiels)",
			"savings.savedMoney": "Économie estimée (prix d’entrée)",
			"savings.perSession": "Session",
			"savings.focus": "focus",
			"savings.degraded": "Persistenza degradata — statistiche solo in memoria",
			"savings.persisted": "Persistito",
			"savings.pageNext": "Avanti",
			"savings.pagePrev": "Indietro",
			"savings.sessions": "Registro sessioni",
			"savings.money": "Denaro risparmiato (ponderato cache)",
			"savings.cumulative": "Cumulato (su N chiamate)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "Uso dell’LLM per la compressione",
			"llm.recommend": "Compressione, piegatura di fine turno e stimatore chiamano tutti un LLM. Preferisci un endpoint locale o self-hosted in LAN compatibile OpenAI — Ollama, LM Studio, llama.cpp self-hosted, vLLM, SGLang, Strata, Ninfer e runtime simili — così ogni taglio non consuma token o costi della conversazione.",
			"llm.status": "Stimatore: {estimator} · Piegatura di fine turno: {fold}",
			"llm.route.off": "non configurato (solo regole / carta meccanica, nessuna chiamata LLM)",
			"llm.route.host": "modello host {route} (condivide provider/model con la conversazione; consuma token della conversazione)",
			"llm.route.direct": "endpoint diretto {route} (locale consigliato)",
			"llm.hostWarning": "Un canale è ancora sul modello host: compressione e conversazione condividono lo stesso provider/model, ogni taglio/piegatura spende token e costi della conversazione.",
			"llm.foldHint": "I due livelli di piegatura vengono dalla configurazione di deployment: sediment.foldMode: direct con foldBaseUrl + foldStrata* (input ≤2K) e foldLocal35* (input 2–8K).",
			"estimator.hostWarning": "Il canale host condivide provider/model con la conversazione: le chiamate dello stimatore spendono token e costi. Preferisci un endpoint locale diretto.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Presa in carico della compressione completa",
			"takeover.title": "Presa in carico della compressione completa: bande e limite di conservazione",
			"takeover.description": "Prende in carico la compressione globale dell'Host: con una finestra di 400k o più l'attivazione segue le bande assolute e la coda resta letterale fino al numero di token configurato, agganciata a un punto di rottura naturale. Spento = comportamento dell'Host, identico.",
			"takeover.digestLabel": "Digest per turno (interruttore principale)",
			"takeover.digestHint": "Spento lascia la riga identica a quella dell'Host; solo ACCESO la sostituisce con il motore di questo plugin (richiede riavvio).",
			"takeover.switchLabel": "Prendi in carico la compressione completa",
			"takeover.dangerConfirm": "Il punto di attivazione e il limite di conservazione diventano decisioni di questo plugin, non più il rapporto 80% dell'Host. Attivare?",
			"takeover.switchHint": "Spento torna subito all'Host (rollback senza costi); acceso applica subito le bande, la configurazione di riga dopo il riavvio.",
			"takeover.triggerLabel": "Banda di pressione (token)",
			"takeover.urgentLabel": "Banda forzata (token)",
			"takeover.upgradeLabel": "Consenti l'aumento a 500k",
			"takeover.upgradeDanger": "Insolito: solo per finestre confermate ben oltre 400k; senza questa spunta una banda forzata oltre 400000 viene rifiutata.",
			"takeover.upgradeRequired": "Una banda forzata oltre 400000 richiede prima «Consenti l'aumento a 500k»",
			"takeover.urgentAboveTrigger": "La banda forzata deve essere maggiore della banda di pressione",
			"takeover.retainLabel": "Coda conservata letteralmente (token)",
			"takeover.headroomLabel": "Riserva per una singola uscita (token)",
			"takeover.ratioLabel": "Soglia di rapporto (%)",
			"takeover.ratioFollow": "Vuoto = segui il cursore Auto Compact",
			"takeover.snapLabel": "Aggancio del limite di conservazione",
			"takeover.snap.natural": "Rottura naturale (consigliato)",
			"takeover.snap.round": "Inizio di un turno intero",
			"takeover.snap.off": "Nessun aggancio",
			"takeover.coverageLabel": "La banda di pressione richiede copertura del digest",
			"takeover.coverageHint": "Sotto la copertura attende; solo la banda forzata prende il percorso costoso (risparmio). La banda forzata lo ignora.",
			"takeover.throttleLabel": "Intervallo minimo tra compressioni forzate (ms)",
			"takeover.maxPerTurnLabel": "Compressioni per turno (max)",
			"takeover.restartHint": "La soglia di rapporto e la riserva finiscono nella riga di composizione e richiedono un riavvio; bande e limite di conservazione valgono subito.",
			"takeover.notSidecar": "Non è un sidecar: sostituisce la voce del motore di compressione dell'Host. Disattivalo per tornare indietro.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "livello lean (risparmio)",
			"lean.title": "livello lean: soglia / superficie strumenti / prompt",
			"lean.description": "Nessun prompt aggiunto, nessun PTC forzato: questo livello usa solo meccanismi gia offerti dall Host - una soglia di rapporto anticipata, il taglio della superficie strumenti e l azzeramento delle due sezioni guida proprie.",
			"lean.surfaceLabel": "Si applica a",
			"lean.surface.auto": "auto (profilo risparmio)",
			"lean.surface.on": "forza attivo",
			"lean.surface.off": "forza spento",
			"lean.surfaceHint": "auto = solo sul profilo risparmio; on/off lo forza. Attivo, lean sostituisce le bande 350k/400k della presa in carico: sono mutuamente esclusive.",
			"lean.ratioLabel": "Rapporto di compattazione",
			"lean.promptFreeLabel": "Senza prompt",
			"lean.promptFreeHint": "Non registra nessuna delle due sezioni permanenti e rimuove la nota PTC dalle descrizioni (gli strumenti restano richiamabili).",
			"lean.immediateLabel": "Soglia immediata",
			"lean.immediateHint": "Spento (predefinito) scrive la soglia nella config di riga (riavvio); acceso la sostituisce a runtime.",
			"lean.noPtcLabel": "Non forzare mai PTC",
			"lean.noPtcHint": "Non chiama mai presentAs: un deployment PTC mantiene la sua presentazione.",
			"lean.denyLabel": "Lista di esclusione strumenti",
			"lean.denyHint": "Solo gli strumenti ereditati (globale/antenato) possono essere rimossi; un nome registrato nello scope dell agente viene segnalato sotto come non rimovibile. I nomi sconosciuti sono saltati con un avviso.",
			"lean.restartHint": "Momento: la soglia vive nella config di riga (riavvio); taglio e prompt valgono al prossimo assemblaggio.",
			"lean.notSidecar": "Non e un sidecar: riusa il motore di compattazione e il registro dell Host, e azzera solo il costo fisso nel profilo risparmio.",
			"group.segment": "Precondensazione per punto di rottura (cache / atterraggio)",
			"segment.title": "Precondensazione: precalcolo / atterraggio / limiti di cache",
			"segment.description": "Appena compare un punto di rottura, il tratto viene condensato in background in una scheda (solo calcolo, nessuna scrittura); la sostituzione avviene solo al momento dell'atterraggio. Qui stanno tutti i limiti di costo: voci di cache, dimensione minima e schede per turno.",
			"segment.precomputeLabel": "Abilita il precalcolo (interruttore principale)",
			"segment.precomputeHint": "Spento significa che la pipeline non gira e gli altri campi non hanno effetto.",
			"segment.applyAtLabel": "Momento di atterraggio",
			"segment.applyAt.turn-end": "Fine turno (predefinito, scheda di turno intero)",
			"segment.applyAt.pre-step": "Prima del passo successivo (sostituzione anticipata)",
			"segment.applyAt.off": "Nessun atterraggio (solo precalcolo)",
			"segment.applyAtHint": "Solo pre-step sostituisce davvero il contesto in anticipo; turn-end lo registra solo a fine turno.",
			"segment.minTokensLabel": "Dimensione minima compattabile (token)",
			"segment.maxPerTurnLabel": "Schede per turno (max)",
			"segment.ttlLabel": "Durata della cache (ms)",
			"segment.cacheMaxLabel": "Voci di cache per sessione (max)",
			"segment.diskCacheLabel": "Copia le bozze su disco",
			"segment.diskCacheHint": "Riusabili dopo un riavvio; le righe scadute o corrotte sono ignorate.",
			"segment.gateLabel": "Soglia di costo della cache",
			"segment.gate.strict": "strict (solo pre-step)",
			"segment.gate.off": "off (nessuna soglia)",
			"segment.gateHint": "strict vale solo nel livello pre-step: anche un successo di cache deve essere conveniente.",
			"segment.restartHint": "Tempistica: l'interruttore e le soglie valgono al prossimo assemblaggio; la config di riga già scritta richiede riavvio.",
			"segment.notSidecar": "Non è un sidecar: il precalcolo riusa il motore di compattazione dell'Host e atterra nella stessa transazione.",
			"lean.masked": "rimosso",
			"lean.unmaskable": "non rimovibile (scope agente o riservato)",
			"lean.unknown": "sconosciuto (saltato)",
			"lean.pending": "non applicato",
			"lean.maskUnavailable": "lettura non ancora disponibile (nulla rimosso in questa sessione)"
		};
		//#endregion
		//#region src/client/locales/ja.ts
		/** Japanese copy matching every simplified Chinese selector key. */
		const ja = {
			"nav": "コンテキスト圧縮セレクター",
			"settings.title": "コンテキスト圧縮セレクター",
			"settings.description": "現在のセッションの圧縮プロファイルを選択し、プロファイルが提供するパラメーターを設定します。",
			"label": "コンテキスト圧縮",
			"status.loading": "読み込み中",
			"status.unavailable": "利用不可",
			"status.presetUnavailable": "このセッションのプリセットはコンテキスト圧縮を提供していないか、対応状況が未確認です。",
			"status.minimalUnavailable": "ミニマルモードのセッションではコンテキスト圧縮が読み込まれず、セレクターは実質オフとして Harness のネイティブ動作のみが適用されます。スタンダード、PTC / Coding、クリエイティブ、または対応するカスタムプリセットに切り替えると設定できます。",
			"status.saveFailed": "保存に失敗しました。もう一度お試しください。",
			"pricing.disclosure": "DeepSeek 公式価格は 2026-08-25 時点で確認。Asia/Shanghai の月〜金 09:00–12:00 および 14:00–18:00 がピーク時間帯、それ以外はオフピーク。境界をまたぐリクエストはコスト範囲で計算されます。",
			"profile.balanced": "バランス",
			"profile.cache-strict": "Cache Strict(プレフィックス保護)",
			"profile.savings": "節約",
			"profile.adaptive": "Adaptive(コスト重視)",
			"profile.tokenpilot-inspired": "TokenPilot モード",
			"profile.ptc": "PTC / コードモード（絶対）",
			"detail.ptc": "コードモードや小さな結果が多いセッション向けの、ウィンドウ非依存の絶対水位。履歴の圧縮は存量がしきい値を超えると開始し、しきい値は個別に編集可能",
			"estimator.title": "エスティメーター(任意)",
			"estimator.description": "小規模な補助モデルが、古いファイル読み取りにまだ参照価値があるかをゼロショットで判定します。履歴エージングの補助 only で、未設定や障害時は自動的にルールのみの経路へ戻り、本流には影響しません。",
			"estimator.mode": "チャネル",
			"estimator.mode.off": "オフ(ルールのみ)",
			"estimator.mode.host": "ホストモデル(設定済みプロバイダーを再利用)",
			"estimator.mode.direct": "OpenAI 互換エンドポイントに直接接続",
			"estimator.inactive": "エスティメーターは「TokenPilot モード」プロファイル専用です。同プロファイルのプリセットオプション(重複排除ポインター、サマリーロケーター、読み取り状態セマンティクス、エスティメーターチャネル)は他のプロファイルにマージされないため、現在のプロファイル「{profile}」では設定できるエスティメーターチャネルがありません。「TokenPilot モード」を選ぶとこのセクションに「チャネル」選択が現れ、設定済みプロバイダーの再利用(ホストモデル)か OpenAI 互換エンドポイントへの直接接続を選べます。",
			"estimator.provider": "プロバイダー",
			"estimator.provider.placeholder": "空欄ならセッションの既定モデルに従います。ドロップダウンから選択するか任意の ID を入力",
			"estimator.model.placeholder": "空欄ならセッションの既定モデルに従います。ドロップダウンから選択するか任意の ID を入力",
			"estimator.hostReuse": "ホストチャネルは DSH で設定済みのプロバイダーと資格情報をそのまま再利用するため、API キーは不要です。このチャネルでは API キーを受け付けません。",
			"estimator.hostRoute": "現在の経路:{route}。",
			"estimator.hostUnresolved": "未確定(DSH 設定で既定モデルを選ぶか、ここでプロバイダーとモデルを指定してください)",
			"estimator.baseUrl": "エンドポイントベース URL(/v1)",
			"estimator.model": "モデル",
			"estimator.apiKey": "API キー(書き込み専用、表示されません)",
			"estimator.apiKey.placeholder": "エンドポイントキーを入力。フォーカスを外すと保存",
			"estimator.apiKey.set": "設定済み · 新しい値を入力すると上書き",
			"estimator.apiKey.clear": "クリア",
			"estimator.apiKey.overwrite": "シークレット値が保存されています。新しい値を入力してフォーカスを外すと上書きされます。",
			"detail.tokenpilot-inspired": "バランスに追加で:重複排除ポインター、リカバリー免除、サマリーロケーター、プレフィックス安定化、読み取り状態セマンティクス。エスティメーターは別途エンドポイント設定が必要",
			"profile.custom": "Custom / 実験モード",
			"profile.native": "ネイティブ比較",
			"profile.off": "プラグイン オフ",
			"profile.current": "現在の選択",
			"detail.balanced": "新しいツール結果を決定論的に削減。高水位で古い結果をエージング",
			"detail.cache-strict": "確認済みの容量プレッシャー時のみ送信済み履歴をエージング。プロバイダーキャッシュ命中は best-effort のまま",
			"detail.savings": "より小さい目標値を使い、古いツール結果を早めにエージング。毎回のリクエストが安くなる保証はありません",
			"detail.adaptive": "Fresh / Aggregate はバランスと同一。直前の公式 usage と現在の公式価格で履歴圧縮が明確に得になる場合のみ履歴をエージングし、それ以外は保持",
			"detail.custom": "新しいセッションについて、実装済みの圧縮段階と計測しきい値を選択",
			"detail.native": "Harness のネイティブ先頭/末尾プルーナーのみを使用",
			"detail.off": "決定論的セレクターを無効化。ネイティブ auto-compact は Harness の設定に従います",
			"autoCompact.title": "Auto Compact トリガー水位",
			"autoCompact.description": "モデル駆動の Auto Compact は、リクエスト使用量がこの水位を超えると発火します。調整すると、スタンダードプロファイルの History トリガー・最小回収量・直近テールが水位に連動します。変更は新しいセッションにのみ適用されます。",
			"autoCompact.inputLabel": "Auto Compact しきい値(%)",
			"autoCompact.sliderLabel": "Auto Compact しきい値スライダー",
			"autoCompact.quick": "クイック値",
			"autoCompact.riskLow": "推奨範囲未満:早い発火は要約呼び出しとプレフィックス再構築を増やします。",
			"autoCompact.riskHigh": "推奨範囲超:コンテキスト容量はリクエストと出力で共有されます。発火が遅いと単一の大出力・推論・ツールスキーマの余裕が減ります。",
			"autoCompact.invalid": "Auto Compact しきい値は 50〜90 の整数である必要があります。",
			"autoCompact.save": "Auto Compact しきい値を保存",
			"autoCompact.summaryHint": "Auto Compact しきい値:{percent}%。設定から変更できます。",
			"codeSkeleton.title": "コードスケルトン圧縮(オプトイン)",
			"codeSkeleton.description": "上のプロファイルとは独立したオーソゴナルなスイッチ。有効にすると、初回露出した超大サイズのソースコード系ツール結果は、まずインポートと宣言を残すスケルトン(関数本体を省略しエラー行を保持)を試み、失敗時は元のヘッド プルーニングへ自動フォールバックします。正確なトークナイザーが必要で、変更は新しいセッションにのみ適用されます。",
			"codeSkeleton.enabled": "コードスケルトン圧縮",
			"codeSkeleton.enabled.on": "オン",
			"codeSkeleton.enabled.off": "オフ(既定)",
			"sediment.title": "ターン末尾沈降（実験的）",
			"sediment.description": "有効にすると、正常終了した各ターンでそのツール呼び出し区間が永続的な沈降カード（エラー原文の逐語引用 + ファイル一覧/コードスケルトン + 省略統計）に置き換わり、ウィンドウ占有を抑え公式圧縮を遅らせます。注意：置き換えられた元メッセージは会話ビューから消えます（原文はセッションログに残り、カード内の番号でリトリーバルツールにより復元可能）。新規セッションのみに適用。",
			"sediment.enabled": "ターン末尾沈降",
			"sediment.enabled.on": "オン",
			"sediment.enabled.off": "オフ（デフォルト）",
			"monitor.fab.title": "圧縮モニター",
			"monitor.panel.title": "圧縮モニター",
			"monitor.panel.net": "セッション純節約 Δ",
			"monitor.panel.gross": "セッション粗節約 Δ",
			"monitor.panel.offsets": "再検索相殺 Δ",
			"monitor.panel.totalNet": "総純節約(全セッション)",
			"monitor.panel.totalGross": "総粗節約(全セッション)",
			"monitor.panel.totalOffsets": "総相殺(全セッション)",
			"monitor.panel.compositionBackfill": "バックフィル推定",
			"monitor.panel.cumulative": "累計(N call)",
			"monitor.panel.money": "節約見積",
			"monitor.panel.composition": "内訳(圧縮経路別)",
			"monitor.panel.compositionScope": "最新の圧縮セッション",
			"monitor.panel.context": "コンテキスト占有",
			"monitor.panel.suggest": "コンテキスト占有が {pct}% に達しました——壊滅的忘却ゾーンに近づいています。圧縮または履歴の削減を推奨",
			"monitor.panel.cacheHit": "キャッシュ ヒット率",
			"monitor.panel.cost": "コスト（実績 / 節約概算）",
			"monitor.panel.sedimentCuts": "沈降カット数",
			"monitor.panel.sedimentConservative": "沈降：保守モード（正味節約の負帰還）",
			"monitor.panel.stale": "スナップショット到達不能——前回データを表示",
			"monitorPanel.title": "圧縮モニター パネル",
			"monitorPanel.description": "有効にすると、入力欄のそばにドラッグできるフローティング バブルが現れます。開くとライブの圧縮状態を監視できます。正味節約（正確 basis）、キャッシュ ヒット率、コスト概算、ターン末尾インテント要約ゲート、最近の相殺。パネルから現セッションのインテント要約スイッチを一時的に上書きできます。統計は SQLite に永続化され、ホスト再起動後も保持されます。",
			"monitorPanel.enabled": "モニター パネル",
			"monitorPanel.enabled.on": "オン",
			"monitorPanel.enabled.off": "オフ（既定）",
			"custom.title": "カスタムポリシー",
			"custom.settingsHint": "詳細パラメーターは「設定 > コンテキスト圧縮セレクター」で編集してください。",
			"custom.sessionScope": "保存した変更は、現在の圧縮ランタイムが次に Session を初めて観測したときに適用されます。そのランタイムに既に観測された Session は凍結済みポリシーを使い続けます。",
			"custom.measurement": "まず正確な DeepSeek トークナイザーを使い、利用できない場合はキャリブレーション付き tokenizer estimate へフォールバックします。chars/4 は決して使用しません。キャッシュ帰属は依然不明です。",
			"custom.unit": "正規単位",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "コンテキスト パーセント",
			"custom.enabled": "有効化",
			"custom.enabled.on": "オン",
			"custom.enabled.off": "オフ",
			"custom.fresh.enabled": "Fresh を有効化",
			"custom.fresh.trigger": "Fresh トリガー",
			"custom.fresh.target": "Fresh 目標値",
			"custom.aggregate.enabled": "Aggregate を有効化",
			"custom.aggregate.trigger": "Aggregate トリガー",
			"custom.aggregate.target": "Aggregate 目標値",
			"custom.history.enabled": "History を有効化",
			"custom.history.trigger": "History トリガー",
			"custom.history.keepRecentToolCalls": "保護する直近ツール呼び出し数",
			"custom.history.keepRecentTokens": "保護するツール結果テール",
			"custom.history.minReclaim": "最小回収量",
			"custom.prefixPolicy": "送信済みプレフィックスポリシー",
			"custom.prefixPolicy.preserve": "容量プレッシャー時のみ改変",
			"custom.prefixPolicy.pressureBreak": "通常の履歴エージングを許可",
			"custom.experimental": "実験的:以下の項目は Custom 専用で、標準プロファイルには決して追加されません。",
			"custom.tailTrim.enabled": "TailTrim を有効化(実験的)",
			"custom.tailTrim.trigger": "TailTrim トリガー",
			"custom.tailTrim.warning": "TailTrim は正確なトークナイザーが必要で、完全で終了済みかつエラーでないツールのみのグループを 1 つだけ回復可能な参照へ置き換えます。History と「保護する直近ツール呼び出し数」「保護するツール結果テール」「最小回収量」を共有します。送信済みプレフィックスを書き換えるため、キャッシュ命中が下がる可能性があります。",
			"custom.save": "カスタムポリシーを保存",
			"custom.reset": "カスタムポリシーをリセット",
			"custom.invalid": "カスタムポリシーの値が不正です。",
			"savings.title": "節約統計(このプロセス)",
			"savings.netExact": "純節約(正確口径)",
			"savings.netEstimated": "純節約(推定口径)",
			"savings.gross": "総節約(圧縮確定時)",
			"savings.offsets": "相殺(圧縮後に全文再読)",
			"savings.empty": "まだ圧縮がありません。最初の削減後に純節約が表示されます。",
			"savings.basisExact": "正確",
			"savings.basisEstimated": "推定",
			"savings.basisNote": "口径は分列し混算しません:正確 = DeepSeek トークナイザー、推定 = chars/4。スケルトン後に全文を読むと負の節約として計上されます(純額はマイナスになり得ます)。",
			"savings.requests": "Richieste",
			"savings.cacheHit": "Tasso di cache",
			"savings.actualCost": "Costo reale (prezzi ufficiali)",
			"savings.savedMoney": "Risparmio stimato (prezzo di input)",
			"savings.perSession": "Sessione",
			"savings.focus": "フォーカス",
			"savings.degraded": "永続化が降級中 — 統計はメモリのみ",
			"savings.persisted": "永続化済み",
			"savings.pageNext": "次へ",
			"savings.pagePrev": "前へ",
			"savings.sessions": "セッション台帳",
			"savings.money": "節約金額（キャッシュ加重）",
			"savings.cumulative": "累計（N コール）",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "圧縮での LLM 利用",
			"llm.recommend": "圧縮・ターン末尾の折り畳み・推定器はいずれも LLM を呼び出します。ローカルまたは LAN 内で自ホストした OpenAI 互換エンドポイント（Ollama、LM Studio、自ホスト llama.cpp、vLLM、SGLang、Strata、Ninfer など）を優先すると、毎回のトリムで会話のトークンや費用を消費しません。",
			"llm.status": "推定器：{estimator} · ターン末尾折り畳み：{fold}",
			"llm.route.off": "未設定（ルールのみ／機械カード、LLM 呼び出しなし）",
			"llm.route.host": "宿主モデル {route}（会話と provider/model を共有し、会話トークンを消費）",
			"llm.route.direct": "直接接続エンドポイント {route}（ローカル推奨）",
			"llm.hostWarning": "宿主モデルのままのチャネルがあります：圧縮と会話が同じ provider/model を共有し、トリム/折り畳みのたびに会話トークンと費用を消費します。",
			"llm.foldHint": "折り畳みの 2 段エンドポイントはデプロイ設定で指定します：sediment.foldMode: direct + foldBaseUrl + foldStrata*（≤2K 入力）と foldLocal35*（2〜8K 入力）。",
			"estimator.hostWarning": "宿主チャネルは会話と provider/model を共有します：推定呼び出しが会話トークンと費用を消費します。ローカル直接エンドポイントを推奨します。",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "全体圧縮の引き受け",
			"takeover.title": "全体圧縮の引き受け：閾値帯と保持境界",
			"takeover.description": "ホストの全体圧縮を引き受けます。ウィンドウが 400k 以上なら絶対的な帯で発動し（まず承圧帯で節約、強制帯で延命）、末尾は設定したトークン数まで逐語で保持し自然な区切りに吸着します。オフならホストの挙動そのままです。",
			"takeover.digestLabel": "ターン単位 digest（主スイッチ）",
			"takeover.digestHint": "オフなら行はホストと完全に同一。オンにしたときだけ本プラグインのエンジンに置き換えます（再起動が必要）。",
			"takeover.switchLabel": "全体圧縮を引き受ける",
			"takeover.dangerConfirm": "発動点と保持境界がホストの 80% 比率ではなく本プラグインの判断になります。有効化しますか？",
			"takeover.switchHint": "オフ＝即ホストへ戻る（無コストの切り戻し）。オン＝帯は即時、行の設定は再起動後。",
			"takeover.triggerLabel": "承圧帯（トークン）",
			"takeover.urgentLabel": "強制帯（トークン）",
			"takeover.upgradeLabel": "500k への引き上げを許可",
			"takeover.upgradeDanger": "非通常：400k を大きく超えると確認できた場合のみ。未チェックでは 400000 超の強制帯は拒否されます。",
			"takeover.upgradeRequired": "強制帯が 400000 を超えるには先に「500k への引き上げを許可」が必要です",
			"takeover.urgentAboveTrigger": "強制帯は承圧帯より大きくする必要があります",
			"takeover.retainLabel": "逐語で保持する末尾（トークン）",
			"takeover.headroomLabel": "1 回の出力の余裕（トークン）",
			"takeover.ratioLabel": "比率しきい値（%）",
			"takeover.ratioFollow": "空欄 = Auto Compact スライダーに従う",
			"takeover.snapLabel": "保持境界の吸着",
			"takeover.snap.natural": "自然な区切り（推奨）",
			"takeover.snap.round": "ターン冒頭",
			"takeover.snap.off": "吸着しない",
			"takeover.coverageLabel": "承圧帯に digest カバレッジを要求",
			"takeover.coverageHint": "カバレッジ不足なら待機し、強制帯でのみ高コスト経路を使います（節約）。強制帯はこの制限を受けません。",
			"takeover.throttleLabel": "強制圧縮の最小間隔（ms）",
			"takeover.maxPerTurnLabel": "1 ターンあたりの圧縮回数（最大）",
			"takeover.restartHint": "比率しきい値と出力の余裕は構成行に書き込まれるため再起動が必要です。帯と保持境界は即時反映されます。",
			"takeover.notSidecar": "これはサイドカーではありません。ホストの圧縮エンジン入口を置き換えます。オフにすれば戻ります。",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "lean 相当層（節約）",
			"lean.title": "lean 相当層：しきい値／ツール面／プロンプト",
			"lean.description": "プロンプトを足さず、PTC も強制しない：この層はホストが既に公開している仕組みだけを使います（早めの比率しきい値、ツール面の削減、自前の常駐ガイド2段のゼロ化）。",
			"lean.surfaceLabel": "適用範囲",
			"lean.surface.auto": "auto（節約プロファイル）",
			"lean.surface.on": "強制オン",
			"lean.surface.off": "強制オフ",
			"lean.surfaceHint": "auto = 節約プロファイルのみ。on/off は強制。lean 有効時は接管の 350k/400k 帯を置き換えます（両者は排他）。",
			"lean.ratioLabel": "圧縮しきい値の比率",
			"lean.promptFreeLabel": "プロンプトゼロ",
			"lean.promptFreeHint": "常駐ガイド2段を登録せず、説明から PTC 注記も外します（ツール自体は呼べます）。",
			"lean.immediateLabel": "しきい値を即時反映",
			"lean.immediateHint": "オフ（既定）は行 config に書き込み、再起動が必要。オンは実行時に上書きします。",
			"lean.noPtcLabel": "PTC を強制しない",
			"lean.noPtcHint": "presentAs を呼びません。PTC 配置はホストの提示をそのまま維持します。",
			"lean.denyLabel": "ツール面の除外リスト",
			"lean.denyHint": "削減できるのは継承層（グローバル／祖先）のツールだけです。エージェント自身の層にある名前は下で「削れない」と表示します。未知の名前は警告してスキップします。",
			"lean.restartHint": "反映時期：しきい値は行 config（再起動）。ツール面とプロンプトは次回の組み立てで即時。",
			"lean.notSidecar": "サイドカーではありません：ホストの圧縮エンジンとツール登録を再利用し、節約プロファイルで固定費だけをゼロにします。",
			"group.segment": "ブレークポイント事前圧縮（キャッシュ / 反映）",
			"segment.title": "事前圧縮：予計算 / 反映タイミング / キャッシュ上限",
			"segment.description": "ブレークポイントが現れると、その区間をバックグラウンドでカードに圧縮します（計算のみ、書き込みなし）。置換は反映タイミングでだけ行います。コスト上限はすべてここにあります：キャッシュ件数、最小区間サイズ、1ターンあたりの枚数。",
			"segment.precomputeLabel": "予計算を有効化（主スイッチ）",
			"segment.precomputeHint": "オフにするとパイプラインは動作せず、他の項目も効きません。",
			"segment.applyAtLabel": "反映タイミング",
			"segment.applyAt.turn-end": "ターン終了（既定、ターン全体カード）",
			"segment.applyAt.pre-step": "次のステップの前（先行置換）",
			"segment.applyAt.off": "反映しない（予計算のみ）",
			"segment.applyAtHint": "実際にコンテキストを先に置換するのは pre-step のみ。turn-end はターン終了時に記録するだけです。",
			"segment.minTokensLabel": "圧縮可能な最小サイズ（トークン）",
			"segment.maxPerTurnLabel": "1ターンあたりの最大枚数",
			"segment.ttlLabel": "キャッシュ寿命（ミリ秒）",
			"segment.cacheMaxLabel": "セッションあたりのキャッシュ上限",
			"segment.diskCacheLabel": "下書きをディスクに保存",
			"segment.diskCacheHint": "再起動後に再利用できます。期限切れや壊れた行は無効として扱います。",
			"segment.gateLabel": "キャッシュのコスト判定",
			"segment.gate.strict": "strict（pre-step のみ）",
			"segment.gate.off": "off（判定なし）",
			"segment.gateHint": "strict は pre-step 段だけに効きます。キャッシュ命中でも安くなければ置換しません。",
			"segment.restartHint": "タイミング：スイッチとしきい値は次回の組み立てで有効。書き込み済みの行設定は再起動が必要です。",
			"segment.notSidecar": "サイドカーではありません。予計算はホストの圧縮エンジンを再利用し、同じトランザクションで反映します。",
			"lean.masked": "削減済み",
			"lean.unmaskable": "削れない（エージェント層または予約名）",
			"lean.unknown": "不明（スキップ）",
			"lean.pending": "未適用",
			"lean.maskUnavailable": "読み戻し未取得（このセッションでは未削減）"
		};
		//#endregion
		//#region src/client/locales/ko.ts
		/** Korean copy matching every simplified Chinese selector key. */
		const ko = {
			"nav": "컨텍스트 압축 셀렉터",
			"settings.title": "컨텍스트 압축 셀렉터",
			"settings.description": "현재 세션의 압축 프로필을 선택하고 프로필이 제공하는 파라미터를 구성합니다.",
			"label": "컨텍스트 압축",
			"status.loading": "불러오는 중",
			"status.unavailable": "사용 불가",
			"status.presetUnavailable": "이 세션의 프리셋은 컨텍스트 압축을 제공하지 않거나, 아직 가용 여부가 확인되지 않았습니다.",
			"status.minimalUnavailable": "미니멀 모드의 세션에는 컨텍스트 압축이 로드되지 않아 셀렉터는 사실상 꺼진 것과 같으며, Harness 네이티브 동작만 유지됩니다. 스탠다드, PTC / Coding, 크리에이티브 또는 지원하는 커스텀 프리셋으로 전환하면 설정할 수 있습니다.",
			"status.saveFailed": "저장에 실패했습니다. 다시 시도해 주세요.",
			"pricing.disclosure": "DeepSeek 공식 가격표 기준일 2026-08-25. Asia/Shanghai 월–금 09:00–12:00, 14:00–18:00는 피크 시간대이며 그 외는 비피크입니다. 경계를 넘는 요청은 비용 범위로 처리됩니다.",
			"profile.balanced": "밸런스",
			"profile.cache-strict": "Cache Strict(접두사 보호)",
			"profile.savings": "절약",
			"profile.adaptive": "Adaptive(보수적 비용)",
			"profile.tokenpilot-inspired": "TokenPilot 모드",
			"profile.ptc": "PTC / 코드 모드(절대)",
			"detail.ptc": "코드 모드와 작은 결과가 많은 세션을 위한 창 독립적 절대 워터마크. 실시간 결과가 임계값을 넘으면 기록 정리가 시작되며, 임계값은 개별 편집 가능",
			"estimator.title": "추정기(선택 사항)",
			"estimator.description": "소형 보조 모델이 오래된 파일 읽기에 아직 참조 가치가 있는지 제로샷으로 판단합니다. 이력 에이징을 돕는 자문 전용 채널이며, 미설정 또는 실패 시 자동으로 규칙 전용 경로로 되돌아가므로 본 흐름에 영향을 주지 않습니다.",
			"estimator.mode": "채널",
			"estimator.mode.off": "끔(규칙 전용)",
			"estimator.mode.host": "호스트 모델(구성된 공급자 재사용)",
			"estimator.mode.direct": "OpenAI 호환 엔드포인트 직접 연결",
			"estimator.inactive": "추정기는 「TokenPilot 모드」 프로필에만 포함됩니다. 해당 프로필의 프리셋 옵션(중복 제거 포인터, 요약 로케이터, 읽기 상태 시맨틱, 추정기 채널)은 다른 프로필에 병합되지 않으므로, 현재 프로필 “{profile}”에서는 설정할 추정기 채널이 없습니다. 「TokenPilot 모드」를 선택하면 이 섹션에 「채널」 선택이 나타나며, 구성된 공급자 재사용(호스트 모델) 또는 OpenAI 호환 엔드포인트 직접 연결 중 고를 수 있습니다.",
			"estimator.provider": "공급자",
			"estimator.provider.placeholder": "비워 두면 세션 기본 모델을 따릅니다. 드롭다운에서 선택하거나 임의 ID 입력",
			"estimator.model.placeholder": "비워 두면 세션 기본 모델을 따릅니다. 드롭다운에서 선택하거나 임의 ID 입력",
			"estimator.hostReuse": "호스트 채널은 DSH에서 이미 구성한 공급자와 자격 증명을 그대로 재사용하므로 API 키가 필요 없으며, 이 채널은 API 키를 받지 않습니다.",
			"estimator.hostRoute": "현재 경로: {route}.",
			"estimator.hostUnresolved": "미확정(DSH 설정에서 기본 모델을 선택하거나, 여기서 공급자와 모델을 지정하세요)",
			"estimator.baseUrl": "엔드포인트 베이스 URL(/v1)",
			"estimator.model": "모델",
			"estimator.apiKey": "API 키(쓰기 전용, 다시 표시되지 않음)",
			"estimator.apiKey.placeholder": "엔드포인트 키를 입력하고 포커스를 벗어나면 저장",
			"estimator.apiKey.set": "설정됨 · 새 값을 입력하면 덮어씀",
			"estimator.apiKey.clear": "지우기",
			"estimator.apiKey.overwrite": "시크릿 값이 저장되어 있습니다. 새 값을 입력하고 포커스를 벗어나면 덮어씁니다.",
			"detail.tokenpilot-inspired": "밸런스에 추가로: 중복 제거 포인터, 복구 면제, 요약 로케이터, 접두사 안정화, 읽기 상태 시맨틱. 추정기는 엔드포인트를 별도 구성해야 함",
			"profile.custom": "Custom / 실험 모드",
			"profile.native": "네이티브 대조",
			"profile.off": "플러그인 끔",
			"profile.current": "현재 선택",
			"detail.balanced": "새 도구 결과를 결정론적으로 줄이고, 높은 수위에서 오래된 결과를 에이징",
			"detail.cache-strict": "확인된 용량 압박 시에만 전송 이력을 에이징. 공급자 캐시 적중은 여전히 best-effort",
			"detail.savings": "더 작은 목표값을 쓰고 오래된 도구 결과를 일찍 에이징. 매 요청이 저렴해지는 것은 보장하지 않음",
			"detail.adaptive": "Fresh / Aggregate는 밸런스와 동일. 직전 공식 usage와 현재 공식 가격이 이력 압축이 명확히 이득임을 증명할 때만 이력을 에이징하고, 그 외에는 보존",
			"detail.custom": "새 세션에 대해 구현된 압축 단계와 계측 임계값을 선택",
			"detail.native": "Harness 네이티브 헤드/테일 프루너만 사용",
			"detail.off": "결정론적 셀렉터를 비활성화. 네이티브 auto-compact는 Harness 설정을 따름",
			"autoCompact.title": "Auto Compact 트리거 수위",
			"autoCompact.description": "모델 구동 Auto Compact는 요청 사용량이 이 수위를 넘으면 발동합니다. 조정하면 스탠다드 프로필의 History 트리거, 최소 회수량, 최근 테일이 수위에 연동됩니다. 변경은 새 세션에만 적용됩니다.",
			"autoCompact.inputLabel": "Auto Compact 임계값(%)",
			"autoCompact.sliderLabel": "Auto Compact 임계값 슬라이더",
			"autoCompact.quick": "퀵 값",
			"autoCompact.riskLow": "권장 범위 미만: 이르게 발동하면 요약 호출과 접두사 재구축이 늘어납니다.",
			"autoCompact.riskHigh": "권장 범위 초과: 컨텍스트 용량은 요청과 출력이 공유합니다. 늦게 발동하면 단일 대형 출력·추론·도구 스키마의 여유가 줄어듭니다.",
			"autoCompact.invalid": "Auto Compact 임계값은 50–90 사이의 정수여야 합니다.",
			"autoCompact.save": "Auto Compact 임계값 저장",
			"autoCompact.summaryHint": "Auto Compact 임계값: {percent}%. 설정에서 변경할 수 있습니다.",
			"codeSkeleton.title": "코드 스켈레톤 압축(옵트인)",
			"codeSkeleton.description": "위 프로필들과 독립인 오토고널 스위치. 활성화하면 처음 노출된 초대형 소스 코드 도구 결과는 먼저 임포트와 선언을 남기는 스켈레톤(본문 생략, 오류 행 유지)을 시도하고, 실패 시 기존 헤드 프루닝으로 자동 폴백합니다. 정확한 토크나이저가 필요하며 변경은 새 세션에만 적용됩니다.",
			"codeSkeleton.enabled": "코드 스켈레톤 압축",
			"codeSkeleton.enabled.on": "켬",
			"codeSkeleton.enabled.off": "끔(기본값)",
			"sediment.title": "턴 끝 침전(실험)",
			"sediment.description": "켜면 완료된 각 턴에서 도구 호출 구간이 영구 침전 카드(오류 원문 그대로 + 파일 목록/코드 골격 + 생략 통계)로 교체되어 창 사용을 줄이고 공식 압축을 미룹니다. 주의: 교체된 원본 메시지는 대화 뷰에서 사라집니다(원문은 세션 로그에 남으며 카드의 순번으로 리트리브 도구로 복원 가능). 새로 관찰되는 세션에만 적용됩니다.",
			"sediment.enabled": "턴 끝 침전",
			"sediment.enabled.on": "켜기",
			"sediment.enabled.off": "끄기(기본)",
			"monitor.fab.title": "압축 모니터",
			"monitor.panel.title": "압축 모니터",
			"monitor.panel.net": "세션 순절감 Δ",
			"monitor.panel.gross": "세션 총절감 Δ",
			"monitor.panel.offsets": "재검색 상쇄 Δ",
			"monitor.panel.totalNet": "총 순절감(전체)",
			"monitor.panel.totalGross": "전체 총절감",
			"monitor.panel.totalOffsets": "전체 상쇄",
			"monitor.panel.compositionBackfill": "백필 추정",
			"monitor.panel.cumulative": "누적(N call)",
			"monitor.panel.money": "절감 추정",
			"monitor.panel.composition": "절감 내역(경로별)",
			"monitor.panel.compositionScope": "최근 압축 세션",
			"monitor.panel.context": "컨텍스트 점유",
			"monitor.panel.suggest": "컨텍스트 점유가 {pct}%에 도달——치명적 망각 구간에 근접, 압축이나 기록 정리를 권장",
			"monitor.panel.cacheHit": "캐시 적중률",
			"monitor.panel.cost": "비용 (실제 / 절감 추정)",
			"monitor.panel.sedimentCuts": "침전 컷 수",
			"monitor.panel.sedimentConservative": "침전: 보수 모드(순 절약 피드백)",
			"monitor.panel.stale": "스냅샷 도달 불가——이전 데이터 표시",
			"monitorPanel.title": "압축 모니터 패널",
			"monitorPanel.description": "켜면 입력 영역 옆에 드래그 가능한 플로팅 버블이 나타납니다. 열면 라이브 압축 상태를 볼 수 있습니다. 순 절감(정확 기준), 캐시 적중률, 비용 추정, 턴 말머리 인텐트 요약 게이트, 최근 상쇄. 패널에서 현재 세션의 인텐트 요약 스위치를 임시로 전환할 수 있습니다. 통계는 SQLite에 영속화되어 호스트 재시작 후에도 유지됩니다.",
			"monitorPanel.enabled": "모니터 패널",
			"monitorPanel.enabled.on": "켜기",
			"monitorPanel.enabled.off": "끄기(기본)",
			"custom.title": "커스텀 정책",
			"custom.settingsHint": "세부 파라미터는 「설정 > 컨텍스트 압축 셀렉터」에서 편집하세요.",
			"custom.sessionScope": "저장된 변경 사항은 현재 압축 런타임이 Session을 처음 관측하는 시점에 적용됩니다. 해당 런타임이 이미 관측한 Session은 동결된 정책을 계속 사용합니다.",
			"custom.measurement": "정확한 DeepSeek 토크나이저를 우선 사용하고, 불가 시 보정된 tokenizer estimate로 폴백합니다. chars/4는 절대 사용하지 않습니다. 캐시 귀속은 여전히 불명입니다.",
			"custom.unit": "정규 단위",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "컨텍스트 백분율",
			"custom.enabled": "활성화",
			"custom.enabled.on": "켬",
			"custom.enabled.off": "끔",
			"custom.fresh.enabled": "Fresh 활성화",
			"custom.fresh.trigger": "Fresh 트리거",
			"custom.fresh.target": "Fresh 목표값",
			"custom.aggregate.enabled": "Aggregate 활성화",
			"custom.aggregate.trigger": "Aggregate 트리거",
			"custom.aggregate.target": "Aggregate 목표값",
			"custom.history.enabled": "History 활성화",
			"custom.history.trigger": "History 트리거",
			"custom.history.keepRecentToolCalls": "보호하는 최근 도구 호출 수",
			"custom.history.keepRecentTokens": "보호하는 도구 결과 테일",
			"custom.history.minReclaim": "최소 회수량",
			"custom.prefixPolicy": "전송 접두사 정책",
			"custom.prefixPolicy.preserve": "용량 압박 시에만 변경",
			"custom.prefixPolicy.pressureBreak": "일반 이력 에이징 허용",
			"custom.experimental": "실험적: 다음 항목은 Custom 전용이며 표준 프로필에는 절대 추가되지 않습니다.",
			"custom.tailTrim.enabled": "TailTrim 활성화(실험적)",
			"custom.tailTrim.trigger": "TailTrim 트리거",
			"custom.tailTrim.warning": "TailTrim은 정확한 토크나이저를 필요로 하며, 완결되고 오류 없는 도구 전용 그룹 하나를 복구 가능한 참조로 대체합니다. History와 「보호하는 최근 도구 호출 수」「보호하는 도구 결과 테일」「최소 회수량」을 공유합니다. 전송 접두사를 재작성하므로 캐시 적중이 낮아질 수 있습니다.",
			"custom.save": "커스텀 정책 저장",
			"custom.reset": "커스텀 정책 초기화",
			"custom.invalid": "커스텀 정책 값이 올바르지 않습니다.",
			"savings.title": "절감 통계(이 프로세스)",
			"savings.netExact": "순 절감(정확 기준)",
			"savings.netEstimated": "순 절감(추정 기준)",
			"savings.gross": "총 절감(게시 시점)",
			"savings.offsets": "상쇄(압축 후 전체 재판돈)",
			"savings.empty": "아직 압축이 없습니다. 첫 번째 축소 후 순 절감이 표시됩니다.",
			"savings.basisExact": "정확",
			"savings.basisEstimated": "추정",
			"savings.basisNote": "기준은 분리 표기하며 혼합하지 않습니다: 정확 = DeepSeek 토크나이저, 추정 = chars/4. 스켈레톤 후 전체 판독은 음의 절감으로 계산됩니다(순액은 마이너스 가능).",
			"savings.requests": "リクエスト数",
			"savings.cacheHit": "キャッシュ ヒット率",
			"savings.actualCost": "実際コスト(公式価格)",
			"savings.savedMoney": "推定節約額(入力価格)",
			"savings.perSession": "セッション",
			"savings.focus": "포커스",
			"savings.degraded": "영속화 강등 — 통계는 메모리만",
			"savings.persisted": "영속화됨",
			"savings.pageNext": "다음",
			"savings.pagePrev": "이전",
			"savings.sessions": "세션 장부",
			"savings.money": "절약 금액(캐시 가중)",
			"savings.cumulative": "누적(N회 호출)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "압축용 LLM 사용",
			"llm.recommend": "압축, 턴 끝 접기, 추정기는 모두 LLM을 호출합니다. 로컬 또는 LAN 내 자체 호스팅 OpenAI 호환 엔드포인트(Ollama, LM Studio, 자체 호스팅 llama.cpp, vLLM, SGLang, Strata, Ninfer 등)를 우선 사용하면 매번 트림할 때 대화 토큰과 비용을 쓰지 않습니다.",
			"llm.status": "추정기: {estimator} · 턴 끝 접기: {fold}",
			"llm.route.off": "미설정(규칙 전용/기계 카드, LLM 호출 없음)",
			"llm.route.host": "호스트 모델 {route}(대화와 provider/model 공유, 대화 토큰 소모)",
			"llm.route.direct": "직접 엔드포인트 {route}(로컬 권장)",
			"llm.hostWarning": "아직 호스트 모델을 쓰는 채널이 있습니다: 압축과 대화가 같은 provider/model을 공유하며 트림/접기마다 대화 토큰과 비용을 씁니다.",
			"llm.foldHint": "접기의 두 계층 엔드포인트는 배포 설정에서 지정합니다: sediment.foldMode: direct + foldBaseUrl + foldStrata*(≤2K 입력)와 foldLocal35*(2~8K 입력).",
			"estimator.hostWarning": "호스트 채널은 대화와 provider/model을 공유합니다: 추정 호출이 대화 토큰과 비용을 씁니다. 로컬 직접 엔드포인트를 권장합니다.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "전체 압축 인수",
			"takeover.title": "전체 압축 인수: 발동 구간과 보존 경계",
			"takeover.description": "호스트의 전체 압축을 인수합니다. 창이 400k 이상이면 절대 구간으로 발동하고(압박 구간에서 먼저 절약, 강제 구간에서 연명), 꼬리는 설정한 토큰 수까지 그대로 보존하며 자연스러운 경계에 붙입니다. 끄면 호스트 동작 그대로입니다.",
			"takeover.digestLabel": "턴별 digest(총 스위치)",
			"takeover.digestHint": "끄면 행이 호스트와 완전히 동일합니다. 켜야만 이 플러그인 엔진으로 바뀝니다(재시작 필요).",
			"takeover.switchLabel": "전체 압축 인수",
			"takeover.dangerConfirm": "발동 지점과 보존 경계가 호스트의 80% 비율이 아니라 이 플러그인의 결정이 됩니다. 켤까요?",
			"takeover.switchHint": "끔 = 즉시 호스트로 복귀(비용 없는 롤백). 켬 = 구간은 즉시, 행 설정은 재시작 후.",
			"takeover.triggerLabel": "압박 구간(토큰)",
			"takeover.urgentLabel": "강제 구간(토큰)",
			"takeover.upgradeLabel": "500k까지 올리는 것 허용",
			"takeover.upgradeDanger": "비일반적: 창이 400k를 크게 넘는 것이 확인된 경우에만. 체크하지 않으면 400000 초과 강제 구간은 거부됩니다.",
			"takeover.upgradeRequired": "강제 구간이 400000을 넘으려면 먼저 \"500k까지 올리는 것 허용\"이 필요합니다",
			"takeover.urgentAboveTrigger": "강제 구간은 압박 구간보다 커야 합니다",
			"takeover.retainLabel": "그대로 보존하는 꼬리(토큰)",
			"takeover.headroomLabel": "한 번 출력의 여유(토큰)",
			"takeover.ratioLabel": "비율 임계값(%)",
			"takeover.ratioFollow": "비우면 Auto Compact 슬라이더를 따릅니다",
			"takeover.snapLabel": "보존 경계 붙임",
			"takeover.snap.natural": "자연 경계(권장)",
			"takeover.snap.round": "턴 시작점",
			"takeover.snap.off": "붙이지 않음",
			"takeover.coverageLabel": "압박 구간은 digest 커버리지 필요",
			"takeover.coverageHint": "커버리지가 모자라면 기다리고, 강제 구간에서만 비싼 경로를 씁니다(절약). 강제 구간은 이 제한을 받지 않습니다.",
			"takeover.throttleLabel": "강제 압축 최소 간격(ms)",
			"takeover.maxPerTurnLabel": "턴당 압축 횟수(최대)",
			"takeover.restartHint": "비율 임계값과 출력 여유는 구성 행에 기록되므로 재시작이 필요합니다. 구간과 보존 경계는 즉시 적용됩니다.",
			"takeover.notSidecar": "사이드카가 아닙니다. 호스트의 압축 엔진 진입점을 대체합니다. 끄면 되돌아갑니다.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "lean 등가 계층(절약)",
			"lean.title": "lean 계층: 임계값 / 도구 표면 / 프롬프트",
			"lean.description": "프롬프트를 더하지 않고 PTC도 강제하지 않습니다. 이 계층은 호스트가 이미 제공하는 메커니즘만 씁니다: 더 이른 비율 임계값, 도구 표면 축소, 자체 상주 안내 2개 구역의 0화.",
			"lean.surfaceLabel": "적용 범위",
			"lean.surface.auto": "auto(절약 프로필)",
			"lean.surface.on": "강제 켬",
			"lean.surface.off": "강제 끔",
			"lean.surfaceHint": "auto = 절약 프로필에서만. on/off는 강제. lean 활성 시 인계의 350k/400k 대역을 대체합니다(상호 배타).",
			"lean.ratioLabel": "압축 임계 비율",
			"lean.promptFreeLabel": "프롬프트 제거",
			"lean.promptFreeHint": "상주 안내 2개 구역을 등록하지 않고 설명에서 PTC 주석도 뺍니다(도구는 계속 호출 가능).",
			"lean.immediateLabel": "임계값 즉시 적용",
			"lean.immediateHint": "끔(기본)은 행 config에 기록해 재시작이 필요합니다. 켜면 실행 중에 덮어씁니다.",
			"lean.noPtcLabel": "PTC 강제 안 함",
			"lean.noPtcHint": "presentAs를 호출하지 않습니다. PTC 배포는 호스트 표현을 그대로 유지합니다.",
			"lean.denyLabel": "도구 표면 제외 목록",
			"lean.denyHint": "상속 계층(전역/조상) 도구만 줄일 수 있습니다. 에이전트 자체 계층에 등록된 이름은 아래에 \"줄일 수 없음\"으로 표시됩니다. 알 수 없는 이름은 경고 후 건너뜁니다.",
			"lean.restartHint": "적용 시점: 임계값은 행 config(재시작), 도구 표면과 프롬프트는 다음 조립에서 즉시.",
			"lean.notSidecar": "사이드카가 아닙니다: 호스트의 압축 엔진과 도구 등록을 재사용하며 절약 프로필에서 고정 비용만 0으로 만듭니다.",
			"group.segment": "분기점 사전 압축 (캐시 / 반영)",
			"segment.title": "사전 압축: 미리 계산 / 반영 시점 / 캐시 상한",
			"segment.description": "분기점이 나타나면 해당 구간을 백그라운드에서 카드로 압축합니다(계산만, 쓰기 없음). 교체는 반영 시점에만 일어납니다. 비용 상한은 모두 여기에 있습니다: 캐시 개수, 최소 구간 크기, 턴당 카드 수.",
			"segment.precomputeLabel": "미리 계산 활성화(마스터 스위치)",
			"segment.precomputeHint": "끄면 파이프라인이 실행되지 않고 다른 항목도 효력이 없습니다.",
			"segment.applyAtLabel": "반영 시점",
			"segment.applyAt.turn-end": "턴 종료(기본, 턴 전체 카드)",
			"segment.applyAt.pre-step": "다음 단계 전(조기 교체)",
			"segment.applyAt.off": "반영하지 않음(미리 계산만)",
			"segment.applyAtHint": "실제로 컨텍스트를 먼저 교체하는 것은 pre-step 뿐입니다. turn-end 는 턴 종료 시 기록만 합니다.",
			"segment.minTokensLabel": "압축 가능한 최소 크기(토큰)",
			"segment.maxPerTurnLabel": "턴당 최대 카드 수",
			"segment.ttlLabel": "캐시 수명(밀리초)",
			"segment.cacheMaxLabel": "세션당 캐시 상한",
			"segment.diskCacheLabel": "초안을 디스크에 저장",
			"segment.diskCacheHint": "재시작 후 재사용할 수 있습니다. 만료되거나 손상된 행은 무효로 처리합니다.",
			"segment.gateLabel": "캐시 비용 게이트",
			"segment.gate.strict": "strict(pre-step 전용)",
			"segment.gate.off": "off(게이트 없음)",
			"segment.gateHint": "strict 는 pre-step 단계에서만 작동합니다. 캐시 적중이라도 저렴해야 교체합니다.",
			"segment.restartHint": "타이밍: 스위치와 임계값은 다음 조립에서 적용됩니다. 이미 기록된 행 설정은 재시작이 필요합니다.",
			"segment.notSidecar": "사이드카가 아닙니다. 사전 계산은 호스트 압축 엔진을 재사용하고 같은 트랜잭션으로 반영합니다.",
			"lean.masked": "축소됨",
			"lean.unmaskable": "줄일 수 없음(에이전트 계층 또는 예약 이름)",
			"lean.unknown": "알 수 없음(건너뜀)",
			"lean.pending": "미적용",
			"lean.maskUnavailable": "읽기 미제공(이 세션에서 축소 없음)"
		};
		//#endregion
		//#region src/client/locales/ru.ts
		/** Russian copy matching every simplified Chinese selector key. */
		const ru = {
			"nav": "Выбор сжатия контекста",
			"settings.title": "Выбор сжатия контекста",
			"settings.description": "Выберите профиль сжатия для текущей сессии и настройте его параметры.",
			"label": "Сжатие контекста",
			"status.loading": "Загрузка",
			"status.unavailable": "Недоступно",
			"status.presetUnavailable": "Пресет этой сессии не предоставляет сжатие контекста, либо доступность пока не подтверждена.",
			"status.minimalUnavailable": "Минимальный режим не загружает сжатие контекста для этой сессии: селектор фактически выключен, действует нативное поведение Harness. Переключитесь на Standard, PTC / Coding, Creative или на поддерживающий её пользовательский пресет, чтобы настроить сжатие.",
			"status.saveFailed": "Не удалось сохранить. Повторите попытку.",
			"pricing.disclosure": "Официальные цены DeepSeek проверены 2026-08-25. Пиковые часы пн–пт 09:00–12:00 и 14:00–18:00 (Asia/Shanghai), остальное — непиковые. Для запросов на границе интервалов используется диапазон стоимости.",
			"profile.balanced": "Сбалансированный",
			"profile.cache-strict": "Cache Strict (защита префикса)",
			"profile.savings": "Экономия",
			"profile.adaptive": "Адаптивный (консервативная цена)",
			"profile.tokenpilot-inspired": "По мотивам TokenPilot",
			"profile.ptc": "PTC / режим кода (абсолютный)",
			"detail.ptc": "Абсолютные независящие от окна пороги для режима кода и сессий с множеством мелких результатов; старение истории начинается при превышении порога, пороги можно менять отдельно",
			"estimator.title": "Оценщик (опционально)",
			"estimator.description": "Небольшая вспомогательная модель без примеров оценивает, вероятно ли старое чтение файла всё ещё востребовано; только рекомендация для старения истории. Без настройки или при сбое — режим только правил.",
			"estimator.mode": "Канал",
			"estimator.mode.off": "Выключен (только правила)",
			"estimator.mode.host": "Модель хоста (повторно использует настроенных провайдеров)",
			"estimator.mode.direct": "Прямой OpenAI-совместимый эндпоинт",
			"estimator.inactive": "Оценщик есть только у профиля «По мотивам TokenPilot»: пресет-опции этого профиля (указатели дедупликации, якоря резюме, семантика состояния чтения и канал оценщика) никогда не переносятся в другой профиль, поэтому у текущего профиля «{profile}» нет канала оценщика. Выберите «По мотивам TokenPilot» — в этом разделе появится выбор канала: настроенные провайдеры (модель хоста) или прямой OpenAI-совместимый эндпоинт.",
			"estimator.provider": "Провайдер",
			"estimator.provider.placeholder": "Пусто — следует модели по умолчанию сессии; выберите из списка или введите свой id",
			"estimator.model.placeholder": "Пусто — следует модели по умолчанию сессии; выберите из списка или введите свой id",
			"estimator.hostReuse": "Канал хоста повторно использует провайдеров и учётные данные, уже настроенные в DSH: ключ API не нужен — и здесь он не принимается.",
			"estimator.hostRoute": "Действующий маршрут: {route}.",
			"estimator.hostUnresolved": "пока не определено (выберите модель по умолчанию в настройках DSH или укажите здесь провайдера и модель)",
			"estimator.baseUrl": "Базовый URL эндпоинта (/v1)",
			"estimator.model": "Модель",
			"estimator.apiKey": "Ключ API (только запись, никогда не показывается)",
			"estimator.apiKey.placeholder": "Введите ключ эндпоинта; сохранение при выходе из поля",
			"estimator.apiKey.set": "Задан · введите новое значение, чтобы перезаписать",
			"estimator.apiKey.clear": "Очистить",
			"estimator.apiKey.overwrite": "Секрет сохранён; введите новое значение и выйдите из поля, чтобы перезаписать его.",
			"detail.tokenpilot-inspired": "Поверх «Сбалансированного»: указатели дедупликации, освобождение от восстановления, якоря резюме, стабилизация префикса и семантика состояния чтения; оценщику нужен отдельно настроенный эндпоинт",
			"profile.custom": "Пользовательский / Экспериментальный",
			"profile.native": "Нативная база",
			"profile.off": "Плагин выключен",
			"profile.current": "Текущий профиль",
			"detail.balanced": "Детерминированно сокращает свежие результаты инструментов; старые устаревают при высоком уровне заполнения",
			"detail.cache-strict": "Устаревание отправленной истории только при подтверждённой нехватке ёмкости; попадания в кэш провайдера остаются best-effort",
			"detail.savings": "Меньшие целевые значения и более раннее устаревание старых результатов инструментов; более дешёвый запрос не гарантирован",
			"detail.adaptive": "Использует Fresh/Aggregate «Сбалансированного»; история устаревает, только если соседний официальный usage и текущие официальные цены доказывают явную экономию",
			"detail.custom": "Выберите реализованные этапы и измеренные пороги для новых сессий",
			"detail.native": "Только нативная обрезка начала/конца Harness",
			"detail.off": "Отключает детерминированный селектор; нативный auto-compact настраивается отдельно",
			"autoCompact.title": "Уровень срабатывания Auto Compact",
			"autoCompact.description": "Управляемый моделью Auto Compact срабатывает, когда занятость запроса превышает этот уровень. Пороги History стандартного профиля, минимальное освобождение и недавний хвост следуют за уровнем; изменения касаются только новых сессий.",
			"autoCompact.inputLabel": "Порог Auto Compact (%)",
			"autoCompact.sliderLabel": "Ползунок порога Auto Compact",
			"autoCompact.quick": "Быстрые значения",
			"autoCompact.riskLow": "Ниже рекомендуемого диапазона: раннее срабатывание увеличивает вызовы резюмирования и перестройки префикса.",
			"autoCompact.riskHigh": "Выше рекомендуемого диапазона: ёмкость контекста делится между запросами и выводом, позднее срабатывание сокращает запас для одиночных больших выводов, рассуждений и схем инструментов.",
			"autoCompact.invalid": "Порог Auto Compact должен быть целым числом от 50 до 90.",
			"autoCompact.save": "Сохранить порог Auto Compact",
			"autoCompact.summaryHint": "Порог Auto Compact: {percent}%. Можно изменить в настройках.",
			"codeSkeleton.title": "Скелетное сжатие кода (по включению)",
			"codeSkeleton.description": "Отдельный переключатель, независимый от профилей выше. Когда включено, слишком большой свежий результат инструмента с исходным кодом сначала пробует скелет, сохраняющий импорты и объявления (тела опущены, строки ошибок сохранены), а при неудаче возвращается к исходной обрезке головы. Нужен точный токенизатор; касается только новых сессий.",
			"codeSkeleton.enabled": "Скелетное сжатие кода",
			"codeSkeleton.enabled.on": "Вкл",
			"codeSkeleton.enabled.off": "Выкл (по умолчанию)",
			"sediment.title": "Оседание конца хода (экспериментально)",
			"sediment.description": "Если включено, каждый завершённый ход заменяет свой интервал вызовов инструментов устойчивой карточкой оседания (дословные строки ошибок + списки файлов/скелеты кода + статистика пропусков), уменьшая окно и откладывая официальную компактацию. Примечание: заменённые сообщения исчезают из представления транскрипта (оригиналы остаются в журнале сессии и восстанавливаются по номерам последовательности карточки); действует только на новые сессии.",
			"sediment.enabled": "Оседание конца хода",
			"sediment.enabled.on": "Вкл",
			"sediment.enabled.off": "Выкл (по умолчанию)",
			"monitor.fab.title": "Монитор сжатия",
			"monitor.panel.title": "Монитор сжатия",
			"monitor.panel.net": "Сессия чистое Δ",
			"monitor.panel.gross": "Сессия валовое Δ",
			"monitor.panel.offsets": "Компенсации Δ",
			"monitor.panel.totalNet": "Чистое итого (все)",
			"monitor.panel.totalGross": "Валовое итого (все)",
			"monitor.panel.totalOffsets": "Компенсации итого (все)",
			"monitor.panel.compositionBackfill": "ретро-оценка",
			"monitor.panel.cumulative": "Накоплено (N вызовов)",
			"monitor.panel.money": "Оценка экономии",
			"monitor.panel.composition": "Как экономит (по путям)",
			"monitor.panel.compositionScope": "Последняя сжатая сессия",
			"monitor.panel.context": "Заполнение контекста",
			"monitor.panel.suggest": "Заполнение контекста достигло {pct}% — близко к зоне катастрофического забывания; рекомендуется сжать или обрезать историю",
			"monitor.panel.cacheHit": "Процент попаданий кэша",
			"monitor.panel.cost": "Стоимость (факт / эконом. оценка)",
			"monitor.panel.sedimentCuts": "Осадочных вырезов",
			"monitor.panel.sedimentConservative": "Оседание: консервативный режим (обратная связь по чистой экономии)",
			"monitor.panel.stale": "Снимок недоступен — показаны последние данные",
			"monitorPanel.title": "Панель мониторинга сжатия",
			"monitorPanel.description": "При включении рядом с областью ввода появляется перетаскиваемый плавающий шарик — откройте его, чтобы следить за состоянием сжатия в реальном времени: чистая экономия (точная база), процент попаданий кэша, оценка стоимости, шлюз итогов намерения хода и последние компенсации. Панель может временно переключить тумблер итогов намерения текущей сессии. Статистика персистентна в SQLite и переживает перезапуск хоста.",
			"monitorPanel.enabled": "Панель мониторинга",
			"monitorPanel.enabled.on": "Вкл",
			"monitorPanel.enabled.off": "Выкл (по умолчанию)",
			"custom.title": "Пользовательская стратегия",
			"custom.settingsHint": "Подробные параметры — в «Настройки > Выбор сжатия контекста».",
			"custom.sessionScope": "Сохранённые изменения применяются, когда текущий runtime сжатия впервые наблюдает Session. Session, уже наблюдаемая этим runtime, сохраняет свою замороженную стратегию.",
			"custom.measurement": "Сначала точный токенизатор DeepSeek; иначе оценка токенизатором с калибровкой как запасной вариант. Никогда chars/4. Атрибуция кэша остаётся неизвестной.",
			"custom.unit": "Каноническая единица",
			"custom.unit.tokens": "Токены",
			"custom.unit.contextPercent": "Проценты контекста",
			"custom.enabled": "Включено",
			"custom.enabled.on": "Вкл",
			"custom.enabled.off": "Выкл",
			"custom.fresh.enabled": "Включить Fresh",
			"custom.fresh.trigger": "Порог Fresh",
			"custom.fresh.target": "Цель Fresh",
			"custom.aggregate.enabled": "Включить Aggregate",
			"custom.aggregate.trigger": "Порог Aggregate",
			"custom.aggregate.target": "Цель Aggregate",
			"custom.history.enabled": "Включить History",
			"custom.history.trigger": "Порог History",
			"custom.history.keepRecentToolCalls": "Защищённые недавние вызовы инструментов",
			"custom.history.keepRecentTokens": "Защищённый недавний хвост результатов инструментов",
			"custom.history.minReclaim": "Минимальное освобождение",
			"custom.prefixPolicy": "Политика отправленного префикса",
			"custom.prefixPolicy.preserve": "Сохранять до нехватки ёмкости",
			"custom.prefixPolicy.pressureBreak": "Разрешить обычное старение истории",
			"custom.experimental": "Экспериментально: эти настройки только для пользовательского профиля и никогда не добавляются в стандартные.",
			"custom.tailTrim.enabled": "Включить TailTrim (экспериментально)",
			"custom.tailTrim.trigger": "Порог TailTrim",
			"custom.tailTrim.warning": "TailTrim требует точный токенизатор и заменяет максимум одну полную, завершённую, без ошибок группу только из инструментов на восстанавливаемую ссылку. Он использует общие с History защищённые недавние вызовы инструментов, защищённый недавний хвост результатов инструментов и минимальное освобождение. Он переписывает отправленный префикс и может снизить попадания в кэш.",
			"custom.save": "Сохранить пользовательскую стратегию",
			"custom.reset": "Сбросить пользовательскую стратегию",
			"custom.invalid": "Значения пользовательской стратегии недопустимы.",
			"savings.title": "Экономия (этот процесс)",
			"savings.netExact": "Чистая экономия (точная база)",
			"savings.netEstimated": "Чистая экономия (оценочная база)",
			"savings.gross": "Валовая экономия (при публикации)",
			"savings.offsets": "Компенсации (сжатый контент затем прочитан полностью)",
			"savings.empty": "Сжатия пока не было — чистая экономия появится после первого сокращения.",
			"savings.basisExact": "точно",
			"savings.basisEstimated": "оценка",
			"savings.basisNote": "Базы приводятся раздельно и не смешиваются: точно = токенизатор DeepSeek; оценка = chars/4. Скелет с последующим полным чтением учитывается как отрицательная экономия (чистая может уйти в минус).",
			"savings.requests": "요청 수",
			"savings.cacheHit": "캐시 적중률",
			"savings.actualCost": "실제 비용(공식 가격)",
			"savings.savedMoney": "추정 절감액(입력 가격)",
			"savings.perSession": "세션",
			"savings.focus": "фокус",
			"savings.degraded": "Персистентность деградировала — статистика только в памяти",
			"savings.persisted": "Персистентно",
			"savings.pageNext": "Далее",
			"savings.pagePrev": "Назад",
			"savings.sessions": "Журнал сессий",
			"savings.money": "Сэкономлено (взвешено по кэшу)",
			"savings.cumulative": "Накоплено (за N вызовов)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "Использование LLM для сжатия",
			"llm.recommend": "Сжатие, свёртка в конце хода и оценщик вызывают LLM. Предпочитайте локальную или развёрнутую в LAN OpenAI-совместимую точку — Ollama, LM Studio, собственный llama.cpp, vLLM, SGLang, Strata, Ninfer и подобные рантаймы, — чтобы каждое обрезание не тратило токены и деньги диалога.",
			"llm.status": "Оценщик: {estimator} · Свёртка конца хода: {fold}",
			"llm.route.off": "не настроено (только правила / механическая карточка, без вызовов LLM)",
			"llm.route.host": "хост-модель {route} (делит provider/model с диалогом; тратит токены диалога)",
			"llm.route.direct": "прямая точка {route} (рекомендуется локальная)",
			"llm.hostWarning": "Есть канал на хост-модели: сжатие и диалог делят один provider/model, каждая обрезка/свёртка тратит токены и деньги диалога.",
			"llm.foldHint": "Два уровня свёртки задаются в конфигурации развёртывания: sediment.foldMode: direct с foldBaseUrl + foldStrata* (вход ≤2K) и foldLocal35* (вход 2–8K).",
			"estimator.hostWarning": "Хост-канал делит provider/model с диалогом: вызовы оценщика тратят токены и деньги диалога. Предпочтите локальную прямую точку.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Перехват полного сжатия",
			"takeover.title": "Перехват полного сжатия: полосы и граница удержания",
			"takeover.description": "Перехватывает глобальное сжатие Хоста: при окне 400k и больше срабатывание идёт по абсолютным полосам (полоса давления экономит, принудительная полоса спасает сессию), а хвост сохраняется дословно до заданного числа токенов с привязкой к естественному разрыву. Выключено = поведение Хоста, дословно.",
			"takeover.digestLabel": "Digest на ход (главный переключатель)",
			"takeover.digestHint": "Выключено — строка байт в байт совпадает со строкой Хоста; только ВКЛЮЧЁННЫЙ заменяет её движком этого плагина (нужен перезапуск).",
			"takeover.switchLabel": "Перехватить полное сжатие",
			"takeover.dangerConfirm": "Точку срабатывания и границу удержания теперь определяет плагин, а не соотношение 80% Хоста. Включить?",
			"takeover.switchHint": "Выкл = мгновенный возврат к Хосту (откат без затрат); вкл = полосы сразу, конфигурация строки после перезапуска.",
			"takeover.triggerLabel": "Полоса давления (токены)",
			"takeover.urgentLabel": "Принудительная полоса (токены)",
			"takeover.upgradeLabel": "Разрешить подъём до 500k",
			"takeover.upgradeDanger": "Необычно: только для окон, подтверждённо намного превышающих 400k; без этой галочки принудительная полоса выше 400000 отклоняется.",
			"takeover.upgradeRequired": "Принудительная полоса выше 400000 требует сначала «Разрешить подъём до 500k»",
			"takeover.urgentAboveTrigger": "Принудительная полоса должна быть больше полосы давления",
			"takeover.retainLabel": "Дословно сохраняемый хвост (токены)",
			"takeover.headroomLabel": "Запас на один вывод (токены)",
			"takeover.ratioLabel": "Порог соотношения (%)",
			"takeover.ratioFollow": "Пусто = следовать ползунку Auto Compact",
			"takeover.snapLabel": "Привязка границы удержания",
			"takeover.snap.natural": "Естественный разрыв (рекомендуется)",
			"takeover.snap.round": "Начало целого хода",
			"takeover.snap.off": "Без привязки",
			"takeover.coverageLabel": "Полоса давления требует покрытия digest",
			"takeover.coverageHint": "При нехватке покрытия ждёт; дорогой путь берётся только в принудительной полосе (экономия). Принудительная полоса этого не требует.",
			"takeover.throttleLabel": "Минимальный интервал принудительных сжатий (мс)",
			"takeover.maxPerTurnLabel": "Сжатий за ход (макс.)",
			"takeover.restartHint": "Порог соотношения и запас записываются в строку композиции и требуют перезапуска; полосы и граница удержания применяются сразу.",
			"takeover.notSidecar": "Это не сайдкар: он заменяет точку входа движка сжатия Хоста. Выключите, чтобы вернуться.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "уровень lean (экономия)",
			"lean.title": "уровень lean: порог / поверхность инструментов / промпты",
			"lean.description": "Без лишнего промпта и без принудительного PTC: уровень использует только механизмы, которые хост уже даёт - более ранний порог по доле, обрезку поверхности инструментов и обнуление двух собственных постоянных разделов.",
			"lean.surfaceLabel": "Применяется к",
			"lean.surface.auto": "auto (профиль экономии)",
			"lean.surface.on": "принудительно вкл",
			"lean.surface.off": "принудительно выкл",
			"lean.surfaceHint": "auto = только в профиле экономии; on/off - принудительно. При активном lean он заменяет диапазоны 350k/400k перехвата; они взаимоисключающие.",
			"lean.ratioLabel": "Доля сжатия",
			"lean.promptFreeLabel": "Без промптов",
			"lean.promptFreeHint": "Не регистрирует оба постоянных раздела и убирает примечание PTC из описаний (инструменты остаются доступны).",
			"lean.immediateLabel": "Порог сразу",
			"lean.immediateHint": "Выкл (по умолчанию) пишет порог в конфиг строки (нужен перезапуск); вкл переопределяет на ходу.",
			"lean.noPtcLabel": "Не навязывать PTC",
			"lean.noPtcHint": "Никогда не вызывает presentAs: развёртывание PTC сохраняет своё представление.",
			"lean.denyLabel": "Список исключения инструментов",
			"lean.denyHint": "Обрезать можно только унаследованные инструменты (глобальные/предковые); имя, зарегистрированное в собственном слое агента, ниже отмечается как необрезаемое. Неизвестные имена пропускаются с предупреждением.",
			"lean.restartHint": "Когда: порог в конфиге строки (перезапуск); поверхность и промпты - при следующей сборке.",
			"lean.notSidecar": "Это не sidecar: используются движок сжатия и реестр хоста, а в профиле экономии обнуляется только постоянная стоимость.",
			"group.segment": "Предварительное сжатие по точкам разрыва (кэш / вставка)",
			"segment.title": "Предварительное сжатие: расчёт / момент вставки / границы кэша",
			"segment.description": "Как только появляется точка разрыва, участок в фоне сжимается в карточку (только расчёт, без записи); замена происходит лишь в момент вставки. Все ограничения стоимости здесь: число записей кэша, минимальный размер участка и карточек за ход.",
			"segment.precomputeLabel": "Включить предрасчёт (главный переключатель)",
			"segment.precomputeHint": "Выключено — весь конвейер не работает, остальные поля не действуют.",
			"segment.applyAtLabel": "Момент вставки",
			"segment.applyAt.turn-end": "Конец хода (по умолчанию, карточка всего хода)",
			"segment.applyAt.pre-step": "Перед следующим шагом (ранняя замена)",
			"segment.applyAt.off": "Без вставки (только предрасчёт)",
			"segment.applyAtHint": "Только pre-step действительно заменяет контекст заранее; turn-end лишь учитывает его в конце хода.",
			"segment.minTokensLabel": "Минимальный сжимаемый размер (токены)",
			"segment.maxPerTurnLabel": "Карточек за ход (макс.)",
			"segment.ttlLabel": "Время жизни кэша (мс)",
			"segment.cacheMaxLabel": "Записей кэша на сеанс (макс.)",
			"segment.diskCacheLabel": "Сохранять черновики на диск",
			"segment.diskCacheHint": "Можно использовать после перезапуска; просроченные или повреждённые строки считаются негодными.",
			"segment.gateLabel": "Порог стоимости кэша",
			"segment.gate.strict": "strict (только pre-step)",
			"segment.gate.off": "off (без порога)",
			"segment.gateHint": "strict действует только на уровне pre-step: даже попадание в кэш должно быть дешёвым.",
			"segment.restartHint": "Момент: переключатель и пороги действуют при следующей сборке; уже записанная конфигурация строки требует перезапуска.",
			"segment.notSidecar": "Это не сайдкар: предрасчёт использует движок сжатия хоста и вставляет через ту же транзакцию.",
			"lean.masked": "обрезано",
			"lean.unmaskable": "не обрезается (слой агента или зарезервировано)",
			"lean.unknown": "неизвестно (пропущено)",
			"lean.pending": "не применено",
			"lean.maskUnavailable": "чтение пока недоступно (в этой сессии ничего не обрезано)"
		};
		//#endregion
		//#region src/client/locales/pt.ts
		/** Brazilian Portuguese (pt-BR) copy matching every simplified Chinese selector key. */
		const pt = {
			"nav": "Seletor de compressão de contexto",
			"settings.title": "Seletor de compressão de contexto",
			"settings.description": "Escolha um perfil de compressão para a sessão atual e configure os parâmetros que ele fornece.",
			"label": "Compressão de contexto",
			"status.loading": "Carregando",
			"status.unavailable": "Indisponível",
			"status.presetUnavailable": "O preset desta sessão não oferece compressão de contexto, ou a disponibilidade ainda não foi confirmada.",
			"status.minimalUnavailable": "O modo Minimal não carrega a compressão de contexto para esta sessão. O seletor fica efetivamente desligado e o comportamento nativo do Harness permanece. Mude para Standard, PTC / Coding, Creative ou um preset personalizado compatível para configurá-lo.",
			"status.saveFailed": "Falha ao salvar. Tente novamente.",
			"pricing.disclosure": "Preços oficiais da DeepSeek verificados em 2026-08-25. Pico de seg a sex, das 09:00 às 12:00 e das 14:00 às 18:00 (Asia/Shanghai); fora disso, fora de pico. Requisições que cruzam a fronteira usam uma faixa de custo.",
			"profile.balanced": "Equilibrado",
			"profile.cache-strict": "Cache Strict (proteção de prefixo)",
			"profile.savings": "Economia",
			"profile.adaptive": "Adaptativo (custo conservador)",
			"profile.tokenpilot-inspired": "Inspirado no TokenPilot",
			"profile.ptc": "PTC / Modo código (absoluto)",
			"detail.ptc": "Marcos absolutos independentes de janela para o modo código e sessões com muitos resultados pequenos; o envelhecimento do histórico começa quando os resultados ativos ultrapassam o limiar, e os limiares continuam editáveis de forma independente",
			"estimator.title": "Estimador (opcional)",
			"estimator.description": "Um pequeno modelo auxiliar decide em zero-shot se leituras antigas de arquivos ainda têm probabilidade de ser referenciadas, apenas como sugestão para o envelhecimento do histórico; endpoints não configurados ou com falha voltam ao comportamento só por regras.",
			"estimator.mode": "Canal",
			"estimator.mode.off": "Desligado (só regras)",
			"estimator.mode.host": "Modelo do host (reutiliza provedores configurados)",
			"estimator.mode.direct": "Endpoint direto compatível com OpenAI",
			"estimator.inactive": "O estimador vem apenas com o perfil Inspirado no TokenPilot: as opções de preset desse perfil (ponteiros de deduplicação, localizadores de resumo, semântica de estado de leitura e o canal do estimador) nunca são mescladas a outro perfil, então o perfil atual “{profile}” não tem canal de estimador para configurar. Selecione Inspirado no TokenPilot e esta seção ganha uma escolha de Canal — reutilize provedores configurados (modelo do host) ou um endpoint direto compatível com OpenAI.",
			"estimator.provider": "Provedor",
			"estimator.provider.placeholder": "Vazio segue o modelo padrão da sessão; escolha no menu suspenso ou digite um id personalizado",
			"estimator.model.placeholder": "Vazio segue o modelo padrão da sessão; escolha no menu suspenso ou digite um id personalizado",
			"estimator.hostReuse": "O canal do host reutiliza os provedores e as credenciais que você já configurou no DSH, portanto nenhuma chave de API é necessária — e nenhuma é aceita aqui.",
			"estimator.hostRoute": "Rota efetiva: {route}.",
			"estimator.hostUnresolved": "ainda não determinada (escolha um modelo padrão nas configurações do DSH ou indique um provedor e um modelo aqui)",
			"estimator.baseUrl": "URL base do endpoint (/v1)",
			"estimator.model": "Modelo",
			"estimator.apiKey": "Chave de API (somente escrita, nunca exibida)",
			"estimator.apiKey.placeholder": "Digite a chave do endpoint; saia do campo para salvar",
			"estimator.apiKey.set": "Definida · digite um novo valor para sobrescrever",
			"estimator.apiKey.clear": "Limpar",
			"estimator.apiKey.overwrite": "Há um segredo armazenado; digite um novo valor e saia do campo para sobrescrevê-lo.",
			"detail.tokenpilot-inspired": "Camada sobre o Equilibrado: ponteiros de deduplicação, isenção de recuperação, localizadores de resumo, estabilização de prefixo e semântica de estado de leitura; o estimador precisa de um endpoint configurado à parte",
			"profile.custom": "Personalizado / Experimental",
			"profile.native": "Base nativa",
			"profile.off": "Plugin desligado",
			"profile.current": "Perfil atual",
			"detail.balanced": "Reduz resultados novos de ferramentas de forma determinística; envelhece resultados antigos em marcos altos",
			"detail.cache-strict": "Envelhece o histórico enviado apenas sob pressão confirmada de capacidade; os acertos de cache do provedor continuam sendo best-effort",
			"detail.savings": "Usa alvos menores e envelhece os resultados antigos de ferramentas mais cedo; não garante uma requisição mais barata",
			"detail.adaptive": "Usa o Fresh/Aggregate do Equilibrado; envelhece o histórico apenas quando o uso oficial adjacente e os preços oficiais atuais provam uma economia clara",
			"detail.custom": "Escolha etapas implementadas e limiares medidos para novas sessões",
			"detail.native": "Usa apenas a poda nativa de cabeça/cauda do Harness",
			"detail.off": "Desativa o seletor determinístico; o auto-compact nativo continua configurado à parte",
			"autoCompact.title": "Nível de disparo do Auto Compact",
			"autoCompact.description": "O Auto Compact orientado por modelo dispara quando o uso da requisição ultrapassa este nível. O gatilho do History, a recuperação mínima e a cauda recente do perfil Standard acompanham o nível; mudanças afetam apenas novas sessões.",
			"autoCompact.inputLabel": "Limiar do Auto Compact (%)",
			"autoCompact.sliderLabel": "Controle deslizante do limiar do Auto Compact",
			"autoCompact.quick": "Valores rápidos",
			"autoCompact.riskLow": "Abaixo da faixa recomendada: disparar mais cedo aumenta chamadas de sumarização e reconstruções de prefixo.",
			"autoCompact.riskHigh": "Acima da faixa recomendada: a capacidade de contexto é dividida entre requisições e saída, então disparar mais tarde reduz a margem para saídas grandes únicas, raciocínio e schemas de ferramentas.",
			"autoCompact.invalid": "O limiar do Auto Compact deve ser um inteiro entre 50 e 90.",
			"autoCompact.save": "Salvar limiar do Auto Compact",
			"autoCompact.summaryHint": "Limiar do Auto Compact: {percent}%. Altere nas Configurações.",
			"codeSkeleton.title": "Compressão por esqueleto de código (opcional)",
			"codeSkeleton.description": "Chave ortogonal, independente dos perfis acima. Quando ativada, um resultado novo de ferramenta com código-fonte grande demais tenta primeiro um esqueleto que mantém imports e declarações (corpos omitidos, linhas de erro mantidas) e, em caso de falha, recorre à poda de cabeçalho original. Requer o tokenizer exato; mudanças afetam apenas novas sessões.",
			"codeSkeleton.enabled": "Compressão por esqueleto de código",
			"codeSkeleton.enabled.on": "Ligado",
			"codeSkeleton.enabled.off": "Desligado (padrão)",
			"sediment.title": "Sedimentação ao fim do turno (experimental)",
			"sediment.description": "Quando ativada, cada turno concluído substitui seu intervalo de chamadas de ferramentas por um único cartão de sedimento persistente (linhas de erro verbatim + listas de arquivos / esqueletos de código + estatísticas de omissão), reduzindo a janela ativa e adiando a compactação oficial. Observação: as mensagens substituídas saem da visão do histórico (os originais ficam no log da sessão e podem ser recuperados pelos números de sequência do cartão); aplica-se apenas a sessões recém-observadas.",
			"sediment.enabled": "Sedimentação ao fim do turno",
			"sediment.enabled.on": "Ligado",
			"sediment.enabled.off": "Desligado (padrão)",
			"monitor.fab.title": "Monitor de compressão",
			"monitor.panel.title": "Monitor de compressão",
			"monitor.panel.net": "Δ líquido",
			"monitor.panel.gross": "Δ bruto",
			"monitor.panel.offsets": "Δ de reconsulta",
			"monitor.panel.totalNet": "Total líquido (todas as sessões)",
			"monitor.panel.totalGross": "Total bruto (todas as sessões)",
			"monitor.panel.totalOffsets": "Total de compensações (todas as sessões)",
			"monitor.panel.compositionBackfill": "estimativa de recomposição",
			"monitor.panel.cumulative": "Acumulado (por N chamadas)",
			"monitor.panel.money": "Estimativa em dinheiro",
			"monitor.panel.composition": "Como economiza (por caminho)",
			"monitor.panel.compositionScope": "Última sessão comprimida",
			"monitor.panel.context": "Ocupação de contexto",
			"monitor.panel.suggest": "A ocupação de contexto atingiu {pct}% — perto da zona de esquecimento catastrófico; considere comprimir ou aparar o histórico",
			"monitor.panel.cacheHit": "Taxa de acerto de cache",
			"monitor.panel.cost": "Custo (real / economia est.)",
			"monitor.panel.sedimentCuts": "Cortes de sedimento",
			"monitor.panel.sedimentConservative": "Sedimento: modo conservador (retorno de economia líquida)",
			"monitor.panel.stale": "Snapshot inacessível — mostrando os últimos dados",
			"monitorPanel.title": "Painel do monitor de compressão",
			"monitorPanel.description": "Quando ativado, um balão flutuante arrastável aparece ao lado da área de entrada — abra-o para acompanhar o estado da compressão em tempo real: economia líquida (base exata), taxa de acerto de cache, estimativa de custo, o portão de resumo de intenção ao fim do turno e as compensações recentes. O painel pode substituir temporariamente a chave de resumo de intenção da sessão atual. As estatísticas persistem no SQLite e sobrevivem a reinícios do host.",
			"monitorPanel.enabled": "Painel do monitor",
			"monitorPanel.enabled.on": "Ligado",
			"monitorPanel.enabled.off": "Desligado (padrão)",
			"custom.title": "Política personalizada",
			"custom.settingsHint": "Edite os parâmetros detalhados em Configurações > Seletor de compressão de contexto.",
			"custom.sessionScope": "As alterações salvas se aplicam quando o runtime de compressão atual observa uma sessão pela primeira vez. Uma sessão já observada por esse runtime mantém sua política congelada.",
			"custom.measurement": "Primeiro o tokenizer exato da DeepSeek; estimativa de tokenizer com retorno de calibração. Nunca chars/4. A atribuição de cache permanece desconhecida.",
			"custom.unit": "Unidade canônica",
			"custom.unit.tokens": "Tokens",
			"custom.unit.contextPercent": "Porcentagem de contexto",
			"custom.enabled": "Ativado",
			"custom.enabled.on": "Ligado",
			"custom.enabled.off": "Desligado",
			"custom.fresh.enabled": "Ativar Fresh",
			"custom.fresh.trigger": "Gatilho do Fresh",
			"custom.fresh.target": "Alvo do Fresh",
			"custom.aggregate.enabled": "Ativar Aggregate",
			"custom.aggregate.trigger": "Gatilho do Aggregate",
			"custom.aggregate.target": "Alvo do Aggregate",
			"custom.history.enabled": "Ativar History",
			"custom.history.trigger": "Gatilho do History",
			"custom.history.keepRecentToolCalls": "Chamadas de ferramentas recentes protegidas",
			"custom.history.keepRecentTokens": "Cauda recente protegida de resultados de ferramentas",
			"custom.history.minReclaim": "Recuperação mínima",
			"custom.prefixPolicy": "Política de prefixo enviado",
			"custom.prefixPolicy.preserve": "Preservar até pressão de capacidade",
			"custom.prefixPolicy.pressureBreak": "Permitir o envelhecimento rotineiro do histórico",
			"custom.experimental": "Experimental: estes controles são exclusivos do Personalizado e nunca são adicionados aos perfis padrão.",
			"custom.tailTrim.enabled": "Ativar TailTrim (experimental)",
			"custom.tailTrim.trigger": "Gatilho do TailTrim",
			"custom.tailTrim.warning": "O TailTrim exige o tokenizer exato e substitui no máximo um grupo completo, concluído, sem erros e apenas de ferramentas por uma referência recuperável. Ele compartilha com o History as Chamadas de ferramentas recentes protegidas, a Cauda recente protegida de resultados de ferramentas e a Recuperação mínima. Reescreve um prefixo enviado e pode reduzir os acertos de cache.",
			"custom.save": "Salvar política personalizada",
			"custom.reset": "Redefinir política personalizada",
			"custom.invalid": "Os valores da política personalizada são inválidos.",
			"savings.title": "Economia (este processo)",
			"savings.netExact": "Economado líquido (base exata)",
			"savings.netEstimated": "Economado líquido (base estimada)",
			"savings.gross": "Economado bruto (no momento da publicação)",
			"savings.offsets": "Compensações (conteúdo comprimido relido por completo)",
			"savings.empty": "Nenhuma compressão ainda — as economias líquidas aparecem após a primeira redução efetivar-se.",
			"savings.basisExact": "exata",
			"savings.basisEstimated": "estimada",
			"savings.basisNote": "As bases são informadas separadamente e nunca somadas: exata = tokenizer DeepSeek; estimada = chars/4. Um esqueleto seguido de leitura completa conta como economia negativa (o líquido pode ficar abaixo de zero).",
			"savings.requests": "Requisições",
			"savings.cacheHit": "Taxa de acerto de cache",
			"savings.actualCost": "Custo real (preços oficiais)",
			"savings.savedMoney": "Custo economado estimado (preço de entrada)",
			"savings.perSession": "Sessão",
			"savings.focus": "foco",
			"savings.degraded": "Persistência degradada — estatísticas só em memória",
			"savings.persisted": "Persistido",
			"savings.pageNext": "Próxima",
			"savings.pagePrev": "Anterior",
			"savings.sessions": "Razão de sessões",
			"savings.money": "Dinheiro economado (ponderado por cache)",
			"savings.cumulative": "Acumulado (ao longo de N chamadas)",
			"profile.flash-tuned": "Flash-tuned",
			"detail.flash-tuned": "Flash optimized",
			"llm.title": "Uso de LLM para compressão",
			"llm.recommend": "Compressão, dobra de fim de turno e estimador chamam um LLM. Prefira um endpoint local ou auto-hospedado na LAN compatível com OpenAI — Ollama, LM Studio, llama.cpp auto-hospedado, vLLM, SGLang, Strata, Ninfer e runtimes semelhantes — para que cada corte não gaste tokens nem custo da conversa.",
			"llm.status": "Estimador: {estimator} · Dobra de fim de turno: {fold}",
			"llm.route.off": "não configurado (somente regras / cartão mecânico, sem chamadas LLM)",
			"llm.route.host": "modelo hospedeiro {route} (compartilha provider/model com a conversa; gasta tokens da conversa)",
			"llm.route.direct": "endpoint direto {route} (local recomendado)",
			"llm.hostWarning": "Ainda há canal no modelo hospedeiro: compressão e conversa compartilham o mesmo provider/model, cada corte/dobra gasta tokens e custo da conversa.",
			"llm.foldHint": "Os dois níveis de dobra vêm da configuração de implantação: sediment.foldMode: direct com foldBaseUrl + foldStrata* (entrada ≤2K) e foldLocal35* (entrada 2–8K).",
			"estimator.hostWarning": "O canal hospedeiro compartilha provider/model com a conversa: chamadas do estimador gastam tokens e custo. Prefira um endpoint local direto.",
			"statusHeader.title": "Current state",
			"statusHeader.profile": "Active profile",
			"statusHeader.threshold": "Trigger level",
			"statusHeader.netSaved": "Net saved",
			"statusHeader.mode": "Turn-tail sediment",
			"statusHeader.routePending": "route pending",
			"sediment.mode": "Mode",
			"sediment.mechanical": "Mechanical",
			"sediment.llmFirst": "LLM first",
			"sediment.modeNeedsRoute": "LLM first is selected but the fold route has no endpoint, so no model call happens.",
			"sediment.goRouting": "Configure it under Routing and cost",
			"group.profiles": "Profiles",
			"group.threshold": "Trigger level",
			"group.capabilities": "Capabilities",
			"group.routing": "Routing and cost",
			"group.advanced": "Advanced",
			"group.collapse": "Collapse",
			"group.expand": "Expand",
			"group.takeover": "Assunção da compactação completa",
			"takeover.title": "Assunção da compactação completa: faixas e limite de retenção",
			"takeover.description": "Assume a compactação global do Host: com janela de 400k ou mais, o disparo segue as faixas absolutas (a faixa de pressão economiza primeiro, a forçada mantém a sessão viva) e a cauda é preservada literalmente até o número de tokens configurado, alinhada a uma quebra natural. Desligado = comportamento do Host, literal.",
			"takeover.digestLabel": "Digest por turno (interruptor mestre)",
			"takeover.digestHint": "Desligado mantém a linha idêntica à do Host; só LIGADO a troca pelo motor deste plugin (exige reinício).",
			"takeover.switchLabel": "Assumir a compactação completa",
			"takeover.dangerConfirm": "O ponto de disparo e o limite de retenção passam a ser decisão deste plugin, não a proporção de 80% do Host. Ativar?",
			"takeover.switchHint": "Desligado volta ao Host na hora (retorno sem custo); ligado aplica as faixas já, a configuração da linha após reiniciar.",
			"takeover.triggerLabel": "Faixa de pressão (tokens)",
			"takeover.urgentLabel": "Faixa forçada (tokens)",
			"takeover.upgradeLabel": "Permitir elevar para 500k",
			"takeover.upgradeDanger": "Incomum: só para janelas confirmadas bem acima de 400k; sem esta marca uma faixa forçada acima de 400000 é recusada.",
			"takeover.upgradeRequired": "Uma faixa forçada acima de 400000 exige antes «Permitir elevar para 500k»",
			"takeover.urgentAboveTrigger": "A faixa forçada deve ser maior que a faixa de pressão",
			"takeover.retainLabel": "Cauda preservada literalmente (tokens)",
			"takeover.headroomLabel": "Reserva por saída (tokens)",
			"takeover.ratioLabel": "Limiar de proporção (%)",
			"takeover.ratioFollow": "Vazio = seguir o controle do Auto Compact",
			"takeover.snapLabel": "Alinhamento do limite de retenção",
			"takeover.snap.natural": "Quebra natural (recomendado)",
			"takeover.snap.round": "Início do turno inteiro",
			"takeover.snap.off": "Sem alinhamento",
			"takeover.coverageLabel": "A faixa de pressão exige cobertura do digest",
			"takeover.coverageHint": "Sem cobertura suficiente espera; só a faixa forçada usa o caminho caro (economia). A faixa forçada ignora isto.",
			"takeover.throttleLabel": "Intervalo mínimo entre compactações forçadas (ms)",
			"takeover.maxPerTurnLabel": "Compactações por turno (máx.)",
			"takeover.restartHint": "O limiar de proporção e a reserva vão na linha de composição e exigem reinício; faixas e limite de retenção valem imediatamente.",
			"takeover.notSidecar": "Não é um sidecar: substitui a entrada do motor de compactação do Host. Desligue para voltar.",
			"profileGroup.main": "Everyday",
			"profileGroup.advanced": "Cost-aware",
			"profileGroup.experimental": "Experimental",
			"capabilities.title": "Capability matrix",
			"capabilities.capability": "Capability",
			"capabilities.impact": "Impact",
			"capabilities.state": "State",
			"capabilities.locked": "Requires the TokenPilot-inspired profile",
			"capabilities.on": "On",
			"capabilities.off": "Off",
			"capabilities.cardMergeKnobs": "Read-only: max {maxCards} cards / min {minTokens} tok / break-even {breakEven} turns",
			"capabilities.code-skeleton": "Code skeleton",
			"capabilities.code-skeleton.impact": "Keep a structural skeleton instead of the full body",
			"capabilities.code-skeleton.hint": "Independent switch, on by default; unrelated to the profile.",
			"capabilities.sediment": "Turn-tail sediment",
			"capabilities.sediment.impact": "Replace a whole turn with one sediment card",
			"capabilities.sediment.hint": "Mode is mechanical (zero LLM) or LLM first (ask the model, fall back on failure).",
			"capabilities.forward": "Progress-board reference",
			"capabilities.forward.impact": "Let compression see what comes next, not only what happened",
			"capabilities.forward.hint": "Needs dsh-progress-union with the session board enabled; with no board the switch does nothing. When off, the board is not read at all and the card loses its 后续任务 section.",
			"capabilities.forward.note": "Needs a live dsh-progress-union board",
			"capabilities.monitor-panel": "Monitor panel",
			"capabilities.monitor-panel.impact": "Show the floating panel; no behaviour change",
			"capabilities.monitor-panel.hint": "Visibility only.",
			"capabilities.dedupe": "Dedupe pointers",
			"capabilities.dedupe.impact": "Rewrite duplicate tool results as pointers",
			"capabilities.dedupe.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.summary-locator": "Summary locator",
			"capabilities.summary-locator.impact": "Add source locators to summaries",
			"capabilities.summary-locator.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.prefix-stabilizer": "Prefix stabilizer",
			"capabilities.prefix-stabilizer.impact": "Fewer cache misses from prefix churn",
			"capabilities.prefix-stabilizer.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.read-state": "Read state",
			"capabilities.read-state.impact": "Compress repeated re-reads of read results",
			"capabilities.read-state.hint": "Only active under the TokenPilot-inspired profile.",
			"capabilities.card-merge": "CardMerge",
			"capabilities.card-merge.impact": "Merge adjacent small cards (experimental)",
			"capabilities.card-merge.hint": "Shows the three thresholds read-only.",
			"routing.title": "Routing and cost",
			"routing.description": "Every path that can spend a model call lives here; an unconfigured route costs nothing.",
			"routing.foldRoute": "Sediment narrative route",
			"routing.estimatorRoute": "Estimator route",
			"routing.estimatorNote": "Used only by the TokenPilot-inspired profile",
			"routing.costNote": "A host-model route shares provider/model with the conversation: every landed sediment adds one call.",
			"routing.foldMissing": "Sediment is LLM first but the fold route is empty: the runtime degrades to mechanical (zero calls).",
			"autoCompact.effective": "Effective",
			"custom.resetConfirm": "Reset the custom policy?",
			"intentRetired.title": "Turn-tail intent summary retired",
			"intentRetired.description": "It folded into turn-tail sediment. Users who had it on were migrated to \"LLM first\" automatically; the migration moves the switch only, never the endpoints (a zero-cost safe landing).",
			"intentRetired.goRouting": "Configure the endpoint",
			"intentRetired.dismiss": "Got it",
			"group.lean": "camada lean (economia)",
			"lean.title": "camada lean: limite / superficie de ferramentas / prompts",
			"lean.description": "Sem prompt extra e sem forcar PTC: esta camada usa apenas mecanismos que o Host ja expoe - um limite de razao mais cedo, corte da superficie de ferramentas e zerar as duas secoes de orientacao proprias.",
			"lean.surfaceLabel": "Aplica-se a",
			"lean.surface.auto": "auto (perfil economia)",
			"lean.surface.on": "forcar ligado",
			"lean.surface.off": "forcar desligado",
			"lean.surfaceHint": "auto = apenas no perfil economia; on/off forca. Com lean ativo ele substitui as faixas 350k/400k da tomada: sao mutuamente exclusivas.",
			"lean.ratioLabel": "Razao de compactacao",
			"lean.promptFreeLabel": "Sem prompts",
			"lean.promptFreeHint": "Nao registra nenhuma das duas secoes permanentes e remove a nota PTC das descricoes (as ferramentas seguem chamaveis).",
			"lean.immediateLabel": "Limite imediato",
			"lean.immediateHint": "Desligado (padrao) grava o limite na config da linha (requer reinicio); ligado sobrescreve em execucao.",
			"lean.noPtcLabel": "Nunca forcar PTC",
			"lean.noPtcHint": "Nunca chama presentAs: uma instalacao PTC mantem a apresentacao do Host.",
			"lean.denyLabel": "Lista de exclusao de ferramentas",
			"lean.denyHint": "Apenas ferramentas herdadas (global/ancestral) podem ser cortadas; um nome registrado no proprio agente aparece abaixo como nao cortavel. Nomes desconhecidos sao ignorados com aviso.",
			"lean.restartHint": "Momento: o limite vive na config da linha (reinicio); corte e prompts valem na proxima montagem.",
			"lean.notSidecar": "Nao e um sidecar: reutiliza o motor de compactacao e o registro do Host, e apenas zera o custo fixo no perfil economia.",
			"group.segment": "Pré-condensação por ponto de corte (cache / aterrissagem)",
			"segment.title": "Pré-condensação: pré-cálculo / aterrissagem / limites de cache",
			"segment.description": "Assim que um ponto de corte aparece, o trecho é condensado em segundo plano numa ficha (só cálculo, sem escrita); a substituição só acontece no momento de aterrissagem. Todos os limites de custo estão aqui: entradas de cache, tamanho mínimo e fichas por turno.",
			"segment.precomputeLabel": "Ativar o pré-cálculo (interruptor principal)",
			"segment.precomputeHint": "Desligado significa que o pipeline não corre e os outros campos não têm efeito.",
			"segment.applyAtLabel": "Momento de aterrissagem",
			"segment.applyAt.turn-end": "Fim do turno (padrão, ficha de turno inteiro)",
			"segment.applyAt.pre-step": "Antes do próximo passo (substituição antecipada)",
			"segment.applyAt.off": "Sem aterrissagem (apenas pré-cálculo)",
			"segment.applyAtHint": "Só pre-step substitui realmente o contexto antes; turn-end apenas registra no fim do turno.",
			"segment.minTokensLabel": "Tamanho mínimo compactável (tokens)",
			"segment.maxPerTurnLabel": "Fichas por turno (máx.)",
			"segment.ttlLabel": "Vida do cache (ms)",
			"segment.cacheMaxLabel": "Entradas de cache por sessão (máx.)",
			"segment.diskCacheLabel": "Espelhar rascunhos em disco",
			"segment.diskCacheHint": "Reutilizáveis após reiniciar; linhas expiradas ou corrompidas são ignoradas.",
			"segment.gateLabel": "Portão de custo do cache",
			"segment.gate.strict": "strict (só pre-step)",
			"segment.gate.off": "off (sem portão)",
			"segment.gateHint": "strict só vale no nível pre-step: mesmo um acerto de cache tem de ser barato.",
			"segment.restartHint": "Momento: o interruptor e os limites valem na próxima montagem; a config de linha já escrita exige reinício.",
			"segment.notSidecar": "Não é um sidecar: o pré-cálculo reusa o motor de compactação do Host e aterrissa na mesma transação.",
			"lean.masked": "cortado",
			"lean.unmaskable": "nao cortavel (escopo do agente ou reservado)",
			"lean.unknown": "desconhecido (ignorado)",
			"lean.pending": "nao aplicado",
			"lean.maskUnavailable": "sem leitura ainda (nada cortado nesta sessao)"
		};
		//#endregion
		//#region src/client/preset-options.ts
		/** The namespace key holding every tokenpilot-inspired sub-capability override. */
		const PRESET_OPTIONS_KEY = "presetOptions";
		/** Every field a patch may address, in the schema's own order. The retired
		*  review-gate keys are deliberately absent: nothing writes them any more, and
		*  a stored document that still carries them is tolerated by the decoders. */
		const PRESET_OPTION_KEYS = [
			"dedupeToolResults",
			"summaryLocator",
			"prefixStabilizer",
			"readState",
			"estimatorMode",
			"estimatorProvider",
			"estimatorModel",
			"estimatorBaseUrl",
			"estimatorApiKey",
			"estimatorTimeoutMs",
			"advisorMode",
			"advisorTimeoutMs",
			"advisorRefreshTurns",
			"advisorScoreThreshold",
			"advisorSampleLimit",
			"advisorMinTokens"
		];
		/**
		* Plan the path ops one patch needs against the section currently stored.
		*
		* Fields already at their requested value produce no op, so a re-selected
		* value neither rewrites the document nor reports a save the Host never
		* committed.
		*
		* @param current - the decoded `presetOptions` section, when one is stored.
		* @param patch - the fields to write or clear.
		* @returns the ordered ops, empty when the patch changes nothing.
		*/
		function planPresetOptionsOps(current, patch) {
			const stored = current;
			const ops = [];
			for (const key of PRESET_OPTION_KEYS) {
				if (!Object.hasOwn(patch, key)) continue;
				const value = patch[key];
				const path = [PRESET_OPTIONS_KEY, key];
				if (value === void 0) {
					if (stored?.[key] !== void 0) ops.push({
						op: "unset",
						path
					});
					continue;
				}
				if (stored?.[key] === value) continue;
				ops.push({
					op: "set",
					path,
					value
				});
			}
			return ops;
		}
		/**
		* Test whether one resolved settings document already carries every planned op.
		*
		* @param settings - the resolved namespace section after a write.
		* @param ops - the ops that write submitted.
		* @returns whether every named field holds its requested state.
		*/
		function presetOptionsOpsAccepted(presetOptions, ops) {
			if (ops.length === 0) return true;
			if (presetOptions === void 0) return false;
			const stored = presetOptions;
			return ops.every((op) => {
				const key = op.path[op.path.length - 1];
				if (key === void 0) return false;
				return op.op === "set" ? stored[key] === op.value : stored[key] === void 0;
			});
		}
		//#endregion
		//#region src/client/path-ops.ts
		const isPlainRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
		/** Write `value` at `path`, copying every object on the way down. */
		function writePath(node, path, value) {
			const [head, ...rest] = path;
			if (rest.length === 0) return {
				...node,
				[head]: value
			};
			const child = node[head];
			if (child !== void 0 && !isPlainRecord(child)) return void 0;
			const next = writePath(isPlainRecord(child) ? child : {}, rest, value);
			return next === void 0 ? void 0 : {
				...node,
				[head]: next
			};
		}
		/** Delete the leaf at `path`; an absent leaf is a no-op, not a failure. */
		function clearPath(node, path) {
			const [head, ...rest] = path;
			if (rest.length === 0) {
				const { [head]: _dropped, ...kept } = node;
				return kept;
			}
			const child = node[head];
			if (child === void 0) return { ...node };
			if (!isPlainRecord(child)) return void 0;
			const next = clearPath(child, rest);
			return next === void 0 ? void 0 : {
				...node,
				[head]: next
			};
		}
		/**
		* Apply `ops` to a shallow-cloned settings document and return the new
		* document, or `undefined` when any op is malformed or would have to clobber a
		* non-object value (fail-closed: the caller must not persist a partial write).
		*/
		function applyPathOps(doc, ops) {
			let next = doc;
			for (const op of ops) {
				const path = op.path;
				if (!Array.isArray(path) || path.length === 0 || path.some((seg) => typeof seg !== "string" || seg.length === 0)) return;
				if (op.op === "set") {
					const written = writePath(next, path, op.value);
					if (written === void 0) return void 0;
					next = written;
				} else if (op.op === "unset") {
					const cleared = clearPath(next, path);
					if (cleared === void 0) return void 0;
					next = cleared;
				} else return;
			}
			return next;
		}
		//#endregion
		//#region src/client/bridge-scope.ts
		const SETTINGS_ROUTE = "/api/dsh-context-compression-improved/settings";
		const POLL_MS = 4e3;
		function createBridgeScope() {
			let snapshot = {
				status: "loading",
				value: void 0,
				revision: void 0,
				writable: true,
				base: void 0,
				user: void 0,
				mode: "host"
			};
			const listeners = /* @__PURE__ */ new Set();
			let pollTimer;
			const emit = () => {
				for (const listener of listeners) listener();
			};
			const applyDoc = (doc, revision) => {
				const value = decodeSettings(doc);
				const next = {
					status: value === void 0 ? "unavailable" : "ready",
					value,
					revision,
					writable: true,
					base: void 0,
					user: void 0,
					mode: "host"
				};
				if (JSON.stringify(next) !== JSON.stringify(snapshot)) {
					snapshot = next;
					emit();
				}
			};
			async function refresh() {
				try {
					const response = await fetch(SETTINGS_ROUTE, { headers: { "cache-control": "no-cache" } });
					if (!response.ok) throw new Error(`settings bridge ${response.status}`);
					const body = await response.json();
					applyDoc(body.doc, body.revision ?? void 0);
				} catch {
					if (snapshot.status !== "unavailable") {
						snapshot = {
							...snapshot,
							status: "unavailable"
						};
						emit();
					}
				}
			}
			async function writeDoc(next) {
				const response = await fetch(SETTINGS_ROUTE, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ doc: next })
				});
				if (!response.ok) return false;
				const body = await response.json();
				if (body.ok !== true) return false;
				applyDoc(body.doc ?? next, (snapshot.revision ?? 0) + 1);
				return true;
			}
			const cloneDoc = () => {
				const value = snapshot.value;
				return value === void 0 ? {} : structuredClone(value);
			};
			return {
				getSnapshot: () => snapshot,
				subscribe: (listener) => {
					listeners.add(listener);
					if (listeners.size === 1) {
						refresh();
						pollTimer = setInterval(() => {
							refresh();
						}, POLL_MS);
					}
					return () => {
						listeners.delete(listener);
						if (listeners.size === 0 && pollTimer !== void 0) {
							clearInterval(pollTimer);
							pollTimer = void 0;
						}
					};
				},
				set: async (field, value) => {
					const next = cloneDoc();
					next[field] = value;
					return writeDoc(next);
				},
				unset: async (field) => {
					const next = cloneDoc();
					delete next[field];
					return writeDoc(next);
				},
				mutate: async (ops) => {
					const next = applyPathOps(cloneDoc(), ops);
					if (next === void 0) return false;
					return writeDoc(next);
				},
				refresh: () => {
					refresh();
				}
			};
		}
		//#endregion
		//#region src/client/index.ts
		const inject = ["slots", "locale"];
		const NS = "context-compression";
		/** 0.1.7: the profile entry whose config carries the compression settings doc. */
		const ENTRY_ID = "context-compression-improved-bundle";
		function sameCustomPolicy(left, right) {
			if (left.version !== 3 || right.version !== 3) return false;
			return left.version === right.version && left.unit === right.unit && left.prefixPolicy === right.prefixPolicy && left.fresh.enabled === right.fresh.enabled && left.fresh.trigger === right.fresh.trigger && left.fresh.target === right.fresh.target && left.aggregate.enabled === right.aggregate.enabled && left.aggregate.trigger === right.aggregate.trigger && left.aggregate.target === right.aggregate.target && left.history.enabled === right.history.enabled && left.history.trigger === right.history.trigger && left.history.keepRecentToolCalls === right.history.keepRecentToolCalls && left.history.keepRecentTokens === right.history.keepRecentTokens && left.history.minReclaim === right.history.minReclaim && left.tailTrim.enabled === right.tailTrim.enabled && left.tailTrim.trigger === right.tailTrim.trigger;
		}
		/**
		* Host locale APIs throw on duplicate writes: `addLanguage` when the global
		* catalog already has the id (`... is already registered`), and `register` when
		* the namespace already carries that locale (`... already has locale "..."`).
		* This plugin is mounted twice by name (bundle row + estimator-catalog row) and
		* re-runs apply on `_reload`, so both throws are expected benign skips — the
		* entry is already present and usable — and must never surface as warning noise.
		*/
		function isBenignLocaleDuplicate(error) {
			return error instanceof Error && /already (?:registered|has locale)/.test(error.message);
		}
		function apply(ctx) {
			try {
				ctx.locale.register(NS, {
					zh,
					en
				});
			} catch (error) {
				if (!isBenignLocaleDuplicate(error)) console.warn("[dsh-context-compression-improved] locale zh/en register failed:", error);
			}
			const languages = [
				{
					id: "de",
					label: "Deutsch",
					dict: de
				},
				{
					id: "es",
					label: "Español",
					dict: es
				},
				{
					id: "fr",
					label: "Français",
					dict: fr
				},
				{
					id: "it",
					label: "Italiano",
					dict: it
				},
				{
					id: "ja",
					label: "日本語",
					dict: ja
				},
				{
					id: "ko",
					label: "한국어",
					dict: ko
				},
				{
					id: "ru",
					label: "Русский",
					dict: ru
				},
				{
					id: "pt",
					label: "Português (Brasil)",
					dict: pt
				}
			];
			for (const language of languages) {
				try {
					ctx.locale.register(NS, language.id, language.dict);
				} catch (error) {
					if (!isBenignLocaleDuplicate(error)) console.warn(`[dsh-context-compression-improved] locale "${language.id}" dictionary registration failed:`, error);
				}
				try {
					ctx.locale.addLanguage({
						id: language.id,
						label: language.label,
						fallback: "en"
					});
				} catch (error) {
					if (!isBenignLocaleDuplicate(error)) console.warn(`[dsh-context-compression-improved] locale "${language.id}" language registration failed:`, error);
				}
			}
			const tNav = ctx.locale?.bind?.(NS) ?? ((key) => key);
			let configFormsHandle;
			/** Last monitorPanel.enabled seen through whichever scope is current (FAB 读数缓存). */
			let monitorPanelEnabledCache = false;
			/** configForms 臂是否已经成功读过一次文档(FAB 读数是否可信)。 */
			let nativeMonitorReady = false;
			/** 浮动监控面板(FAB): body 级幂等单例。enabled 读数走双臂 scope 的投影缓存。 */
			let readMonitorPanelEnabled = () => monitorPanelEnabledCache;
			let clientViewSessionId;
			try {
				initMonitorFab({
					t: tNav,
					sessionIdOf: () => clientViewSessionId,
					enabledOf: () => readMonitorPanelEnabled(),
					fetchSnapshot: async (sessionId) => {
						const query = sessionId === void 0 ? "" : `?sessionId=${encodeURIComponent(sessionId)}`;
						const response = await fetch(`/api/dsh-context-compression-improved/monitor${query}`, { headers: { "cache-control": "no-cache" } });
						if (!response.ok) throw new Error(`monitor snapshot ${response.status}`);
						return await response.json();
					}
				});
			} catch (error) {
				console.warn("[dsh-context-compression-improved] 监控浮动球挂载失败(不影响设置分节):", error);
			}
			const bridgeScope = createBridgeScope();
			bridgeScope.refresh();
			const bridgeReadEnabled = () => decodeSettings(bridgeScope.getSnapshot().value)?.monitorPanel?.enabled ?? false;
			readMonitorPanelEnabled = () => configFormsHandle !== void 0 && nativeMonitorReady ? monitorPanelEnabledCache : bridgeReadEnabled();
			try {
				ctx.inject(["configForms"], (configFormsArg) => {
					const svc = configFormsArg?.configForms;
					const face = svc !== void 0 && svc !== null ? svc : configFormsArg;
					configFormsHandle = typeof face?.get === "function" ? face : void 0;
					if (configFormsHandle !== void 0) try {
						const form = configFormsHandle.get(ENTRY_ID);
						const refresh = () => {
							monitorPanelEnabledCache = decodeSettings(form.getSnapshot().value?.settings)?.monitorPanel?.enabled ?? false;
							nativeMonitorReady = true;
						};
						refresh();
						form.subscribe(() => {
							try {
								refresh();
							} catch {}
						});
					} catch (error) {
						console.warn("[dsh-context-compression-improved] FAB 读数预热失败(沿用桥面):", error);
					}
				});
			} catch (error) {
				console.warn("[dsh-context-compression-improved] configForms 臂挂载失败(桥面继续服务):", error);
			}
			/** configForms 原生 scope（0.1.7+）：volatile entry 字段权威写路径。 */
			const scopeFromConfigForms = (service) => {
				const form = service.get(ENTRY_ID);
				const readDoc = () => decodeSettings(form.getSnapshot().value?.settings);
				let projectedSource;
				let projected = {
					status: "loading",
					value: void 0,
					revision: void 0,
					writable: false,
					base: void 0,
					user: void 0,
					mode: "host"
				};
				return {
					getSnapshot() {
						const snap = form.getSnapshot();
						if (snap !== projectedSource) {
							projectedSource = snap;
							projected = {
								status: snap.status ?? "loading",
								value: decodeSettings(snap.value?.settings),
								revision: snap.revision ?? void 0,
								writable: snap.writable ?? false,
								base: snap.base,
								user: snap.user,
								mode: snap.mode ?? "host"
							};
						}
						monitorPanelEnabledCache = projected.value?.monitorPanel?.enabled ?? false;
						nativeMonitorReady = true;
						return projected;
					},
					subscribe: (listener) => form.subscribe(listener),
					set: async (field, value) => {
						const next = { ...readDoc() ?? {} };
						next[field] = value;
						return form.set("settings", next);
					},
					unset: async (field) => {
						const next = { ...readDoc() ?? {} };
						delete next[field];
						return form.set("settings", next);
					},
					mutate: async (ops) => {
						const next = applyPathOps({ ...readDoc() ?? {} }, ops);
						if (next === void 0) return false;
						return form.set("settings", next);
					}
				};
			};
			const injected = () => {
				let scope = bridgeScope;
				if (configFormsHandle !== void 0) try {
					scope = scopeFromConfigForms(configFormsHandle);
				} catch (error) {
					console.warn("[dsh-context-compression-improved] configForms scope 构建失败(回落桥面):", error);
				}
				const writeAndConfirm = async (write, accepts) => {
					const beforeRevision = scope.getSnapshot().revision;
					await write();
					const after = scope.getSnapshot();
					if (after.status !== "ready" || after.value === void 0 || after.revision === beforeRevision || !accepts(after.value)) throw new Error("Context compression settings were not saved.");
				};
				return {
					hooks: { compression: scope },
					select: (profile) => writeAndConfirm(() => scope.set("profile", profile), (settings) => settings.profile === profile),
					saveCustom: (custom) => writeAndConfirm(() => scope.set("custom", custom), (settings) => isCustomCompressionPolicy(settings.custom) && sameCustomPolicy(settings.custom, custom)),
					resetCustom: () => writeAndConfirm(() => scope.set("custom", structuredClone(DEFAULT_CUSTOM_COMPRESSION_POLICY)), (settings) => isCustomCompressionPolicy(settings.custom) && sameCustomPolicy(settings.custom, DEFAULT_CUSTOM_COMPRESSION_POLICY)),
					savePtcCustom: (custom) => writeAndConfirm(() => scope.set("ptcCustom", custom), (settings) => isCustomCompressionPolicy(settings.ptcCustom) && sameCustomPolicy(settings.ptcCustom, custom)),
					resetPtcCustom: () => writeAndConfirm(() => scope.set("ptcCustom", structuredClone(DEFAULT_PTC_COMPRESSION_POLICY)), (settings) => isCustomCompressionPolicy(settings.ptcCustom) && sameCustomPolicy(settings.ptcCustom, DEFAULT_PTC_COMPRESSION_POLICY)),
					saveAutoCompact: (thresholdPercent) => writeAndConfirm(() => scope.set("autoCompact", { thresholdPercent }), (settings) => settings.autoCompact.thresholdPercent === thresholdPercent),
					saveCodeSkeleton: (enabled) => writeAndConfirm(() => scope.set("codeSkeleton", { enabled }), (settings) => settings.codeSkeleton.enabled === enabled),
					saveSediment: (enabled) => {
						const ops = [{
							path: ["sediment", "enabled"],
							op: "set",
							value: enabled
						}];
						const current = scope.getSnapshot().value?.sediment;
						return writeAndConfirm(() => scope.mutate?.(ops) ?? scope.set("sediment", {
							...current ?? { enabled: false },
							enabled
						}), (settings) => settings.sediment?.enabled === enabled);
					},
					saveSedimentMode: (mode) => {
						const ops = [{
							path: ["sediment", "mode"],
							op: "set",
							value: mode
						}];
						const current = scope.getSnapshot().value?.sediment;
						return writeAndConfirm(() => scope.mutate?.(ops) ?? scope.set("sediment", {
							...current ?? { enabled: false },
							mode
						}), (settings) => settings.sediment?.mode === mode);
					},
					saveForward: (enabled) => {
						const ops = [{
							path: ["sediment", "forwardEnabled"],
							op: "set",
							value: enabled
						}];
						const current = scope.getSnapshot().value?.sediment;
						return writeAndConfirm(() => scope.mutate?.(ops) ?? scope.set("sediment", {
							...current ?? { enabled: false },
							forwardEnabled: enabled
						}), (settings) => (settings.sediment?.forwardEnabled ?? true) === enabled);
					},
					saveMonitorPanel: (enabled) => writeAndConfirm(() => scope.set("monitorPanel", { enabled }), (settings) => settings.monitorPanel?.enabled === enabled),
					saveSedimentPatch: (patch) => {
						const entries = Object.entries(patch);
						if (entries.length === 0) return Promise.resolve();
						const ops = entries.map(([key, value]) => ({
							path: ["sediment", key],
							op: "set",
							value
						}));
						const current = scope.getSnapshot().value?.sediment;
						return writeAndConfirm(() => scope.mutate?.(ops) ?? scope.set("sediment", {
							...current ?? { enabled: false },
							...patch
						}), (settings) => entries.every(([key, value]) => {
							return settings.sediment?.[key] === value;
						}));
					},
					savePresetOptions: (options) => {
						const ops = planPresetOptionsOps(scope.getSnapshot().value?.presetOptions, options);
						if (ops.length === 0) return Promise.resolve();
						return writeAndConfirm(() => scope.mutate?.(ops) ?? Promise.resolve(false), (settings) => presetOptionsOpsAccepted(settings.presetOptions, ops));
					}
				};
			};
			const sectionViaAdapter = (props) => {
				const inj = injected();
				const scope = inj.hooks?.compression;
				const useCompression = (selector) => {
					if (!scope) return selector({
						status: "loading",
						value: void 0,
						revision: void 0,
						writable: false,
						base: void 0,
						user: void 0,
						mode: "memory"
					});
					return (0, react.useSyncExternalStore)(scope.subscribe, () => selector(scope.getSnapshot()));
				};
				return (0, react.createElement)(ContextCompressionSettingsSection, {
					...inj,
					...props,
					useCompression
				});
			};
			try {
				ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: "context-compression",
					order: 17,
					label: () => tNav("nav"),
					locale: NS,
					inject: injected
				}, ContextCompressionSettingsSection));
			} catch (error) {
				console.warn("[dsh-context-compression-improved] settings.section 注册失败(宿主无该槽,静默缺席):", error);
			}
			try {
				ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
					name: "conversation.input.left",
					id: "context-compression-session-bind",
					order: 170
				}, (props) => {
					clientViewSessionId = typeof props?.sessionId === "string" && props.sessionId !== "" ? props.sessionId : void 0;
					return null;
				}));
			} catch (error) {
				console.warn("[dsh-context-compression-improved] conversation.input.left 注册失败(旧宿主无该槽,浮动面板回退运行时指针):", error);
			}
			try {
				ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: "dsh-context-compression-improved",
					locale: NS
				}, sectionViaAdapter));
			} catch (error) {
				console.warn("[dsh-context-compression-improved] plugins.bundle.config 注册失败(旧宿主无该槽,静默缺席):", error);
			}
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
