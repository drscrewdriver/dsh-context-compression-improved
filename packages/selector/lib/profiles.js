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
	digestBudgetMs: 2e4,
	digestProtectedUser: true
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
	forwardEnabled: true,
	digestEnabled: false,
	digestProviderKind: "aux",
	digestChunkMaxTokens: 3500,
	digestConcurrency: 2,
	digestCoverageMin: .6,
	digestBudgetMs: 2e4,
	digestProtectedUser: true,
	denoiseEnabled: false,
	denoiseTailWaitMs: 2500,
	denoiseConcurrency: 2,
	denoiseMaxSegmentsPerTurn: 12,
	denoiseProviderKind: "aux",
	denoiseChunkTokens: 8e3,
	denoiseMaxChunks: 4,
	denoiseReasoningTokens: 2e3
};
/**
* Browser-safe mirror of the runtime sediment section (absent inherits the off
* defaults). Strict like the other gates: unknown keys, wrong types, or an
* unparseable extra pattern invalidate the whole section — never coerced.
*/
function decodeSedimentSettings(value) {
	if (value === void 0) return { ...DEFAULT_SEDIMENT_SETTINGS };
	if (!isPlainRecord(value)) return void 0;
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
		"digestProtectedUser",
		"denoiseEnabled",
		"denoiseTailWaitMs",
		"denoiseConcurrency",
		"denoiseMaxSegmentsPerTurn",
		"denoiseProviderKind",
		"denoiseChunkTokens",
		"denoiseMaxChunks",
		"denoiseReasoningTokens"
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
	for (const key of ["tailRoundsKept", "noiseKeepRecentNotices"]) {
		const entry = value[key];
		if (entry !== void 0 && (typeof entry !== "number" || !Number.isSafeInteger(entry) || entry < 0 || entry > 3)) return void 0;
	}
	if (value.floorFraction !== void 0 && (typeof value.floorFraction !== "number" || !Number.isFinite(value.floorFraction) || value.floorFraction < 0 || value.floorFraction > 1)) return void 0;
	if (value.floorCapTokens !== void 0 && (typeof value.floorCapTokens !== "number" || !Number.isSafeInteger(value.floorCapTokens) || value.floorCapTokens < 0)) return void 0;
	if (value.noiseProgressNotice !== void 0 && typeof value.noiseProgressNotice !== "boolean") return void 0;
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
		digestProtectedUser: value.digestProtectedUser ?? DIGEST_FALLBACKS.digestProtectedUser,
		denoiseEnabled: value.denoiseEnabled ?? DENOISE_FALLBACKS.denoiseEnabled,
		denoiseTailWaitMs: value.denoiseTailWaitMs ?? DENOISE_FALLBACKS.denoiseTailWaitMs,
		denoiseConcurrency: value.denoiseConcurrency ?? DENOISE_FALLBACKS.denoiseConcurrency,
		denoiseMaxSegmentsPerTurn: value.denoiseMaxSegmentsPerTurn ?? DENOISE_FALLBACKS.denoiseMaxSegmentsPerTurn,
		denoiseProviderKind: value.denoiseProviderKind ?? DENOISE_FALLBACKS.denoiseProviderKind,
		denoiseChunkTokens: value.denoiseChunkTokens ?? DENOISE_FALLBACKS.denoiseChunkTokens,
		denoiseMaxChunks: value.denoiseMaxChunks ?? DENOISE_FALLBACKS.denoiseMaxChunks,
		denoiseReasoningTokens: value.denoiseReasoningTokens ?? DENOISE_FALLBACKS.denoiseReasoningTokens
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
	const explicitEnabled = isPlainRecord(raw) && typeof raw.enabled === "boolean";
	const explicitMode = isPlainRecord(raw) && (raw.mode === "mechanical" || raw.mode === "llm-first");
	if (!(isPlainRecord(doc.intentSummary) && doc.intentSummary.enabled === true)) return sediment;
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
	if (!isPlainRecord(value)) return void 0;
	const keys = Object.keys(value);
	if (keys.length !== 1 || keys[0] !== "enabled") return void 0;
	const enabled = value.enabled;
	return typeof enabled === "boolean" ? { enabled } : void 0;
}
/** Browser-safe mirror of the runtime monitorPanel section (absent inherits hidden). */
function decodeMonitorPanelSettings(value) {
	if (value === void 0) return { enabled: false };
	if (!isPlainRecord(value)) return void 0;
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
	if (!isPlainRecord(value)) return void 0;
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
function isPlainRecord(value) {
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
	if (!isPlainRecord(value)) return void 0;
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
	if (!isPlainRecord(value)) return false;
	const keys = Object.keys(value);
	return keys.length === expected.length && keys.every((key) => expected.includes(key));
}
//#endregion
export { canonicalizeCustomPolicy as a, decodeMonitorPanelSettings as c, isCustomCompressionPolicy as d, isPlainRecord as f, DEFAULT_PTC_COMPRESSION_POLICY as i, decodePresetOptionsSettings as l, COMPRESSION_PROFILES as n, decodeAutoCompactSettings as o, migrateLegacyIntentSummary as p, DEFAULT_CUSTOM_COMPRESSION_POLICY as r, decodeCodeSkeletonSettings as s, AUTO_COMPACT_THRESHOLD_LIMITS as t, decodeSedimentSettings as u };
