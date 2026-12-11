import { _ as projectContentText, h as takeDigestForceLive, l as recordLastCompaction, n as digestConfigFor, q as estimateTextTokens, t as digestStoreFor } from "./store.js";
import { n as PROTECTED_USER_HEADING, o as protectedUserSection, r as PROTECTED_USER_MAX_CHARS, t as isHumanUserSource } from "./human-source.js";
import { BasicCompactionEngine } from "@deepseek-ai/dsh-compaction-basic";
//#region src/runtime/digest/protected-user.ts
/**
* Verbatim human text inside the COMPACTION summary.
*
* The turn-tail card (R2) protects user speech per turn, but a full compaction
* rewrites the WHOLE region: without this section a user's instruction decays
* into one digest line, which is exactly the failure the card fixed — one
* level lower. Two entry points land here and share one renderer:
*
*  - `assembleDigests` — the `sediment.digestEnabled` switch that replaces the
*    Host's `compaction-basic` summarizer with digest assembly;
*  - `ImprovedCompactionEngine.summarizeForceLive` — the manual full pass
*    (`/ctx-compact now`).
*
* The section is NON-compressible, so the assembly's shrink guard can never
* drop it, and it reuses the card's heading, line format, redaction and
* truncation windows — a reader sees one contract on both surfaces.
*
* @module runtime/digest/protected-user
*/
/**
* Share of the summarized body the verbatim section may use. Higher than the
* card's 5%: a compaction summary stands in for the ENTIRE history, and a
* user's own words are the least reconstructible part of it.
*/
const COMPACTION_PROTECTED_PCT = .1;
/** Hard ceiling for the section, shared with the card. */
const COMPACTION_PROTECTED_MAX_CHARS = PROTECTED_USER_MAX_CHARS;
/**
* Section budget: `min(4000, max(120, ceil(base × 10%)))`.
* @param baseChars - characters of the summary WITHOUT this section.
*/
function compactionProtectedBudget(baseChars) {
	return Math.min(COMPACTION_PROTECTED_MAX_CHARS, Math.max(120, Math.ceil(baseChars * COMPACTION_PROTECTED_PCT)));
}
/**
* Every real user message of one summarization input, in surface order.
* @param messages - `SummarizationInput.messages` (or any digest message list).
* @returns one entry per human message; empty when the region has none.
*/
function humanUserEntriesOf(messages) {
	const entries = [];
	for (const message of messages) {
		if (message.role !== "user") continue;
		if (!isHumanUserSource(message.source)) continue;
		const content = message.content;
		const text = Array.isArray(content) ? content.map((block) => {
			const record = block;
			return record.type === "text" && typeof record.text === "string" ? record.text : "";
		}).filter((part) => part !== "").join(String.fromCharCode(10)) : "";
		if (text.trim() === "") continue;
		entries.push({
			seq: typeof message.seq === "number" ? message.seq : entries.length + 1,
			text
		});
	}
	return entries;
}
/**
* Render the verbatim section for a compacted region.
* @param entries - human messages selected by {@link humanUserEntriesOf}.
* @param baseChars - characters of the summary WITHOUT this section.
* @returns the section, or `undefined` when there is nothing to protect.
*/
function renderProtectedUserSection(entries, baseChars) {
	if (entries.length === 0) return void 0;
	const rendered = protectedUserSection(entries, baseChars, compactionProtectedBudget(baseChars));
	if (rendered.lines.length === 0) return void 0;
	return {
		text: [PROTECTED_USER_HEADING, ...rendered.lines].join(String.fromCharCode(10)),
		kept: rendered.kept,
		budget: rendered.budget,
		indexTruncated: rendered.indexTruncated,
		entries: entries.length
	};
}
//#endregion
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
function messageIdOf(message) {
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
	const entries = messages.map(messageIdOf).map((id) => id === void 0 ? void 0 : store.entryForMessageId(id));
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
	const statsLine = `## 装配统计\n覆盖 ${String(Math.round(coverage * 100))}% (${String(coveredTokens)}/${String(compressibleSourceTokens)} tok)、直通 ${String(shadowedEntries.length > 0 ? 1 : 0)} 段、预摘要 ${String(digestRuns)} 段、现场 ${String(liveRuns)} 段、规则 ${String(ruleRuns)} 段`;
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
	const bodyChars = kept.reduce((sum, section) => sum + section.text.length + 2, 0);
	const protectedUser = deps.protectedUserEnabled === false ? void 0 : renderProtectedUserSection(humanUserEntriesOf(messages), bodyChars);
	const tail = [];
	if (protectedUser !== void 0) tail.push({
		text: protectedUser.text,
		tokens: estimateTextTokens(protectedUser.text),
		compressible: false
	});
	tail.push({
		text: statsLine,
		tokens: estimateTextTokens(statsLine),
		compressible: false
	});
	kept = [...kept, ...tail];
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
		shadowedEntries,
		...protectedUser === void 0 ? {} : { protectedUser }
	};
}
//#endregion
//#region src/compaction.ts
/**
* Digest-assembling compaction engine.
*
* This class is the ONLY thing that replaces a Host package in the generated
* composition: the overlay row's `name` points here while `digestEnabled` is
* true. It overrides exactly one member — `summarize`, the documented
* extension point — and inherits replay, durable marker, locking, pricing and
* shrink assertions unchanged.
*
* The returned result is deliberately UNMARKED (`llmStreamCall` absent): the
* assembly may have made zero model calls, or several during the pre-compute
* phase, so claiming "exactly one call through this context's llm seam" would
* be a lie the pricing side would believe.
*
* @module dsh-context-compression-improved/compaction
*/
loadCheckpointPredicate();
function sessionIdOf(agent) {
	const id = (agent?.session)?.id;
	if (id === void 0 || id === null) return void 0;
	const text = String(id);
	return text === "" ? void 0 : text;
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
		coverageMin: config.coverageMin,
		protectedUserEnabled: config.protectedUserEnabled !== false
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
	async summarizeForceLive(input, agent, signal, config) {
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
				text: [
					(config.protectedUserEnabled !== false ? renderProtectedUserSection(humanUserEntriesOf(input.messages), passthroughText.length + liveText.length) : void 0)?.text ?? "",
					passthroughText,
					liveText
				].filter((text) => text !== "").join("\n\n")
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
			const merged = await this.summarizeForceLive(input, agent, signal, digestConfigFor(sessionId));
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
