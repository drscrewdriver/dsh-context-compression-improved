import { d as sessionEvents, u as eventBySeq } from "./tool-result.js";
import { D as takeoverConfigFor, Dt as TAKEOVER_DEFAULTS, E as takeDigestForceLive, _ as recordLastCompaction, a as digestConfigFor, ft as leanViewFor, g as recordLastBand, h as profileForSession, i as digestStoreFor, j as projectContentText, k as takeoverRunState, m as noteTakeoverRun, r as estimateTextTokens } from "./types.js";
import { r as BREAKPOINT_STUB_PREFIXES, t as emitCompressionAudit } from "./audit.js";
import { BasicCompactionEngine } from "@deepseek-ai/dsh-compaction-basic";
import { toolPairingBalancedAfter, toolPairingBalancedBefore } from "@deepseek-ai/dsh-compaction";
//#region src/runtime/digest/passthrough.ts
let hostPredicate;
/**
* Resolve the Host's public `isCompactCheckpointSource`; a stripped host (or a
* host whose compaction package is absent) falls back to the marker shape.
*/
async function loadCheckpointPredicate() {
	try {
		const mod = await import("@deepseek-ai/dsh-compaction");
		if (typeof mod.isCompactCheckpointSource === "function") hostPredicate = mod.isCompactCheckpointSource;
	} catch {
		hostPredicate = void 0;
	}
	return hostPredicate;
}
function markerShape(source) {
	return typeof source === "object" && source !== null && source.kind === "compact-checkpoint";
}
/**
* Whether one message is an already-compacted checkpoint.
* @param message - a message from `SummarizationInput.messages`.
* @returns true when the source carries the backend-independent marker.
*/
function isPassThrough(message) {
	const source = message.source;
	if (source === void 0) return false;
	const predicate = hostPredicate;
	if (predicate !== void 0) try {
		if (predicate(source)) return true;
	} catch {}
	return markerShape(source);
}
/**
* Split the input into system / pass-through / compressible segments, preserving
* surface order. The system head is kept out of BOTH coverage sides: it is not
* content being compressed, so counting it would dilute every ratio.
* @param messages - `SummarizationInput.messages`.
* @returns ordered segments covering the input exactly once.
*/
function splitPassThrough(messages) {
	const segments = [];
	const push = (kind, index) => {
		const last = segments[segments.length - 1];
		if (last !== void 0 && last.kind === kind) {
			segments[segments.length - 1] = {
				...last,
				end: index + 1,
				messages: [...last.messages, messages[index]]
			};
			return;
		}
		segments.push({
			kind,
			start: index,
			end: index + 1,
			messages: [messages[index]]
		});
	};
	for (let index = 0; index < messages.length; index += 1) {
		const message = messages[index];
		if (message === void 0) continue;
		if (message.role === "system") push("system", index);
		else if (isPassThrough(message)) push("passthrough", index);
		else push("compressible", index);
	}
	return segments;
}
//#endregion
//#region src/runtime/digest/assemble.ts
/**
* Assembly: turn the pre-computed digests into ONE summary at compaction time.
*
* Three rules make this safe enough to sit inside the durable lock:
*
*  - **pass-through** — a message that is already a compaction checkpoint is
*    copied verbatim (never re-summarised, never re-framed) and is excluded
*    from both sides of the saving ratio (plan §八 P2/P3);
*  - **coverage gate** — below `coverageMin` the caller must fall back to the
*    Host summarizer rather than ship a thin summary;
*  - **shrink guard** — the compressible output must beat the compressible
*    source, tail sections are dropped first, and if that still fails the whole
*    assembly returns `null` (= fall back to `super.summarize`). A bigger
*    summary is never submitted: the Host asserts on it.
*
* @module runtime/digest/assemble
*/
/**
* INVARIANT (plan cci-segment-denoise task_8.3): assembly NEVER re-digests a
* stored digest. Budget pressure may only drop a whole section or truncate one
* by enumeration — a summary-of-summary would make cost quadratic in the
* history length and decay detail every generation. Every path below that
* shortens output therefore works on WHOLE sections; none of them re-enters
* `digestTurn`/`buildChunkPrompt` for an already-digested turn.
*/
/** Fraction of the compressible source the assembly must stay under. */
const ASSEMBLE_TARGET_RATIO = .8;
const ERROR_LINE = /(?:\berror\b|\bstderr\b|\bTraceback\b|\bE[A-Z]{2,}\d+)/u;
function textOf(message) {
	const content = message.content;
	return Array.isArray(content) ? projectContentText(content) : "";
}
function messageIdOf$1(message) {
	return typeof message.id === "string" ? message.id : void 0;
}
/** Mechanical description of an unsummarized run. */
function ruleLine(messages, tokens) {
	const tools = messages.map((message) => {
		const head = textOf(message).split("\n").find((line) => line.trim() !== "") ?? "";
		return `- [${typeof message.role === "string" ? message.role : "message"}] ${head.trim().slice(0, 120)}`;
	}).filter((line) => line !== "- [] ");
	return [`- (未预摘要 ${String(messages.length)} 条消息, 约 ${String(tokens)} tok)`, ...tools.slice(0, 3)].join("\n");
}
function errorLinesOf(messages) {
	const lines = [];
	for (const message of messages) for (const line of textOf(message).split("\n")) {
		const trimmed = line.trim();
		if (trimmed === "" || !ERROR_LINE.test(trimmed)) continue;
		if (lines.includes(trimmed)) continue;
		lines.push(trimmed.length <= 240 ? trimmed : `${trimmed.slice(0, 240)}…`);
		if (lines.length >= 40) return lines;
	}
	return lines;
}
/**
* Assemble the summary body.
* @param input - `SummarizationInput` (only `messages` is read).
* @param deps - store, coverage threshold, optional live top-up.
* @returns the assembly, or `null` when the caller must fall back to the Host summarizer.
*/
function assembleDigests(input, deps) {
	const messages = input.messages;
	const segments = splitPassThrough(messages);
	const store = deps.store;
	const tokensOf = messages.map((message) => textOf(message)).map((text) => estimateTextTokens(text));
	const entries = messages.map(messageIdOf$1).map((id) => id === void 0 ? void 0 : store.entryForMessageId(id));
	let compressibleSourceTokens = 0;
	let coveredTokens = 0;
	let passthroughTokens = 0;
	for (let index = 0; index < messages.length; index += 1) {
		const message = messages[index];
		if (message === void 0 || message.role === "system") continue;
		const tokens = tokensOf[index] ?? 0;
		if (isPassThrough(message)) {
			passthroughTokens += tokens;
			continue;
		}
		compressibleSourceTokens += tokens;
		if (entries[index] !== void 0) coveredTokens += tokens;
	}
	if (compressibleSourceTokens === 0) return null;
	const coverage = coveredTokens / compressibleSourceTokens;
	if (coverage < deps.coverageMin) return null;
	const shadowedEntries = [...new Set(entries.filter((entry) => entry !== void 0))];
	const sections = [];
	const seenEntries = /* @__PURE__ */ new Set();
	let digestRuns = 0;
	let liveRuns = 0;
	let ruleRuns = 0;
	const pushSection = (text, compressible, entry) => {
		if (text.trim() === "") return;
		sections.push({
			text,
			tokens: estimateTextTokens(text),
			compressible,
			...entry === void 0 ? {} : { entry }
		});
	};
	for (const segment of segments) {
		if (segment.kind === "system") continue;
		if (segment.kind === "passthrough") {
			pushSection(segment.messages.map(textOf).join("\n\n"), false);
			continue;
		}
		let index = 0;
		while (index < segment.messages.length) {
			const entry = entries[segment.start + index];
			if (entry !== void 0) {
				const group = [segment.messages[index]];
				let next = index + 1;
				while (next < segment.messages.length) {
					const candidate = entries[segment.start + next];
					if (candidate === void 0 || candidate.key !== entry.key) break;
					group.push(segment.messages[next]);
					next += 1;
				}
				if (!seenEntries.has(entry.key)) {
					seenEntries.add(entry.key);
					pushSection(`## turn ${String(entry.turn)} (seq ${String(entry.startSeq)}-${String(entry.endSeq)})\n${entry.text}`, true, entry);
				}
				digestRuns += 1;
				index = next;
				continue;
			}
			const group = [segment.messages[index]];
			let next = index + 1;
			while (next < segment.messages.length && entries[segment.start + next] === void 0) {
				group.push(segment.messages[next]);
				next += 1;
			}
			const groupTokens = group.reduce((sum, message, offset) => sum + (tokensOf[segment.start + index + offset] ?? 0), 0);
			const topUpBudget = deps.topUpBudgetMs ?? 0;
			let live;
			if (deps.topUp !== void 0 && topUpBudget > 0 && groupTokens > 0) {
				live = ruleLine(group, groupTokens);
				liveRuns += 1;
			} else ruleRuns += 1;
			pushSection(live ?? ruleLine(group, groupTokens), true);
			index = next;
		}
	}
	const errorLines = errorLinesOf(messages.filter((message, index) => message.role !== "system" && !isPassThrough(message) && index >= 0));
	if (errorLines.length > 0) pushSection(`## 逐字错误行(原样保留)\n${errorLines.join("\n")}`, false);
	pushSection(`## 装配统计\n覆盖 ${String(Math.round(coverage * 100))}% (${String(coveredTokens)}/${String(compressibleSourceTokens)} tok)、直通 ${String(shadowedEntries.length > 0 ? 1 : 0)} 段、预摘要 ${String(digestRuns)} 段、现场 ${String(liveRuns)} 段、规则 ${String(ruleRuns)} 段`, false);
	const source = compressibleSourceTokens;
	let kept = [...sections];
	const compressibleOut = (rows) => rows.reduce((sum, row) => sum + (row.compressible ? row.tokens : 0), 0);
	while (compressibleOut(kept) >= source * ASSEMBLE_TARGET_RATIO) {
		let dropIndex = -1;
		for (let index = kept.length - 1; index >= 0; index -= 1) if (kept[index]?.compressible === true) {
			dropIndex = index;
			break;
		}
		if (dropIndex === -1) break;
		kept = [...kept.slice(0, dropIndex), ...kept.slice(dropIndex + 1)];
	}
	const out = compressibleOut(kept);
	if (out === 0 || out >= source * .9) return null;
	const text = kept.map((section) => section.text).join("\n\n");
	const assembledEntries = [...new Set(kept.flatMap((section) => section.entry === void 0 ? [] : [section.entry]))];
	return {
		text,
		coverage,
		compressibleSourceTokens: source,
		compressibleOutTokens: out,
		passthroughTokens,
		digestRuns,
		liveRuns,
		ruleRuns,
		entries: assembledEntries,
		shadowedEntries
	};
}
//#endregion
//#region src/runtime/takeover/boundaries.ts
/**
* Collect the ascending, duplicate-free candidate boundaries for one cut.
*
* Ordering is deterministic (numeric ascending) because `select.ts` binary-searches
* the snapped position inside it; a set is not enough.
*/
function collectCompactBoundaries(input) {
	const seen = /* @__PURE__ */ new Set();
	const push = (seq) => {
		if (!Number.isSafeInteger(seq) || seq < 0) return;
		if (input.from !== void 0 && seq < input.from) return;
		if (input.to !== void 0 && seq > input.to) return;
		seen.add(seq);
	};
	for (const unit of input.units ?? []) push(unit.startSeq);
	for (const seq of input.turnStarts ?? []) push(seq);
	for (const seq of input.landedSeqs ?? []) push(seq);
	return [...seen].sort((left, right) => left - right);
}
/**
* Resolve the band for one session snapshot.
*
* Ordering matters: unknown window first (nothing is knowable), then small
* window (the Host keeps its ratio), then the budget, then the band fit. A band
* that does not fit the budget degrades to `ratio`, never to a guessed number.
*/
function resolveTakeoverBand(input) {
	const reservation = Number.isFinite(input.reservedOutput) && (input.reservedOutput ?? 0) > 0 ? input.reservedOutput : 0;
	const headroom = bounded$1(input.headroom, TAKEOVER_DEFAULTS.compactHeadroomTokens, 0, 2e5);
	const trigger = bounded$1(input.triggerTokens, TAKEOVER_DEFAULTS.compactTriggerTokens, 3e5, 4e5);
	const urgentCeiling = bounded$1(input.urgentTokens, TAKEOVER_DEFAULTS.compactUrgentTokens, 4e5, 5e5);
	const retain = bounded$1(input.retainTokens, TAKEOVER_DEFAULTS.compactRetainTokens, 2e3, 2e5);
	const confirmed = input.upgradeConfirmed === true;
	const window = input.window;
	if (typeof window !== "number" || !Number.isFinite(window) || window <= 0) return {
		mode: "delegate",
		reason: "window-unknown"
	};
	const urgent = urgentCeiling > 4e5 && !confirmed ? Math.min(urgentCeiling, 4e5) : urgentCeiling;
	const pressure = window - reservation - headroom;
	if (window < 4e5) return {
		mode: "ratio",
		reason: "window-below-400k",
		pressure
	};
	if (pressure < trigger + 2e4) return {
		mode: "delegate",
		reason: "pressure-budget-insufficient",
		pressure
	};
	const forced = Math.min(urgent, pressure);
	if (retain + 2e4 > trigger || trigger >= forced) return {
		mode: "ratio",
		reason: "band-does-not-fit",
		pressure
	};
	return {
		mode: "absolute",
		trigger,
		urgent: forced,
		retain,
		reason: "absolute-band",
		pressure
	};
}
/** Clamp one numeric knob into its documented range, defaulting when unusable. */
function bounded$1(value, fallback, min, max) {
	if (value === void 0 || !Number.isSafeInteger(value)) return fallback;
	return value < min ? min : value > max ? max : value;
}
//#endregion
//#region src/runtime/lean/band.ts
/**
* Lean compaction band (plan cci-breakpoint-hot-compression Phase 6, task_55;
* spec §五 F2).
*
* The lean tier uses the lean-v3 shape instead of the takeover's absolute bands:
* a ratio watermark on EVERY window (including small ones), plus a tail that
* gives way when the watermark gets thin.
*
*   W = window            O = reserved output      B = headroom
*   pressure = W − O − B
*   rawTrigger = floor(W × ratio)
*   retain = min(retainTokens, max(rawTrigger − 8192, floor(W × 0.08)))  ≥ 8192
*   trigger  = rawTrigger
*
* Three ways out (never guess): an unknown window, a watermark already at or
* above the pressure budget (`trigger ≥ pressure`, the Host's own overflow
* territory), and a span below the usable slack (`trigger ≤ retain + 8192`,
* where compacting would leave nothing worth compacting). All three delegate to
* the Host rather than inventing a number.
*
* The probe in task_55b decided the composition-time form: the row config writes
* `retainRatio`, never `retainTokens` (`resolveCompactSpec` throws when
* `retainTokens >= thresholdTokens`, `dsh-compaction-basic/lib/index.js:134`).
* This module is the runtime form, where the window IS known.
*
* @module runtime/lean/band
*/
/** Shipped lean ratio (`leanCompactRatio`). */
const LEAN_DEFAULT_RATIO = .25;
/** Shipped retained tail (`compactRetainTokens`). */
const LEAN_DEFAULT_RETAIN = 2e4;
/** Shipped output headroom (`compactHeadroomTokens`). */
const LEAN_DEFAULT_HEADROOM = 2e4;
/** Minimum retained tail: below this the verbatim tail stops being a tail. */
const LEAN_MIN_RETAIN = 8192;
/** Minimum compactable span; also the thinning slack in the retain formula. */
const LEAN_MIN_SPAN = 8192;
/** Fraction of the message budget the tail keeps when the watermark is thin. */
const LEAN_RETAIN_FLOOR_FRACTION = .08;
/**
* Resolve the lean band for one session snapshot.
* @param input - window, reservations and the lean knobs.
* @returns the resolved band, or a delegation with the numbers it computed.
*/
function resolveLeanBand(input) {
	const reservation = positive(input.reservedOutput) ?? 0;
	const headroom = bounded(input.headroom, LEAN_DEFAULT_HEADROOM, 0, 2e5);
	const retainCeiling = bounded(input.retainTokens, LEAN_DEFAULT_RETAIN, 2e3, 2e5);
	const ratio = boundedRatio(input.ratio);
	const window = positive(input.window);
	if (window === void 0) return {
		mode: "delegate",
		reason: "window-unknown"
	};
	const pressure = window - reservation - headroom;
	const trigger = Math.floor(window * ratio);
	const retain = Math.min(retainCeiling, Math.max(trigger - LEAN_MIN_SPAN, Math.floor(window * LEAN_RETAIN_FLOOR_FRACTION), LEAN_MIN_RETAIN));
	if (trigger >= pressure) return {
		mode: "delegate",
		trigger,
		retain,
		pressure,
		reason: "watermark-above-pressure"
	};
	if (trigger <= retain + 8192) return {
		mode: "delegate",
		trigger,
		retain,
		pressure,
		reason: "span-below-slack"
	};
	return {
		mode: "lean",
		trigger,
		retain,
		pressure,
		reason: "lean-band"
	};
}
/** Positive finite integer or `undefined`. */
function positive(value) {
	if (value === void 0 || !Number.isFinite(value) || value <= 0) return void 0;
	return Math.floor(value);
}
/** Clamp one numeric knob into its documented range, defaulting when unusable. */
function bounded(value, fallback, min, max) {
	if (value === void 0 || !Number.isSafeInteger(value)) return fallback;
	return value < min ? min : value > max ? max : value;
}
/** `leanCompactRatio` (0.15..0.40), defaulting when unusable. */
function boundedRatio(value) {
	if (value === void 0 || !Number.isFinite(value)) return LEAN_DEFAULT_RATIO;
	return value < .15 ? .15 : value > .4 ? .4 : value;
}
//#endregion
//#region src/runtime/takeover/coverage.ts
/**
* Flatten `store.entriesFullyCoveredBy(ids)` into the covered id set.
*
* `entriesFullyCoveredBy` is the contract that only counts a turn when EVERY one
* of its message ids lies inside the span; this helper only unifies the returned
* rows so the caller does not loop over them a second time.
* @param entries - rows returned by `entriesFullyCoveredBy`.
* @returns every id those rows cover.
*/
function coveredMessageIds(entries) {
	const ids = /* @__PURE__ */ new Set();
	for (const entry of entries) for (const id of entry.messageIds) ids.add(id);
	return ids;
}
/**
* Weigh one span against the message ids a digest actually covers.
*
* Token weight (not id count) is the ratio's unit: a 12k-token turn counts
* twelve times a 1k one, which is what the cost decision is about.
* @param span - the candidate span's surface nodes, in surface order.
* @param covered - ids whose turns a digest covers entirely.
* @returns the weighted coverage report.
*/
function measureSpanCoverage(span, covered) {
	let coveredTokens = 0;
	let totalTokens = 0;
	const messageIds = [];
	const seen = /* @__PURE__ */ new Set();
	for (const node of span) {
		const tokens = Number.isFinite(node.tokens) && node.tokens > 0 ? node.tokens : 0;
		totalTokens += tokens;
		if (node.messageId === void 0 || node.messageId === "") continue;
		if (!seen.has(node.messageId)) {
			seen.add(node.messageId);
			messageIds.push(node.messageId);
		}
		if (covered.has(node.messageId)) coveredTokens += tokens;
	}
	const ratio = totalTokens > 0 ? Math.min(1, coveredTokens / totalTokens) : 0;
	return {
		coveredTokens,
		totalTokens,
		ratio,
		messageIds,
		hasMessages: messageIds.length > 0
	};
}
/**
* Whether an early (pressure-band) takeover may proceed.
*
* Two gates, both must hold: the span carries messages at all (nothing to weigh
* means the caller must not guess), and weighted coverage reaches `min`.
* @param report - the coverage report.
* @param min - `digestCoverageMin` (0.3..1).
* @returns true when the pressure band may compact this span now.
*/
function coverageSatisfied(report, min) {
	if (!report.hasMessages) return false;
	const floor = Number.isFinite(min) ? Math.min(1, Math.max(0, min)) : 1;
	return report.ratio >= floor;
}
//#endregion
//#region src/runtime/takeover/decide.ts
/**
* Takeover decision for one `compactIfNeeded` call (plan
* cci-breakpoint-hot-compression Phase 5, task_41; spec §四 E3).
*
* Pure: the session, the meter and the clock enter as values, so every branch is
* unit-testable without a Host. The three answers are deliberately distinct:
*
*   - `delegate` — call the Host implementation verbatim (overflow, takeover off,
*     unknown window, ratio mode). Nothing here should change what it does.
*   - `idle`     — return `null` and do NOT call the Host: below the pressure
*     band, waiting for digest coverage, throttled, or out of per-turn budget.
*     Calling the Host here would let it compact again at its own 0.8×W line —
*     exactly the double compaction the takeover exists to prevent.
*   - `compact`  — the plugin owns the cut: early (pressure band, coverage gate
*     satisfied) or urgent (forced, coverage ignored, throttle + cap applied).
*
* @module runtime/takeover/decide
*/
/**
* Resolve what this call must do.
*
* Order matters: every delegation check runs before any watermark comparison so
* a small or unmeasurable window can never be mistaken for "below the band".
* @param input - trigger, policy, window facts and the clock.
* @returns the decision the engine acts on.
*/
function decideTakeover(input) {
	const config = input.config;
	const band = resolveTakeoverBand({
		...input.window === void 0 ? {} : { window: input.window },
		...input.reservedOutput === void 0 ? {} : { reservedOutput: input.reservedOutput },
		headroom: config.headroomTokens,
		triggerTokens: config.triggerTokens,
		urgentTokens: config.urgentTokens,
		retainTokens: config.retainTokens,
		upgradeConfirmed: config.upgradeConfirmed
	});
	if (input.trigger === "context-overflow") return {
		kind: "delegate",
		reason: "context-overflow",
		band
	};
	if (!config.enabled) return {
		kind: "delegate",
		reason: "takeover-off",
		band
	};
	if (band.mode !== "absolute") return {
		kind: "delegate",
		reason: band.reason,
		band
	};
	const trigger = band.trigger;
	const urgent = band.urgent;
	if (input.measuredTokens < trigger) return {
		kind: "idle",
		reason: "below-trigger",
		band
	};
	const throttled = input.lastAt !== void 0 && input.now - input.lastAt < config.throttleMs;
	const outOfBudget = input.runsThisTurn >= config.maxPerTurn;
	if (input.measuredTokens >= urgent) {
		if (throttled) return {
			kind: "idle",
			reason: "throttled",
			band
		};
		if (outOfBudget) return {
			kind: "idle",
			reason: "turn-cap",
			band
		};
		return {
			kind: "compact",
			route: "urgent",
			band
		};
	}
	if (config.earlyRequiresCoverage) {
		const report = input.coverage?.();
		if (report === void 0 || !coverageSatisfied(report, input.coverageMin ?? .6)) return {
			kind: "idle",
			reason: "coverage-pending",
			band
		};
	}
	return {
		kind: "compact",
		route: "early",
		band
	};
}
/** One-line reason for the audit row and `/ctx-compact status`. */
function takeoverReasonOf(decision) {
	return decision.kind === "compact" ? `takeover-${decision.route}` : decision.reason;
}
/** Map a decision onto the compaction route recorded by `/ctx-compact status`. */
function takeoverRouteOf(decision) {
	if (decision.kind === "compact") return decision.route === "urgent" ? "takeover-urgent" : "takeover-early";
	return "takeover-deferred";
}
/**
* Resolve the lean ratio band into the same decision shape the takeover uses.
*
* The lean tier is the OTHER trigger policy (spec F2): a plain `ratio × W`
* watermark on every window, with no pressure band and no urgent band. It is
* never mixed with the absolute bands — when it is active it replaces them.
*
* @param input - window, ratio knobs, measurement and the clock.
* @returns the decision the engine acts on; `band` is always computed.
*/
function decideLeanTakeover(input) {
	const lean = resolveLeanBand({
		...input.window === void 0 ? {} : { window: input.window },
		...input.reservedOutput === void 0 ? {} : { reservedOutput: input.reservedOutput },
		...input.ratio === void 0 ? {} : { ratio: input.ratio },
		...input.headroom === void 0 ? {} : { headroom: input.headroom },
		...input.retainTokens === void 0 ? {} : { retainTokens: input.retainTokens }
	});
	const band = {
		mode: lean.mode === "lean" ? "absolute" : "delegate",
		...lean.trigger === void 0 ? {} : {
			trigger: lean.trigger,
			urgent: lean.trigger
		},
		...lean.retain === void 0 ? {} : { retain: lean.retain },
		...lean.pressure === void 0 ? {} : { pressure: lean.pressure },
		reason: `lean-${lean.reason}`
	};
	if (input.trigger === "context-overflow") return {
		kind: "delegate",
		reason: "context-overflow",
		band
	};
	if (!input.enabled) return {
		kind: "delegate",
		reason: "lean-off",
		band
	};
	if (lean.mode !== "lean" || lean.trigger === void 0) return {
		kind: "delegate",
		reason: lean.reason,
		band
	};
	if (input.measuredTokens < lean.trigger) return {
		kind: "idle",
		reason: "below-trigger",
		band
	};
	if (input.lastAt !== void 0 && input.now - input.lastAt < input.throttleMs) return {
		kind: "idle",
		reason: "throttled",
		band
	};
	if (input.runsThisTurn >= input.maxPerTurn) return {
		kind: "idle",
		reason: "turn-cap",
		band
	};
	return {
		kind: "compact",
		route: "early",
		band
	};
}
//#endregion
//#region src/runtime/takeover/plan.ts
/**
* Session adapter for the takeover engine (plan cci-breakpoint-hot-compression
* Phase 5, tasks_41/42).
*
* Everything that needs a live `Session` lives here so `decide.ts` and
* `select.ts` stay pure: priced nodes from the conversation meter, the surface
* head test, the natural-boundary candidates, and the digest coverage of the
* compactable prefix.
*
* No mutation: this module reads. `pruneSession` and `compactRegion` are called
* by the engine, never from here.
*
* @module runtime/takeover/plan
*/
function dataOf(event) {
	const data = event?.data;
	return typeof data === "object" && data !== null ? data : void 0;
}
/** Skyward-compatible seq read: number, bigint or numeric wrapper. */
function seqNumber(value) {
	if (typeof value === "number") return Number.isFinite(value) ? value : void 0;
	if (typeof value === "bigint") return Number(value);
	if (typeof value === "object" && value !== null && typeof value.valueOf === "function") {
		const numeric = Number(value.valueOf());
		return Number.isFinite(numeric) ? numeric : void 0;
	}
}
/** Project the meter's priced nodes onto the select module's shape. */
function pricedNodes(measured) {
	const out = [];
	for (const node of measured ?? []) {
		const seq = seqNumber(node.seq);
		const tokens = typeof node.tokens === "number" && Number.isFinite(node.tokens) && node.tokens > 0 ? node.tokens : 0;
		if (seq === void 0) continue;
		out.push({
			seq,
			tokens
		});
	}
	return out;
}
/** Whether the first surface event is the `system/message` head (never compacted). */
function hasSystemHead(events, nodes) {
	const head = nodes[0];
	if (head === void 0) return false;
	return eventBySeq(events, head.seq)?.type === "system/message";
}
/** Plain text of one message-bearing event, '' for every other shape. */
function eventText(event) {
	const data = dataOf(event);
	if (data === void 0) return "";
	const raw = event.type === "assistant/message" || event.type === "tool/result" || event.type === "system/message" ? data.message : data;
	if (typeof raw !== "object" || raw === null) return "";
	const content = raw.content;
	if (!Array.isArray(content)) return "";
	const parts = [];
	for (const block of content) {
		if (typeof block !== "object" || block === null) continue;
		const record = block;
		if (record.type === "text" && typeof record.text === "string") parts.push(record.text);
	}
	return parts.join("\n");
}
/**
* Candidate cut boundaries from the live log.
*
* Three sources, exactly as spec E4: cards/stubs this plugin already landed (a
* landed card is by construction a resume point), and the first surface node
* after a completed turn. Breakpoint unit starts are added by the caller when it
* already has a plan; this function never replans them.
* @param events - the session's event snapshot.
* @param nodes - the priced surface nodes (ascending).
* @returns ascending, duplicate-free candidate seqs.
*/
function surfaceBoundaries(events, nodes) {
	const surface = new Set(nodes.map((node) => node.seq));
	const out = /* @__PURE__ */ new Set();
	let turnClosed = false;
	for (const event of events) {
		const seq = seqNumber(event.seq);
		if (seq === void 0) continue;
		if (event.type === "turn/end") {
			turnClosed = true;
			continue;
		}
		if (!surface.has(seq)) continue;
		if (turnClosed) {
			out.add(seq);
			turnClosed = false;
		}
		if (event.type !== "user/message") continue;
		const head = eventText(event).trimStart();
		if (BREAKPOINT_STUB_PREFIXES.some((prefix) => head.startsWith(prefix))) out.add(seq);
	}
	return [...out].sort((left, right) => left - right);
}
/**
* Weighted digest coverage of the compactable prefix.
*
* The prefix ends where the retained tail begins (same tail accumulation the
* selection uses), because only nodes that would actually be shadowed count.
* @param sessionId - owning session (digest store key space).
* @param nodes - priced surface nodes (ascending).
* @param events - the session's event snapshot.
* @param retainTokens - retained tail budget (the prefix stops there).
* @returns the coverage report (`0` when the store cannot be read).
*/
function prefixCoverage(sessionId, nodes, events, retainTokens) {
	const empty = {
		coveredTokens: 0,
		totalTokens: 0,
		ratio: 0,
		messageIds: [],
		hasMessages: false
	};
	if (sessionId === void 0 || nodes.length === 0) return empty;
	const keep = Math.max(0, Number.isSafeInteger(retainTokens) ? retainTokens : 0);
	let accumulated = 0;
	let cut = nodes.length;
	for (let index = nodes.length - 1; index >= 0; index -= 1) {
		accumulated += nodes[index]?.tokens ?? 0;
		cut = index;
		if (accumulated >= keep) break;
	}
	const span = [];
	const ids = /* @__PURE__ */ new Set();
	for (let index = 0; index < cut; index += 1) {
		const node = nodes[index];
		if (node === void 0) continue;
		const messageId = messageIdOf(eventBySeq(events, node.seq));
		span.push(messageId === void 0 ? {
			seq: node.seq,
			tokens: node.tokens
		} : {
			seq: node.seq,
			messageId,
			tokens: node.tokens
		});
		if (messageId !== void 0) ids.add(messageId);
	}
	if (ids.size === 0) return measureSpanCoverage(span, /* @__PURE__ */ new Set());
	try {
		return measureSpanCoverage(span, coveredMessageIds(digestStoreFor(sessionId).entriesFullyCoveredBy(ids)));
	} catch {
		return measureSpanCoverage(span, /* @__PURE__ */ new Set());
	}
}
/** `Message.id` carried by one event (`data.message.id` or `data.id`). */
function messageIdOf(event) {
	if (event === void 0) return void 0;
	const data = dataOf(event);
	if (data === void 0) return void 0;
	const message = data.message;
	if (typeof message === "object" && message !== null) {
		const id = message.id;
		if (typeof id === "string" && id !== "") return id;
	}
	const direct = data.id;
	return typeof direct === "string" && direct !== "" ? direct : void 0;
}
/** The session's event snapshot as this module's loose shape. */
function planEvents(session) {
	return sessionEvents(session);
}
//#endregion
//#region src/runtime/takeover/select.ts
/** Default retained tail (`compactRetainTokens`). */
const SELECT_DEFAULT_RETAIN = 2e4;
/** Default snap half-width (spec E4: `±25%` of the retained tail). */
const SELECT_SNAP_BAND = .25;
/**
* Select the inclusive range to compact, or `null` when nothing may compact.
*
* `null` is a first-class answer: an empty surface, a span that would leave no
* compactable prefix, or an unbalanced cut all mean "delegate to the Host's own
* decision" rather than inventing a range.
* @param input - surface pricing, pairing predicates and snap knobs.
* @returns the selected range, or `null`.
*/
function selectCompactRange(input) {
	const nodes = input.nodes;
	if (nodes.length === 0) return null;
	const retain = Number.isSafeInteger(input.retainTokens) && (input.retainTokens ?? 0) > 0 ? input.retainTokens : SELECT_DEFAULT_RETAIN;
	const firstIdx = input.systemHead ? 1 : 0;
	if (firstIdx >= nodes.length) return null;
	let accumulated = 0;
	let keepFromIdx = nodes.length;
	for (let index = nodes.length - 1; index >= 0; index -= 1) {
		accumulated += priced(nodes[index]);
		keepFromIdx = index;
		if (accumulated >= retain) break;
	}
	if (keepFromIdx <= firstIdx) return null;
	while (keepFromIdx > firstIdx) {
		if (input.balancedBefore(seqAt(nodes, keepFromIdx))) break;
		keepFromIdx -= 1;
	}
	if (keepFromIdx <= firstIdx) return null;
	const baseIdx = keepFromIdx;
	const chosen = (input.snap ?? "natural") === "natural" ? snapNatural(nodes, baseIdx, firstIdx, retain, input) : void 0;
	const cutIdx = chosen?.index ?? baseIdx;
	const retained = chosen?.retained ?? tailTokens(nodes, baseIdx);
	const start = seqAt(nodes, firstIdx);
	const end = seqAt(nodes, cutIdx - 1);
	if (!input.balancedBefore(start) || !input.balancedAfter(end)) return null;
	return {
		start,
		end,
		retainTokens: retained,
		snapped: chosen?.snapped ?? "none",
		reason: chosen === void 0 ? "host-balanced" : `snap-${chosen.snapped}`
	};
}
/** Suffix token sum from index `from` to the end. */
function tailTokens(nodes, from) {
	let total = 0;
	for (let index = from; index < nodes.length; index += 1) total += priced(nodes[index]);
	return total;
}
/** Safe seq read (the caller's list is trusted, but a hole must not crash a cut). */
function seqAt(nodes, index) {
	return nodes[index]?.seq ?? NaN;
}
/** Non-negative finite pricing. */
function priced(node) {
	const tokens = node?.tokens;
	return typeof tokens === "number" && Number.isFinite(tokens) && tokens > 0 ? tokens : 0;
}
/**
* Snap the balanced cut to the nearest candidate inside the retained-tail band.
*
* Order, per spec E4: first try keeping MORE (tail in `[retain, retain×1.25]`),
* then keeping LESS (`[retain×0.75, retain)`). Each side picks the candidate
* closest to the Host's position; ties go to the later cut (less retained), the
* safer side of "do not over-retain".
*/
function snapNatural(nodes, baseIdx, firstIdx, retain, input) {
	const candidates = input.candidates ?? [];
	if (candidates.length === 0) return void 0;
	const ratio = Number.isFinite(input.snapBandRatio) && (input.snapBandRatio ?? 0) > 0 ? Math.min(1, input.snapBandRatio) : SELECT_SNAP_BAND;
	const indexBySeq = /* @__PURE__ */ new Map();
	for (let index = firstIdx + 1; index < nodes.length; index += 1) indexBySeq.set(seqAt(nodes, index), index);
	const high = retain * (1 + ratio);
	const low = retain * (1 - ratio);
	const usable = (index) => index > firstIdx && index < nodes.length && input.balancedBefore(seqAt(nodes, index)) && input.balancedAfter(seqAt(nodes, index - 1));
	let moreBest;
	let lessBest;
	for (const seq of candidates) {
		const index = indexBySeq.get(seq);
		if (index === void 0 || !usable(index)) continue;
		const retained = tailTokens(nodes, index);
		if (retained >= retain && retained <= high) {
			if (closer(index, moreBest, baseIdx)) moreBest = {
				index,
				retained,
				snapped: "more"
			};
			continue;
		}
		if (retained >= low && retained < retain) {
			if (closer(index, lessBest, baseIdx)) lessBest = {
				index,
				retained,
				snapped: "less"
			};
		}
	}
	return moreBest ?? lessBest;
}
/** Whether `index` beats the current best: nearest to `baseIdx`, ties to the later cut. */
function closer(index, best, baseIdx) {
	if (best === void 0) return true;
	const distance = Math.abs(index - baseIdx);
	const bestDistance = Math.abs(best.index - baseIdx);
	return distance < bestDistance || distance === bestDistance && index > best.index;
}
//#endregion
//#region src/compaction.ts
loadCheckpointPredicate();
function sessionIdOf(agent) {
	const id = (agent?.session)?.id;
	if (id === void 0 || id === null) return void 0;
	const text = String(id);
	return text === "" ? void 0 : text;
}
/** The agent's session, when it has one. */
function sessionOf(agent) {
	const session = agent?.session;
	return typeof session === "object" && session !== null ? session : void 0;
}
/** `measure()`'s total, 0 when the meter could not price the surface. */
function measureTotal(measurement) {
	const total = measurement?.totalTokens;
	return typeof total === "number" && Number.isFinite(total) ? total : 0;
}
/**
* The turn the open compaction belongs to: the latest `turn/start` without a
* matching `turn/end`, falling back to the last closed turn.
*/
function openTurnOf(events) {
	let open;
	let closed;
	for (const event of events) {
		const data = event.data;
		const turn = typeof data === "object" && data !== null ? data.turn : void 0;
		if (typeof turn !== "number") continue;
		if (event.type === "turn/start") open = turn;
		else if (event.type === "turn/end") {
			closed = turn;
			open = void 0;
		}
	}
	return open ?? closed;
}
/** Pairing predicates throw on an unknown seq; an unbalanced answer is falsy. */
function safeBalance(check) {
	try {
		return check();
	} catch {
		return false;
	}
}
/** One-line error text for a warn/debug row. */
function errorMessage(error) {
	return error instanceof Error ? error.message : String(error);
}
/**
* Assemble one compaction summary from the digests prepared for this session.
* @param input - the replayed region the Host wants condensed.
* @param sessionId - owning session (the digest cache key space).
* @param options - cache bypass and config override.
* @returns the unmarked summary, or `null` when the caller must fall back to the Host summarizer.
*/
async function assembleCompactionSummary(input, sessionId, options = {}) {
	const config = options.config ?? digestConfigFor(sessionId);
	if (!config.enabled || sessionId === void 0) {
		recordLastCompaction(sessionId, {
			at: Date.now(),
			route: "digest-disabled"
		});
		return null;
	}
	if (options.forceLive === true) {
		recordLastCompaction(sessionId, {
			at: Date.now(),
			route: "host-fallback",
			reason: "force-live"
		});
		return null;
	}
	const store = digestStoreFor(sessionId);
	const outcome = assembleDigests(input, {
		store,
		coverageMin: config.coverageMin
	});
	if (outcome === null) {
		recordLastCompaction(sessionId, {
			at: Date.now(),
			route: "host-fallback",
			reason: "coverage-or-shrink"
		});
		return null;
	}
	const ids = /* @__PURE__ */ new Set();
	for (const message of input.messages) {
		const id = message.id;
		if (typeof id === "string") ids.add(id);
	}
	for (const entry of store.entriesFullyCoveredBy(ids)) store.markConsumed(entry.messageIds);
	recordLastCompaction(sessionId, {
		at: Date.now(),
		route: "assembled",
		coverage: outcome.coverage,
		compressibleSourceTokens: outcome.compressibleSourceTokens,
		compressibleOutTokens: outcome.compressibleOutTokens,
		passthroughTokens: outcome.passthroughTokens,
		digestRuns: outcome.digestRuns,
		liveRuns: outcome.liveRuns,
		ruleRuns: outcome.ruleRuns
	});
	return {
		summary: [{
			type: "text",
			text: outcome.text
		}],
		provider: "dsh-context-compression-improved",
		model: "digest-assembled",
		maxTokens: 0
	};
}
/**
* Compaction backend that assembles pre-computed turn digests when enabled and
* defers to the Host summarizer on every other path.
*/
var ImprovedCompactionEngine = class extends BasicCompactionEngine {
	/**
	* Take over the global compaction trigger (plan cci-breakpoint-hot-compression
	* Phase 5, tasks_41/42; spec §四 E3).
	*
	* The Host dispatches this member dynamically from its automatic path, so an
	* override is the supported seam. Three answers:
	*
	*   - `delegate` — run the Host implementation verbatim (overflow, takeover
	*     off, unknown window, ratio mode). Byte-identical to today.
	*   - `idle` — return `null` WITHOUT calling the Host: below the band, waiting
	*     for coverage, throttled, or out of per-turn budget.
	*   - `compact` — prune, re-measure, self-select the range and land it through
	*     `compactRegion`, so the durable marker/lock/pricing path stays the Host's.
	*
	* Every branch is fail-open: a takeover failure never costs the turn.
	* @param agent - agent whose latest routed request is measured.
	* @param trigger - pressure or provider-confirmed context overflow.
	* @param signal - cancellation forwarded to summarization.
	* @returns the compaction result, or `null` when nothing compacted.
	*/
	async compactIfNeeded(agent, trigger, signal) {
		try {
			const outcome = await this.resolveTakeover(agent, trigger, signal);
			if (outcome.kind === "delegate") {
				this.emitTakeoverAudit(agent, outcome, trigger);
				return await this.delegateToHost(agent, trigger, signal);
			}
			if (outcome.kind === "idle") {
				this.emitTakeoverAudit(agent, outcome, trigger);
				this.recordIdleTakeover(agent, outcome);
				return null;
			}
			const leanBand = outcome.band.reason.startsWith("lean-");
			return await this.runTakeover(agent, outcome, trigger, signal, leanBand ? {
				...outcome.band.retain === void 0 ? {} : { retainTokens: outcome.band.retain },
				snap: "natural"
			} : void 0);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			this.ctx.logger.warn(`compaction takeover failed: ${message}; delegating to the Host engine`);
			return await this.delegateToHost(agent, trigger, signal);
		}
	}
	/**
	* The Host implementation, reached through one seam.
	*
	* Zero drift (task_43) means "takeover off" must produce the identical call —
	* arguments unchanged, exactly once, nothing else touched. Routing the call
	* through this member lets a test spy on that without a Host session.
	* @param agent - agent passed through untouched.
	* @param trigger - trigger passed through untouched.
	* @param signal - cancellation passed through untouched.
	* @returns the Host's own compaction result.
	*/
	delegateToHost(agent, trigger, signal) {
		return super.compactIfNeeded(agent, trigger, signal);
	}
	/**
	* Resolve the takeover decision for this call.
	* @param agent - agent whose session supplies the surface and the header.
	* @param trigger - pressure or context overflow.
	* @param signal - cancellation for the model-info lookup.
	* @returns the decision; never throws for a missing window (that delegates).
	*/
	async resolveTakeover(agent, trigger, signal) {
		const sessionId = sessionIdOf(agent);
		const config = takeoverConfigFor(sessionId);
		const session = sessionOf(agent);
		const triggerName = trigger === "context-overflow" ? "context-overflow" : "pressure";
		if (triggerName === "context-overflow" || !config.enabled || session === void 0) return decideTakeover({
			trigger: triggerName,
			config,
			measuredTokens: 0,
			now: Date.now(),
			runsThisTurn: 0
		});
		const window = await this.takeoverWindow(session, signal);
		const measurement = this.ctx.tokenMeter.measure(session);
		const nodes = pricedNodes(measurement.nodes);
		const events = planEvents(session);
		const turn = openTurnOf(events);
		const runs = takeoverRunState(sessionId, turn);
		const measuredTokens = measureTotal(measurement);
		const lean = leanViewFor(sessionId);
		if (lean.active && lean.compactImmediate) {
			const leanDecision = decideLeanTakeover({
				trigger: triggerName,
				enabled: true,
				...window.window === void 0 ? {} : { window: window.window },
				...window.reservedOutput === void 0 ? {} : { reservedOutput: window.reservedOutput },
				ratio: lean.ratio,
				headroom: config.headroomTokens,
				retainTokens: config.retainTokens,
				measuredTokens,
				now: Date.now(),
				...runs === void 0 ? {} : { lastAt: runs.lastAt },
				runsThisTurn: runs?.runs ?? 0,
				throttleMs: config.throttleMs,
				maxPerTurn: config.maxPerTurn
			});
			recordLastBand(sessionId, {
				mode: leanDecision.band.mode,
				reason: leanDecision.band.reason,
				...leanDecision.band.trigger === void 0 ? {} : { trigger: leanDecision.band.trigger },
				...leanDecision.band.urgent === void 0 ? {} : { urgent: leanDecision.band.urgent },
				...leanDecision.band.retain === void 0 ? {} : { retain: leanDecision.band.retain },
				...leanDecision.band.pressure === void 0 ? {} : { pressure: leanDecision.band.pressure },
				...window.window === void 0 ? {} : { windowTokens: window.window },
				...window.reservedOutput === void 0 ? {} : { reservedOutputTokens: window.reservedOutput }
			});
			return leanDecision;
		}
		const decision = decideTakeover({
			trigger: triggerName,
			config,
			...window.window === void 0 ? {} : { window: window.window },
			...window.reservedOutput === void 0 ? {} : { reservedOutput: window.reservedOutput },
			measuredTokens: measureTotal(measurement),
			coverageMin: digestConfigFor(sessionId).coverageMin,
			coverage: () => prefixCoverage(sessionId, nodes, events, config.retainTokens),
			now: Date.now(),
			runsThisTurn: runs?.runs ?? 0,
			...runs === void 0 ? {} : { lastAt: runs.lastAt }
		});
		recordLastBand(sessionId, {
			mode: decision.band.mode,
			reason: decision.band.reason,
			...decision.band.trigger === void 0 ? {} : { trigger: decision.band.trigger },
			...decision.band.urgent === void 0 ? {} : { urgent: decision.band.urgent },
			...decision.band.retain === void 0 ? {} : { retain: decision.band.retain },
			...decision.band.pressure === void 0 ? {} : { pressure: decision.band.pressure },
			...window.window === void 0 ? {} : { windowTokens: window.window },
			...window.reservedOutput === void 0 ? {} : { reservedOutputTokens: window.reservedOutput }
		});
		return decision;
	}
	/**
	* Land one takeover compaction (task_42 wiring).
	*
	* Prune first (it shrinks the surface without a model call), re-measure, then
	* self-select the range so the cut lands on a natural boundary inside the
	* retained-tail band.
	* @param agent - owning agent.
	* @param decision - the `compact` decision.
	* @param trigger - pressure or context overflow.
	* @param signal - cancellation.
	* @returns the Host's compaction result, or `null` when no safe range exists.
	*/
	async runTakeover(agent, decision, trigger, signal, overrides) {
		const sessionId = sessionIdOf(agent);
		const session = sessionOf(agent);
		if (session === void 0 || decision.kind !== "compact") return null;
		const config = takeoverConfigFor(sessionId);
		const prune = this.prunerService();
		if (prune?.pruneSession !== void 0) try {
			prune.pruneSession(session);
		} catch (error) {
			this.ctx.logger.debug?.(`takeover prune skipped: ${errorMessage(error)}`);
		}
		const measurement = this.ctx.tokenMeter.measure(session);
		const nodes = pricedNodes(measurement.nodes);
		const events = planEvents(session);
		const balancedBefore = (seq) => this.pairingBalancedBefore(session, seq);
		const balancedAfter = (seq) => this.pairingBalancedAfter(session, seq);
		const candidates = collectCompactBoundaries({ turnStarts: surfaceBoundaries(events, nodes) });
		const range = selectCompactRange({
			nodes,
			systemHead: hasSystemHead(events, nodes),
			retainTokens: overrides?.retainTokens ?? config.retainTokens,
			balancedBefore,
			balancedAfter,
			snap: overrides?.snap ?? config.boundarySnap,
			candidates
		});
		const sessionKey = sessionId;
		const turn = openTurnOf(events);
		if (range === null) {
			recordLastCompaction(sessionKey, {
				at: Date.now(),
				route: "takeover-deferred",
				reason: "no-safe-range",
				...decision.band.trigger === void 0 ? {} : { triggerTokens: decision.band.trigger },
				...decision.band.urgent === void 0 ? {} : { urgentTokens: decision.band.urgent },
				...decision.band.retain === void 0 ? {} : { retainTokens: decision.band.retain }
			});
			this.emitTakeoverAudit(agent, {
				...decision,
				kind: "idle",
				reason: "no-safe-range"
			}, trigger);
			return null;
		}
		const result = await this.compactRegion(range.start, range.end, agent, signal);
		const route = takeoverRouteOf(decision);
		noteTakeoverRun(sessionKey, turn, Date.now());
		recordLastCompaction(sessionKey, {
			at: Date.now(),
			route,
			...decision.band.trigger === void 0 ? {} : { triggerTokens: decision.band.trigger },
			...decision.band.urgent === void 0 ? {} : { urgentTokens: decision.band.urgent },
			retainTokens: range.retainTokens
		});
		this.emitTakeoverAudit(agent, decision, trigger, {
			currentTokens: measureTotal(measurement),
			startSeq: range.start,
			endSeq: range.end,
			retainTokens: range.retainTokens
		});
		return result;
	}
	/** Record one declined takeover so `/ctx-compact status` can say why. */
	recordIdleTakeover(agent, decision) {
		const sessionId = sessionIdOf(agent);
		if (sessionId === void 0) return;
		recordLastCompaction(sessionId, {
			at: Date.now(),
			route: takeoverRouteOf(decision),
			reason: takeoverReasonOf(decision),
			...decision.band.trigger === void 0 ? {} : { triggerTokens: decision.band.trigger },
			...decision.band.urgent === void 0 ? {} : { urgentTokens: decision.band.urgent },
			...decision.band.retain === void 0 ? {} : { retainTokens: decision.band.retain }
		});
	}
	/** Emit one content-free takeover audit row (task_41). */
	emitTakeoverAudit(agent, decision, trigger, detail = {}) {
		const sessionId = sessionIdOf(agent);
		if (sessionId === void 0) return;
		emitCompressionAudit(this.ctx.logger, {
			schemaVersion: 1,
			kind: "takeover",
			sessionId,
			profile: profileForSession(sessionId),
			stage: "pressure",
			trigger: trigger === "context-overflow" ? "context-overflow" : "pressure",
			mode: decision.band.mode,
			decision: decision.kind,
			reason: takeoverReasonOf(decision),
			...decision.kind === "compact" ? { route: decision.route } : {},
			...detail.currentTokens === void 0 ? {} : { currentTokens: detail.currentTokens },
			...decision.band.trigger === void 0 ? {} : { triggerTokens: decision.band.trigger },
			...decision.band.urgent === void 0 ? {} : { urgentTokens: decision.band.urgent },
			...detail.retainTokens === void 0 && decision.band.retain === void 0 ? {} : { retainTokens: detail.retainTokens ?? decision.band.retain },
			...detail.startSeq === void 0 ? {} : { startSeq: detail.startSeq },
			...detail.endSeq === void 0 ? {} : { endSeq: detail.endSeq }
		});
	}
	/**
	* Pairing predicate before `seq`, reached through a seam so a test can supply
	* an already-valid surface (the real one needs a full Host session).
	* @param session - session whose surface is checked.
	* @param seq - cut position.
	* @returns whether the cut splits no tool-call/result pair.
	*/
	pairingBalancedBefore(session, seq) {
		return safeBalance(() => toolPairingBalancedBefore(session, seq));
	}
	/**
	* Pairing predicate after `seq` (see `pairingBalancedBefore`).
	* @param session - session whose surface is checked.
	* @param seq - cut position.
	* @returns whether the trailing cut splits no pair.
	*/
	pairingBalancedAfter(session, seq) {
		return safeBalance(() => toolPairingBalancedAfter(session, seq));
	}
	/** Resolve the window facts the band needs, or nothing when unknown. */
	async takeoverWindow(session, signal) {
		const header = session.requestHeader;
		if (typeof header !== "function") return {};
		const config = header.call(session)?.config;
		const reserved = typeof config?.maxTokens === "number" && Number.isFinite(config.maxTokens) ? config.maxTokens : 0;
		const provider = config?.provider;
		const model = config?.model;
		const llm = this.ctx.llm;
		if (typeof provider !== "string" || typeof model !== "string" || provider === "" || model === "" || llm?.resolveModelInfo === void 0) return { reservedOutput: reserved };
		const context = (await llm.resolveModelInfo(provider, model, signal))?.context;
		const window = typeof context?.contextWindow === "number" && Number.isFinite(context.contextWindow) ? context.contextWindow : void 0;
		return window === void 0 ? { reservedOutput: reserved } : {
			window,
			reservedOutput: reserved
		};
	}
	/** The Host tool-result pruner, when this composition mounted one. */
	prunerService() {
		try {
			return this.ctx.get("toolResultPruner");
		} catch {
			return;
		}
	}
	/**
	* `/ctx-compact now`: ignore the digest cache but STILL honour pass-through.
	*
	* The pre-compressed checkpoints are copied verbatim and the remaining
	* compressible messages go through one live Host summarization call. Both
	* halves are therefore never re-summarized, and the merged result is
	* unmarked (it is no longer a single identifiable Host call).
	* @param input - the replayed region.
	* @param agent - owning agent (forwarded to the Host summarizer).
	* @param signal - optional cancellation.
	* @returns the merged summary, or `null` when the region has nothing
	* compressible (the caller then falls back to the Host summarizer).
	*/
	async summarizeForceLive(input, agent, signal) {
		const passthroughText = splitPassThrough(input.messages).filter((segment) => segment.kind === "passthrough").map((segment) => segment.messages.map((message) => projectContentText(message.content ?? [])).join("\n\n")).filter((text) => text.trim() !== "").join("\n\n");
		const compressible = input.messages.filter((message) => message.role !== "system" && !isPassThrough(message));
		if (compressible.length === 0) return null;
		const live = await super.summarize({
			...input,
			messages: compressible
		}, agent, signal);
		const liveText = live.summary.map((block) => block.type === "text" && typeof block.text === "string" ? block.text : "").filter((text) => text !== "").join("\n");
		if (liveText === "" && passthroughText === "") return null;
		return {
			summary: [{
				type: "text",
				text: [passthroughText, liveText].filter((text) => text !== "").join("\n\n")
			}],
			provider: live.provider,
			model: live.model,
			maxTokens: 0
		};
	}
	/**
	* Assemble when this session's digests cover the region; otherwise run the
	* Host's own one-shot summarization call.
	* @param input - replayed conversation prefix to condense.
	* @param agent - owner of the target session.
	* @param signal - optional cancellation.
	* @returns the summary result recorded with the checkpoint.
	*/
	async summarize(input, agent, signal) {
		const sessionId = sessionIdOf(agent);
		if ((sessionId === void 0 ? false : takeDigestForceLive(sessionId)) && sessionId !== void 0 && digestConfigFor(sessionId).enabled) {
			const merged = await this.summarizeForceLive(input, agent, signal);
			recordLastCompaction(sessionId, {
				at: Date.now(),
				route: merged === null ? "host-fallback" : "assembled",
				...merged === null ? { reason: "force-live-empty" } : {}
			});
			if (merged !== null) return merged;
			return await super.summarize(input, agent, signal);
		}
		const assembled = await assembleCompactionSummary(input, sessionId, { forceLive: false });
		if (assembled !== null) return assembled;
		return await super.summarize(input, agent, signal);
	}
};
//#endregion
export { assembleCompactionSummary, ImprovedCompactionEngine as default };
