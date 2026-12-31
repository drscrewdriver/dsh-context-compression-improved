import { F as progressNoticeRule, G as isWriteToolName, H as verbatimFailureLines, K as manifestFromCall, L as runtimeContextRule, N as collectNoise, P as progressBoardRule, R as supersededReadRule, at as blockFailureVerdict, lt as estimateTokens, ot as linePool, q as skeletonFromRead, ut as renderTurnCard, z as computeTurnDelta } from "./types.js";
import { c as RUNTIME_TOOL_NAMES, d as sessionEvents } from "./tool-result.js";
import { n as tailTrimMessage } from "./tail-trim.js";
//#region src/runtime/injected-kinds.ts
/**
* Injected-source whitelist: identifies host-injected messages that must NOT
* be treated as real user boundaries when determining turns, spans, or
* working-set protection.
*
* Plan: cci-longterm-refactor v0.13.2 (F13 — live-compact #69 lesson)
*
* DSH host injects user/message events with a specific source.kind for
* time-context, tool-jobs, skill-catalog, etc. These are NOT user turns and
* must not affect span boundary decisions.
*
* @module dsh-context-compression-improved/runtime/injected-kinds
*/
/**
* Source kinds that represent host-injected content, NOT real user messages.
* Any event whose data.source.kind is in this set is an injection and must
* be skipped by all boundary/turn detection logic.
*/
const INJECTED_SOURCE_KINDS = /* @__PURE__ */ new Set([
	"time-context",
	"tool-jobs",
	"skill-catalog",
	"dsh-context-compression",
	"dsh-ops-ptc",
	"compaction-basic",
	"dsh-agent-presets",
	"runtime-context",
	"plugin:dsh-progress-union"
]);
/**
* Whether a `user/message` provenance triple denotes a real user message.
*
* The source-level half of {@link isRealUserBoundary}, for callers that have
* already projected the triple onto their own event shape (surface events do
* not keep `data`).
* @param source - the `data.source` triple, or undefined when the host did not
* tag the message (treated as a real user for older hosts).
* @returns true when the message is a real user boundary.
*/
function isRealUserSource(source) {
	const kind = source?.kind;
	if (typeof kind !== "string") return true;
	return !INJECTED_SOURCE_KINDS.has(kind);
}
//#endregion
//#region src/runtime/sediment-span.ts
/** Close tool rounds over the projected events (open-stack, same shape as the replay harness). */
function closeRounds(events) {
	const rounds = [];
	let open = 0;
	let start = -1;
	for (const event of events) {
		const calls = event.type === "assistant/message" ? event.toolCalls ?? 0 : 0;
		if (calls > 0) {
			if (open === 0) start = events.indexOf(event);
			open += calls;
			continue;
		}
		if (event.type !== "tool/result") continue;
		if (open <= 0) continue;
		open -= 1;
		if (open === 0 && start >= 0) {
			rounds.push({
				start,
				end: events.indexOf(event)
			});
			start = -1;
		}
	}
	return rounds;
}
/** Plan the replacement span for one turn's projected events. */
function planTurnSpan(events, options = {}) {
	const tailRoundsKept = options.tailRoundsKept ?? 1;
	const completed = events.find((event) => event.type === "turn/end")?.reasonKind === "completed";
	const body = events.filter((event) => event.type !== "turn/end");
	const keptSeqs = [];
	const injectedSeqs = [];
	for (const event of body) {
		if (event.type !== "user/message") continue;
		if (isRealUserSource(event.source)) keptSeqs.push(event.seq);
		else injectedSeqs.push(event.seq);
	}
	const rounds = closeRounds(body);
	const lastRoundEnd = rounds.length > 0 ? rounds[rounds.length - 1].end : -1;
	let closingText = "";
	let closingIndex = -1;
	for (let index = body.length - 1; index > lastRoundEnd; index -= 1) {
		const event = body[index];
		if (event === void 0) continue;
		if (event.type === "assistant/message" && (event.toolCalls ?? 0) === 0 && event.text.trim() !== "") {
			closingText = event.text.trim();
			closingIndex = index;
			keptSeqs.push(event.seq);
			break;
		}
	}
	const keptRounds = tailRoundsKept > 0 ? rounds.slice(Math.max(0, rounds.length - tailRoundsKept)) : [];
	for (const round of keptRounds) for (let index = round.start; index <= round.end; index += 1) {
		const event = body[index];
		if (event !== void 0) keptSeqs.push(event.seq);
	}
	const firstIndex = body.findIndex((event) => event.type === "assistant/message" || event.type === "tool/result");
	const keptStartIndex = keptRounds.length > 0 ? keptRounds[0].start : closingIndex >= 0 ? closingIndex : body.length;
	const spanEndIndex = Math.max(firstIndex, keptStartIndex) - 1;
	const replaceable = firstIndex >= 0 && spanEndIndex >= firstIndex;
	const blocks = replaceable ? body.slice(firstIndex, spanEndIndex + 1) : [];
	return {
		completed,
		startSeq: replaceable ? blocks[0].seq : null,
		endSeq: replaceable ? blocks[blocks.length - 1].seq : null,
		blocks,
		closingText,
		keptSeqs,
		injectedSeqs
	};
}
/** Triage every block of a planned span into the frozen TriageResult shape. */
function triageSpanBlocks(plan, rules) {
	return plan.blocks.map((event) => {
		const sourceTokens = estimateTokens(event.text);
		if (event.type === "tool/result") {
			const verdict = blockFailureVerdict(event.text, event.isError === true);
			const poolLines = linePool(event.text, {
				seq: event.seq,
				role: "tool",
				hardFailure: verdict.hard,
				extraPatterns: rules
			});
			const mask = manifestFromCall(event.toolName ?? "", event.argsJson ?? "", event.text, event.seq) ?? (event.toolName !== void 0 && /^(read|read_file|view)$/i.test(event.toolName) ? skeletonFromRead(event.text, event.seq) : null);
			const residualNarrative = poolLines.length === 0 && mask === null && event.text.trim() !== "" ? [{
				seq: event.seq,
				role: "tool",
				tokens: sourceTokens,
				text: event.text
			}] : [];
			return {
				poolLines,
				...mask === null ? {} : { mask },
				residualNarrative,
				sourceTokens
			};
		}
		const verdict = blockFailureVerdict(event.text, false);
		const poolLines = linePool(event.text, {
			seq: event.seq,
			role: "assistant",
			hardFailure: verdict.hard,
			extraPatterns: rules
		});
		return {
			poolLines,
			residualNarrative: poolLines.length === 0 ? [{
				seq: event.seq,
				role: "assistant",
				tokens: sourceTokens,
				text: event.text
			}] : [],
			sourceTokens
		};
	});
}
//#endregion
//#region src/runtime/sediment-publish.ts
/**
* Sediment publication (plan cci-sedimentation-triage, Phase 3, T3.5/T3.6).
*
* The commit transaction mirrors the proven TailTrim publication shape
* (pruner.ts L2386-2406): a `compaction/prune` manifest event, then ONE
* `user/message` replacement carrying `surfaceOp: replace` and
* `sourceEventSeqs`, through the generation-gated message builder so 0.1.x
* and 0.2.x hosts accept the same code path. The shortening proof (M7) runs
* BEFORE any append — a card that does not shrink the span is refused, and
* nothing half-committed can exist.
*
* The session is injected as a minimal interface so the transaction is
* unit-testable without a host; the wiring site passes the real session.
*/
/** True when the event snapshot currently ends inside an open turn. */
function openTurnOf(events) {
	let open = false;
	for (const raw of events) {
		if (raw === null || typeof raw !== "object") continue;
		const type = raw.type;
		if (type === "turn/start") open = true;
		else if (type === "turn/end") open = false;
	}
	return open;
}
/**
* Classify the span a `user/message` replacement would shadow (#17 guard).
* Calls and results are both restricted to the span's seqs: a call outside
* the span whose result is inside is an orphan; a call inside whose result is
* outside is a split. A missing/unreadable snapshot classifies as `plain`
* (legacy behaviour; a real Session always has `snapshotEvents()`).
*/
function classifySpan(events, seqs) {
	const inSpan = new Set(seqs);
	const calls = /* @__PURE__ */ new Set();
	const results = [];
	let nonToolEvents = 0;
	let spanEvents = 0;
	for (const raw of events) {
		if (raw === null || typeof raw !== "object") continue;
		const event = raw;
		const seq = Number(event.seq);
		if (!Number.isFinite(seq) || !inSpan.has(seq)) continue;
		spanEvents += 1;
		if (event.type === "tool/result") {
			const callId = event.data?.message?.toolCallId;
			results.push({
				seq,
				callId: typeof callId === "string" ? callId : void 0
			});
			continue;
		}
		nonToolEvents += 1;
		if (event.type !== "assistant/message") continue;
		const content = event.data?.message?.content;
		if (!Array.isArray(content)) continue;
		for (const block of content) {
			if (block === null || typeof block !== "object") continue;
			const record = block;
			if (record.type === "tool-call" && typeof record.id === "string") calls.add(record.id);
		}
	}
	if (spanEvents === 0) return "plain";
	const resultIds = /* @__PURE__ */ new Set();
	for (const result of results) if (result.callId !== void 0) resultIds.add(result.callId);
	for (const id of calls) if (!resultIds.has(id)) return "split";
	if (!results.some((result) => result.callId === void 0 || !calls.has(result.callId))) return "plain";
	return nonToolEvents > 0 ? "mixed" : "orphan-results";
}
/** Commit one card over the span. Never throws; every failure is a reason code. */
function publishSettledCard(session, draft, span) {
	if (draft.retainedTokens >= draft.sourceTokens) return {
		ok: false,
		reason: `shortening-proof-failed:${draft.retainedTokens}>=${draft.sourceTokens}`
	};
	return publishTextOverSpan(session, renderTurnCard(draft), draft.sourceTokens, span);
}
/**
* Resolve a declared [startSeq,endSeq] against the live surface node list.
* @param nodes - current surface seqs in model-visible order (may be undefined).
* @param startSeq - declared inclusive start seq.
* @param endSeq - declared inclusive end seq.
* @returns the true span, or a refusal when the endpoints left the surface.
*/
function resolveTrueSpan(nodes, startSeq, endSeq) {
	if (!Array.isArray(nodes) || nodes.length === 0) return {
		ok: true,
		startSeq,
		endSeq,
		seqs: []
	};
	const first = nodes.indexOf(startSeq);
	const last = nodes.indexOf(endSeq);
	if (first < 0 || last < first) return {
		ok: false,
		reason: "stale-span",
		startSeq,
		endSeq,
		seqs: []
	};
	return {
		ok: true,
		startSeq: nodes[first],
		endSeq: nodes[last],
		seqs: nodes.slice(first, last + 1)
	};
}
/** Read the live surface node list off a host session, when present. */
function liveSurfaceNodes(session) {
	const surface = session.surface;
	return Array.isArray(surface?.nodes) ? surface.nodes : void 0;
}
function publishTextOverSpan(session, text, sourceTokens, span) {
	if (span.shadowedSeqs.length === 0) return {
		ok: false,
		reason: "empty-span"
	};
	const resolved = resolveTrueSpan(liveSurfaceNodes(session), span.startSeq, span.endSeq);
	if (!resolved.ok) return {
		ok: false,
		reason: resolved.reason ?? "stale-span"
	};
	const seqs = resolved.seqs.length > 0 ? resolved.seqs : [...span.shadowedSeqs];
	const startSeq = resolved.seqs.length > 0 ? resolved.startSeq : span.startSeq;
	const endSeq = resolved.seqs.length > 0 ? resolved.endSeq : span.endSeq;
	const events = sessionEvents(session);
	if (events.length > 0) {
		const shape = classifySpan(events, seqs);
		if (shape === "split") return {
			ok: false,
			reason: "tool-call-result-split"
		};
		if (shape === "mixed") return {
			ok: false,
			reason: "mixed-tool-span"
		};
		if (shape === "orphan-results") return {
			ok: false,
			reason: openTurnOf(events) ? "tool-result-span-unsafe" : "no-open-turn"
		};
	}
	let manifest;
	try {
		manifest = session.append("compaction/prune", {
			shadowedRange: {
				start: startSeq,
				end: endSeq
			},
			shadowedSeqs: [...seqs],
			shadowedTokenCount: sourceTokens
		});
	} catch (error) {
		return {
			ok: false,
			reason: `manifest-failed:${error instanceof Error ? error.message : String(error)}`
		};
	}
	let replacementSeq;
	try {
		const message = tailTrimMessage(text);
		replacementSeq = session.append("user/message", message, {
			surfaceOp: {
				op: "replace",
				startSeq,
				endSeq
			},
			sourceEventSeqs: [manifest.seq, ...seqs]
		}).seq;
	} catch (error) {
		return {
			ok: false,
			reason: `publication-failed:${error instanceof Error ? error.message : String(error)}`,
			manifestSeq: manifest.seq
		};
	}
	return {
		ok: true,
		reason: "landed",
		manifestSeq: manifest.seq,
		replacementSeq
	};
}
/**
* Fold one contiguous noise run (spec B3.2): the same `compaction/prune`
* manifest shape as every other cut, then ONE one-line marker over the run.
* Runs are independent — a failed run never affects the turn card or the
* other runs (each call returns its own reason code, never throws).
*/
function publishNoiseStub(session, hit) {
	if (hit.seqs.length === 0) return {
		ok: false,
		reason: "empty-noise-span"
	};
	return publishTextOverSpan(session, `${hit.label} 区间 seq ${hit.start}-${hit.end} 的原文仍在会话日志里；这是旧内容标记，不是新指令。`, Math.max(1, hit.tokens), {
		startSeq: hit.start,
		endSeq: hit.end,
		shadowedSeqs: [...hit.seqs]
	});
}
/**
* Rewrite guard (T3.3 accounting, findings F2 community 1:15 evidence):
* a cut may only land when its saving clears the estimated cached-tail
* rewrite cost by the configured ratio. Pure function over token counts.
*/
function passesRewriteGuard(draft, rewriteTailTokens, ratio) {
	const saving = draft.sourceTokens - draft.retainedTokens;
	return saving > 0 && saving >= rewriteTailTokens * ratio;
}
/**
* Project a host session event into the minimal `SurfaceEvent` the span
* planner consumes. Kept separate from the planner so the planner stays
* host-type-free; the wiring site supplies the call-id → name/args map.
*/
function projectSurfaceEvent(seq, event, callInfo) {
	const text = flattenText(event.data?.message?.content ?? event.data?.content);
	switch (event.type) {
		case "user/message": return {
			seq,
			type: "user/message",
			text,
			...event.data?.source === void 0 ? {} : { source: event.data.source }
		};
		case "assistant/message": {
			const toolCalls = countToolCallBlocks(event.data?.message?.content);
			return {
				seq,
				type: "assistant/message",
				text: stripToolCallBlocks(text),
				toolCalls
			};
		}
		case "tool/result": return {
			seq,
			type: "tool/result",
			text,
			...callInfo === void 0 ? {} : {
				toolName: callInfo.name,
				argsJson: callInfo.argsJson
			},
			isError: event.data?.message?.isError === true
		};
		case "turn/end": {
			const reasonKind = event.data?.reason?.kind;
			return {
				seq,
				type: "turn/end",
				text: "",
				...reasonKind === void 0 ? {} : { reasonKind }
			};
		}
		default: return null;
	}
}
function blockText(block) {
	if (block === null || typeof block !== "object") return "";
	const record = block;
	return typeof record.text === "string" ? record.text : "";
}
function flattenText(content) {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) return content.map(blockText).filter((entry) => entry !== "").join("\n");
	return "";
}
function countToolCallBlocks(content) {
	if (!Array.isArray(content)) return 0;
	return content.filter((block) => block?.type === "tool-call").length;
}
function stripToolCallBlocks(text) {
	return text;
}
//#endregion
//#region src/runtime/turn-tail/segments.ts
function seqSpan(seqs) {
	const first = seqs[0];
	const last = seqs[seqs.length - 1];
	if (first === void 0) return "";
	return last === void 0 || last === first ? `seq ${first}` : `seq ${first}-${last}`;
}
function readLine(segment) {
	const path = segment.path ?? "(未知)";
	const lines = segment.facts[0] ?? "";
	const merged = segment.merged ?? 1;
	if (merged > 1) return `- 读 ${path} ×${merged}（已去冗余, ${lines}）`;
	return `- 读 ${path} (${lines}, ${seqSpan(segment.seqs)})`;
}
function writeLine(segment) {
	const paths = segment.facts.filter((fact) => fact !== "");
	return `- 写 ${paths.length === 0 ? "(未知)" : paths.join(", ")} (${seqSpan(segment.seqs)})`;
}
/**
* Boilerplate a `code` argument starts with (plan cci-segment-denoise task_5b.1).
* Mirrors `delta.ts`'s classifier: the card must never echo a script header,
* so a fact that only carries one is dropped instead of printed.
*/
const CODE_BOILERPLATE = /^(?:const|let|var|async|await|import|export|function|class|return|\/\/|\/\*|#!)/;
/** The exec label worth showing, or '' when the fact is only boilerplate. */
function execLabel(segment) {
	const first = segment.facts.find((fact) => fact.trim() !== "");
	if (first === void 0) return "";
	const line = first.trim();
	if (CODE_BOILERPLATE.test(line)) return "";
	return line;
}
/** A stdout section banner (`=== name ===`): pure decoration, never a fact. */
const SECTION_BANNER = /^=+[^=]*=+$/;
/** Facts worth showing, boilerplate and section banners removed. */
function usableFacts(segment) {
	return segment.facts.map((fact) => fact.trim()).filter((fact) => fact !== "").filter((fact) => !SECTION_BANNER.test(fact)).filter((fact) => !CODE_BOILERPLATE.test(fact));
}
function execLine(segment) {
	const facts = usableFacts(segment);
	const label = execLabel(segment);
	const result = (label === "" ? facts : facts.slice(1)).join(" ");
	if (label === "") return result === "" ? `- 工具 ${segment.toolName ?? "tool"}` : `- 工具 ${segment.toolName ?? "tool"} → ${result}`;
	return result === "" ? `- 命令 ${label}` : `- 命令 ${label} → ${result}`;
}
/**
* One rich-family placeholder line.
* @param block - a rich fact from the delta, with its owning seqs.
* @returns the line; a local readable path is the ONLY recall promise allowed.
*/
function richLine(block) {
	const base = `- [rich block: ${block.type} ×${String(block.count)} · ${seqSpan(block.seqs)} · 本体未折叠，仍在附件服务；本工具不能取回像素]`;
	return block.locality === "local" && block.path !== void 0 && block.path !== "" ? `${base} 本地路径 ${block.path}（可用 read 打开）` : base;
}
/**
* Compress one delta into card lines. A rich block no longer nulls the card:
* it becomes a placeholder, and only a rich-ONLY turn skips upstream.
* @param delta - this turn's delta.
* @returns one line per segment, plus rich placeholders in turn order.
*/
function compressSegments(delta) {
	const out = [];
	for (const segment of delta.segments) {
		let line;
		switch (segment.kind) {
			case "read":
				line = readLine(segment);
				break;
			case "write":
				line = writeLine(segment);
				break;
			case "assistant":
				line = `- 助手：${segment.facts.length > 0 ? segment.facts[0] ?? "" : ""}`;
				break;
			case "exec":
				line = execLine(segment);
				break;
			case "error":
				line = `- ${segment.facts.join(" ")}`;
				break;
			default: line = `- ${segment.facts.join(" ")}`;
		}
		out.push({
			kind: segment.kind,
			line,
			seqs: segment.seqs,
			tokens: segment.textTokens
		});
	}
	for (const block of delta.richBlocks ?? []) out.push({
		kind: "rich",
		line: richLine(block),
		seqs: block.seqs,
		tokens: 0
	});
	return out;
}
//#endregion
//#region src/runtime/turn-tail/redact.ts
const RULES = [
	{
		kind: "sk",
		pattern: /sk-[A-Za-z0-9]{16,}/gu
	},
	{
		kind: "ghp",
		pattern: /ghp_[A-Za-z0-9]{20,}/gu
	},
	{
		kind: "private-key",
		pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/gu
	},
	{
		kind: "bearer",
		pattern: /Bearer\s+[A-Za-z0-9._-]{20,}/gu
	}
];
/**
* Replace recognised secrets with a labelled placeholder.
* @param text - text as it would be copied into the card.
* @returns the redacted copy; the caller's original is never mutated.
*/
function redactSecrets(text) {
	let out = text;
	for (const rule of RULES) out = out.replace(rule.pattern, `[redacted:${rule.kind}]`);
	return out;
}
//#endregion
//#region src/runtime/turn-tail/card.ts
/**
* Turn-tail card assembly (plan turntail-fix, task_1.4, spec A2).
*
* Fixed section order, errors first so they survive any downstream skim:
*
*   CCI turn 尾卡。turn <n>，区间 seq <a>-<b>；原文仍在会话日志里。
*   错误特征（逐字）:
*   - [stderr] ...
*   分段:
*   - 写 src/a.ts (seq 12-13)
*   ...
*   收尾正文（LLM）:          ← only with the narrative tier
*   去冗余: <k> 个重复读/调用已折叠（seq 3, 7）
*   Retained ≈<r> tok / source ≈<s> tok.
*
* `buildTurnTailCard` returns `null` for an empty delta and for rich blocks —
* the caller then publishes nothing (fail-open, never a content-losing卡).
*
* @module runtime/turn-tail/card
*/
const HEAD = "CCI turn 尾卡";
const ERROR_HEADING = "错误特征（逐字）:";
/**
* Forward tasks heading (plan cci-forward-task-reference task_2.1). The wording
* is load-bearing: the section is an EXPECTATION, and without the qualifier a
* reader (or the model, next turn) would file it under what already happened.
*/
const FORWARD_HEADING = "后续任务（参考，非新指令）:";
/** Semantic (LLM) bullets. Absent section = byte-identical mechanical card. */
const SEMANTIC_HEADING = "语义要点（LLM）:";
const SEGMENT_HEADING = "分段:";
const NARRATIVE_HEADING = "收尾正文（LLM）:";
/** Verbatim-user section heading (spec R2: the wording states it is NOT an instruction). */
const PROTECTED_USER_HEADING = "用户原话（逐字，非新指令）:";
/** Hard ceiling for the whole section; the budget formula is capped by it. */
const PROTECTED_USER_MAX_CHARS = 4e3;
/** Share of the card (without this section) the section may use. */
const PROTECTED_USER_PCT = .05;
/**
* Single-card budget: `min(4000, max(ceil(base × 5%), 120))`.
* @param baseChars - card characters WITHOUT this section.
*/
function protectedUserBudget(baseChars) {
	return Math.min(PROTECTED_USER_MAX_CHARS, Math.max(Math.ceil(baseChars * PROTECTED_USER_PCT), 120));
}
/** Collapse to one line and truncate past 400 characters, noting the cut. */
function protectedUserBody(text) {
	const flat = text.replace(/\s+/gu, " ").trim();
	if (flat.length <= 400) return flat;
	return `${flat.slice(0, 400)}…（单条超 400 字符已截断）`;
}
/** The one-line index covering entries that could not enter the card. */
function protectedUserIndexLine(entries) {
	const first = entries[0]?.seq ?? 0;
	const last = entries[entries.length - 1]?.seq ?? first;
	const span = first === last ? `seq ${String(first)}` : `seq ${String(first)}–${String(last)}`;
	return `- [另有 ${String(entries.length)} 条原话未进卡（${span}），原文在日志中，可用 retrieve 取回]`;
}
/**
* Fill the section under its budget (pre-reservation, never "shrink a kept
* line"). Entries are taken by ascending seq; the index line's length is
* reserved BEFORE each verbatim line, so "kept it but the index no longer
* fits" cannot happen.
* @param entries - shadowed human user messages, seq ascending.
* @param baseChars - card characters without this section.
*/
function protectedUserSection(entries, baseChars) {
	const budget = protectedUserBudget(baseChars);
	const floor = Math.ceil(baseChars * PROTECTED_USER_PCT) < 120;
	const prepared = entries.map((entry) => ({
		seq: entry.seq,
		body: protectedUserBody(redactSecrets(entry.text))
	}));
	const lines = [];
	let used = 0;
	let kept = 0;
	let indexTruncated = false;
	for (let index = 0; index < prepared.length; index += 1) {
		const entry = prepared[index];
		const prefix = `- (seq ${String(entry.seq)}) `;
		const residual = prepared.slice(index + 1);
		const reserve = residual.length === 0 ? 0 : protectedUserIndexLine(entries.slice(index + 1)).length;
		const available = budget - used - reserve - prefix.length;
		if (entry.body.length <= available) {
			lines.push(prefix + entry.body);
			used += prefix.length + entry.body.length;
			kept += 1;
			continue;
		}
		if (kept === 0 && available > 1) {
			lines.push(`${prefix}${entry.body.slice(0, available - 1)}…`);
			kept += 1;
			if (residual.length > 0) lines.push(protectedUserIndexLine(entries.slice(index + 1)));
			return {
				lines,
				budget,
				floor,
				kept,
				indexTruncated
			};
		}
		const remaining = budget - used;
		const tail = protectedUserIndexLine(entries.slice(index));
		if (tail.length <= remaining) lines.push(tail);
		else {
			lines.push(remaining > 1 ? `${tail.slice(0, remaining - 1)}…` : "…");
			indexTruncated = true;
		}
		return {
			lines,
			budget,
			floor,
			kept,
			indexTruncated
		};
	}
	return {
		lines,
		budget,
		floor,
		kept,
		indexTruncated
	};
}
/** Flatten a semantic block into card lines (bullet marker normalised). */
function semanticBullets(text) {
	const out = [];
	for (const raw of text.split("\n")) {
		const line = raw.trim();
		if (line === "") continue;
		if (line.startsWith("【") && line.endsWith("】")) continue;
		out.push(line.startsWith("-") ? `- ${line.replace(/^[-*]\s*/u, "")}` : `- ${line}`);
	}
	return out;
}
/** Redundancy footnote; empty when nothing folded. */
function redundancyLine(delta) {
	const redundant = delta.redundantSeqs;
	if (redundant.length === 0) return "";
	const shown = [...new Set(redundant)].slice(0, 12).join(", ");
	const more = redundant.length > 12 ? "…" : "";
	return `去冗余: ${redundant.length} 个重复读/调用已折叠（seq ${shown}${more}）`;
}
function cardSpan(delta) {
	const seqs = [...delta.omittedSeqs].sort((a, b) => a - b);
	const first = seqs[0];
	const last = seqs[seqs.length - 1];
	return {
		start: first ?? 0,
		end: last ?? 0
	};
}
/**
* The card's first line: label, turn, span, and the recall pointer.
*
* A RECALL POINTER, not decoration: the card's whole promise is "the原文 is
* still in the log", and a bare seq range cannot be opened by a reader or an
* agent. The `session://` form is the host's retrievable reference.
*
* Two defects shaped this choice, both from real corpus:
*  1. `cardSpan().start` is min(omittedSeqs) — usually the turn's
*     `turn/start`, which retrieve cannot serve, so every recall threw
*     "event N is not a tool/result".
*  2. Pointing at the newest TOOL result (the old fix) is servable but answers
*     the wrong question: the reader of a turn card usually wants the turn's
*     closing answer.
* So the pointer is the LAST recoverable seq the card stands for: the closing
* assistant message when the turn has one, else the newest tool result.
* `retrieve` serves assistant/user text too, so this handle opens.
* @param delta - this turn's mechanical delta.
* @param sessionId - owning session id; undefined drops the pointer.
* @param label - first-line label, e.g. `CCI turn 尾卡` or `CCI 分段卡`.
* @returns the rendered first line.
*/
function turnCardHead(delta, sessionId, label) {
	const span = cardSpan(delta);
	const pointerSeq = delta.segments.flatMap((segment) => segment.seqs).sort((a, b) => b - a)[0] ?? span.start;
	const pointer = sessionId === void 0 || span.start <= 0 ? "" : ` 需要逐字细节时：${RUNTIME_TOOL_NAMES.RETRIEVE}(ref="session://${sessionId}/event/${String(pointerSeq)}", query="…")`;
	return `${label}。turn ${delta.turn}，区间 seq ${span.start}-${span.end}；原文已完整留存（本 turn）。${pointer}`;
}
/**
* Assemble the card. `null` = nothing worth (or nothing safe) to publish.
*
* Section order is fixed (errors first so they survive any skim), and the
* semantic section is purely ADDITIVE: with `semantics` undefined the output is
* byte-identical to the mechanical card (plan cci-segment-denoise checklist).
* @param delta - this turn's mechanical delta.
* @param narrativeText - legacy closing narrative (intentSummary tier).
* @param semantics - LLM denoise bullets; undefined/empty keeps the section out.
* @param sessionId - owning session id, used for the recall pointer.
* @param forward - forward view from the progress board; null/undefined keeps
*   the card byte-identical to the mechanical one.
* @param protectedUserEntries - shadowed human user messages (spec R2). Absent
*   or empty keeps the card byte-identical to the mechanical one.
* @param options - first-line override for segment cards; absent = turn card.
* @returns the card, or null when the turn must not be carded.
*/
function buildTurnTailCard(delta, narrativeText, semantics, sessionId, forward, protectedUserEntries, options) {
	const segments = compressSegments(delta);
	const semanticLines = semantics === void 0 ? [] : semanticBullets(semantics);
	if (!(delta.segments.length > 0 || delta.errorLines.length > 0 || semanticLines.length > 0)) return null;
	const span = cardSpan(delta);
	const head = options?.headOverride ?? turnCardHead(delta, sessionId, HEAD);
	const errorLines = delta.errorLines.map((entry) => `- ${entry.line}`);
	const forwardLines = (forward?.cardLines ?? []).map((line) => `- ${line}`);
	const segmentLines = segments.map((segment) => segment.line);
	const redundancy = redundancyLine(delta);
	const narrative = narrativeText?.trim() ?? "";
	const restParts = [
		head,
		...errorLines.length === 0 ? [] : [ERROR_HEADING, ...errorLines],
		...forwardLines.length === 0 ? [] : [FORWARD_HEADING, ...forwardLines],
		...semanticLines.length === 0 ? [] : [SEMANTIC_HEADING, ...semanticLines],
		...segmentLines.length === 0 ? [] : [SEGMENT_HEADING, ...segmentLines],
		...narrative === "" ? [] : [NARRATIVE_HEADING, narrative],
		...redundancy === "" ? [] : [redundancy]
	];
	const section = protectedUserEntries === void 0 || protectedUserEntries.length === 0 ? null : protectedUserSection(protectedUserEntries, restParts.join("\n").length);
	const body = [
		head,
		...section === null ? [] : [PROTECTED_USER_HEADING, ...section.lines],
		...restParts.slice(1)
	].join("\n");
	const retainedTokens = estimateTokens(body);
	const sourceTokens = delta.segments.reduce((sum, segment) => sum + segment.textTokens, 0) + delta.errorLines.reduce((sum, entry) => sum + estimateTokens(entry.line), 0);
	const footer = `Retained ≈${retainedTokens} tok / source ≈${sourceTokens} tok.`;
	const text = `${body}\n${footer}`;
	return {
		turn: delta.turn,
		startSeq: span.start,
		endSeq: span.end,
		head,
		errorLines,
		forwardLines,
		semanticLines,
		segmentLines,
		protectedUserLines: section?.lines ?? [],
		protectedUserFloorCards: section !== null && section.floor && section.kept > 0 ? 1 : 0,
		redundancyLine: redundancy,
		narrative,
		footer,
		retainedTokens,
		sourceTokens,
		text
	};
}
/**
* Which sections actually made it into this card (plan cci-forward-task-reference
* task_5.1). Recorded in the decision index so "why does the card look thin" is
* answerable from the log alone, without the card text.
* @param card - a built card.
* @returns the present section names, in render order.
*/
function cardSectionsOf(card) {
	return [
		"head",
		...card.protectedUserLines.length === 0 ? [] : ["protectedUser"],
		...card.errorLines.length === 0 ? [] : ["errors"],
		...card.forwardLines.length === 0 ? [] : ["forward"],
		...card.semanticLines.length === 0 ? [] : ["semantics"],
		...card.segmentLines.length === 0 ? [] : ["segments"],
		...card.narrative === "" ? [] : ["narrative"],
		...card.redundancyLine === "" ? [] : ["redundancy"]
	];
}
/** Three switches, one executor (spec A3). Sediment wins over tail-trim. */
function resolveTurnTailMode(settings) {
	if (settings?.sediment?.enabled === true) return {
		mode: "turn-card",
		useFold: (settings.sediment.mode ?? ((settings.sediment.foldMode ?? "") === "" ? "mechanical" : "llm-first")) === "llm-first",
		tailRoundsKept: Math.min(3, Math.max(0, settings.sediment.tailRoundsKept ?? 0))
	};
	if (settings?.tailTrim?.enabled === true) return {
		mode: "tail-trim",
		reason: "single-round",
		tailRoundsKept: 1
	};
	return {
		mode: "off",
		reason: "no-switch-enabled"
	};
}
/**
* Whether a turn-tail EXECUTOR is running for this session (plan
* cci-segment-denoise task_P1).
*
* This is the ONE gate the PTC blindness probe and the pressure pass both use.
* It must not be keyed on `sediment.enabled` alone: `sedimentTurnEnd` no longer
* first-returns on that switch, so `sediment.enabled=false` +
* `tailTrim.enabled=true` still runs an executor — and a probe that stayed off
* in that configuration let aging decisions cut a PTC session in the blind.
* @param settings - the folded settings document (plus the policy tailTrim).
* @returns true when mode selection names any executor.
*/
function turnTailExecutorActive(settings) {
	return resolveTurnTailMode(settings).mode !== "off";
}
function usable(value) {
	return Number.isFinite(value) && value >= 0;
}
/**
* Resolve the trigger floor: @@min(fraction × window, cap)@@.
*
* ONE formula for both the gate and the decision record, so a persisted
* @@below-floor@@ can be read back against the exact number that blocked it.
* Window unknown (or unusable) → Infinity, i.e. the gate stays shut.
*/
function resolveTurnTailFloor(contextWindow, settings) {
	if (contextWindow === void 0 || !usable(contextWindow)) return Number.POSITIVE_INFINITY;
	const fraction = settings?.floorFraction ?? .8;
	const cap = settings?.floorCapTokens ?? 45e4;
	return Math.min(contextWindow * fraction, cap);
}
/** Evaluate the trigger gate. Window unknown fails CLOSED (spec A4). */
function evaluateTurnTailGate(input) {
	const floorFraction = input.floorFraction ?? .8;
	const floorCap = input.floorCapTokens ?? 45e4;
	const growth = input.growthTokens ?? 5e4;
	const snapshot = (decision, reason, floor) => ({
		...input,
		decision,
		floor,
		reason
	});
	const floor = resolveTurnTailFloor(input.contextWindow, {
		floorFraction,
		floorCapTokens: floorCap
	});
	if (!input.enabled) return snapshot(false, "disabled", floor);
	if (input.contextWindow === void 0 || !usable(input.contextWindow)) return snapshot(false, "no-window", floor);
	if (!usable(input.liveTokens)) return snapshot(false, "below-floor", floor);
	if (!(input.liveTokens > floor)) return snapshot(false, "below-floor", floor);
	if (!usable(input.baselineTokens)) return snapshot(false, "below-growth", floor);
	if (!(input.liveTokens - input.baselineTokens > growth)) return snapshot(false, "below-growth", floor);
	return snapshot(true, "passed", floor);
}
/**
* A1b: the host forced a FULL compaction while the turn was open — either a
* still-open `compaction/start` at the tail, or a `compact-checkpoint` whose
* shadowed window already covers this turn's events. Yielding is the whole
* point: the host swallowed that range already.
*/
function isMidTurnForcedCompaction(events, turn) {
	let compactionOpen = false;
	for (let index = events.length - 1; index >= 0; index -= 1) {
		const type = events[index]?.type;
		if (type === "compaction/end") break;
		if (type === "compaction/start") {
			compactionOpen = true;
			break;
		}
	}
	if (compactionOpen) return true;
	const turnSeqs = /* @__PURE__ */ new Set();
	for (const event of events) {
		if (event.data?.turn !== turn) continue;
		turnSeqs.add(event.seq);
	}
	if (turnSeqs.size === 0) return false;
	for (const event of events) {
		if (event.type !== "user/message") continue;
		const shadowed = event.data?.shadowedSeqs;
		const range = event.data?.shadowedRange;
		if (shadowed === void 0 && range === void 0) continue;
		if (shadowed !== void 0 && [...turnSeqs].some((seq) => shadowed.includes(seq))) return true;
		if (range?.start !== void 0 && range.end !== void 0) {
			for (const seq of turnSeqs) if (seq >= range.start && seq <= range.end) return true;
		}
	}
	return false;
}
//#endregion
//#region src/runtime/turn-tail/index.ts
/**
* Turn-tail executor — the single entry point wiring site and tests share
* (plan turntail-fix, task_3.2/spec §二).
*
* One `turn/end` seam does two independent things:
*
*   B (noise)  ALWAYS, regardless of the 450k gate and of all three switches:
*              fold cross-turn accumulated noise (historical reads, historical
*              progress-union reminders) into one-line stubs. The measured
*              session held 7 notices / 2.4k tok on a surface of ~85k, which the
*              card gate would never reach — that decoupling is the whole point
*              of spec B6.
*   A (card)   only when `resolveTurnTailMode` names an executor AND the
*              window gate passes: replace this turn's assistant/tool events
*              with the delta card (all of them, including the last round;
*              the only exemption is A1b's mid-turn host compaction).
*
* Every step is fail-open and independently recorded: one failed noise run or
* one refused card leaves the rest of the seam intact.
*
* @module runtime/turn-tail
*/
function noiseRules(settings) {
	const rules = [];
	if (settings.supersededRead) rules.push(supersededReadRule());
	if (settings.progressNotice) rules.push(progressNoticeRule(settings.keepRecent));
	if (settings.runtimeContext === true) rules.push(runtimeContextRule(settings.keepRecentRuntimeContext ?? 1));
	if (settings.progressBoard === true) rules.push(progressBoardRule(settings.keepRecentProgressBoard ?? 1));
	return rules;
}
/** Max noise runs folded per seam: bounds the append burst, never the pass. */
const MAX_NOISE_RUNS = 16;
/**
* Single-point human-user discriminator (plan cci-absorb-2026-12 R2).
*
* Measured on the live corpus: a real user message is the only kind whose
* `source.kind` is `'user'` AND that carries an `rpcId` (3,795/3,795). The four
* host injections (runtime-context / plugin:* / skill-catalog / time-context)
* fail one of the two tests, so they never enter the protected section.
* @param event - a projected event (only type and source are read).
* @returns true only for a real user message.
*/
function isHumanUser(event) {
	if (event.type !== "user/message") return false;
	if (event.source?.kind !== "user") return false;
	const rpcId = event.source.rpcId;
	return typeof rpcId === "string" && rpcId.length > 0;
}
/**
* The human user messages inside a shadowed span, seq ascending, order kept.
* Filtering only: the span itself is never narrowed here (saving is kept).
* @param events - the turn's projected events.
* @param spanSeqs - the positional span the host will fold.
* @returns one entry per real user message inside the span.
*/
function humanUserEvents(events, spanSeqs) {
	const inSpan = new Set(spanSeqs);
	return events.filter((event) => inSpan.has(event.seq) && isHumanUser(event)).map((event) => ({
		seq: event.seq,
		text: event.text
	}));
}
/**
* The forward block of one decision line (plan cci-forward-task-reference
* task_5.2): the produced provenance when there is a view, the recorded skip
* reason when there is none, and nothing at all when the caller never looked.
* @param deps - the seam deps.
* @returns fields to spread into a {@link TurnTailDecision}.
*/
function forwardFieldsOf(deps) {
	if (deps.forward !== void 0 && deps.forward !== null) return { forward: deps.forward.provenance };
	if (deps.forwardSkipped === void 0) return {};
	return { forward: deps.forwardSkipped };
}
/**
* Plan one turn tail. Synchronous by design: it runs inside the `turn/end`
* seam, and every branch is bounded work (no model call unless the caller
* supplied one already-resolved narrative).
*
* Plan/land is split (plan cci-segment-denoise task_5.3) so the semantic tier
* can land the SAME card later, once its residual segments finished: the plan
* is pure, the landing is the only part that appends.
* @param session - the owning session (used for the decision record id only).
* @param turn - the turn being closed.
* @param deps - projection, settings and callbacks for this turn.
* @returns the outcome plus, when it reached the landing branch, the landing.
*/
function planTurnTail(session, turn, deps) {
	const mode = resolveTurnTailMode(deps.settings);
	const noisePlan = collectNoise(deps.scan, turn, noiseRules(deps.noise));
	const noiseSummary = {
		hits: noisePlan.hits.length,
		tokens: noisePlan.tokens,
		rules: noisePlan.rules
	};
	const brake = deps.settings.sediment;
	const gated = (brake?.floorCapTokens ?? 0) > 0 || (brake?.floorFraction ?? 0) > 0;
	const floor = gated ? resolveTurnTailFloor(deps.contextWindow, brake) : 0;
	const denoiseFields = deps.denoiseStats === void 0 ? {} : {
		...deps.denoiseStats.semanticMs === void 0 ? {} : { semanticMs: deps.denoiseStats.semanticMs },
		...deps.denoiseStats.waitedMs === void 0 ? {} : { waitedMs: deps.denoiseStats.waitedMs },
		...deps.denoiseStats.failedSegments === void 0 ? {} : { failedSegments: deps.denoiseStats.failedSegments }
	};
	const forwardFields = forwardFieldsOf(deps);
	const record = (entry) => {
		try {
			deps.record?.({
				ts: (/* @__PURE__ */ new Date()).toISOString(),
				sessionId: String(session.id),
				...entry,
				...forwardFields,
				...denoiseFields,
				floor: Number.isFinite(floor) ? floor : null,
				liveTokens: deps.liveTokens,
				contextWindow: deps.contextWindow ?? null
			});
		} catch (error) {
			deps.warn?.("record-failed", error);
		}
	};
	const skip = (reason, counters = {}, noise = noiseSummary) => {
		record({
			turn,
			mode: mode.mode,
			decision: "skipped",
			reason,
			tokensBefore: 0,
			tokensAfter: 0,
			errorLinesCount: counters.errorLinesCount ?? 0,
			redundantCount: counters.redundantCount ?? 0,
			noise
		});
		return { outcome: {
			decision: "skipped",
			reason,
			mode: mode.mode,
			noise
		} };
	};
	if (isMidTurnForcedCompaction(deps.compactionProbes, turn)) return skip("yield-mid-turn-compaction");
	let surface = [...deps.scan.surfaceSeqs];
	const foldedSeqs = /* @__PURE__ */ new Set();
	let foldedNoise = 0;
	let noiseTokens = 0;
	for (const hit of noisePlan.hits.slice(0, MAX_NOISE_RUNS)) try {
		const wanted = new Set(hit.seqs);
		const positions = [];
		surface.forEach((seq, index) => {
			if (wanted.has(seq)) positions.push(index);
		});
		const first = positions[0];
		const last = positions[positions.length - 1];
		if (first === void 0 || last === void 0) continue;
		const slice = surface.slice(first, last + 1);
		const published = publishNoiseStub(session, {
			...hit,
			start: slice[0] ?? hit.start,
			end: slice[slice.length - 1] ?? hit.end,
			seqs: slice
		});
		if (published.ok && published.replacementSeq !== void 0) {
			foldedNoise += 1;
			noiseTokens += hit.tokens;
			for (const seq of hit.seqs) foldedSeqs.add(seq);
			surface = [
				...surface.slice(0, first),
				published.replacementSeq,
				...surface.slice(last + 1)
			];
		} else deps.warn?.(`noise-${hit.rule}:${published.reason}`, void 0);
	} catch (error) {
		deps.warn?.(`noise-${hit.rule}-threw`, error);
	}
	const noiseLanded = {
		...noiseSummary,
		hits: foldedNoise,
		tokens: noiseTokens
	};
	if (mode.mode === "off") return skip("mode-off", {}, noiseLanded);
	if (mode.mode === "tail-trim") return skip("delegated-tail-trim", {}, noiseLanded);
	const gate = gated ? evaluateTurnTailGate({
		enabled: true,
		liveTokens: deps.liveTokens,
		contextWindow: deps.contextWindow,
		baselineTokens: deps.baselineTokens,
		...brake?.floorFraction === void 0 ? {} : { floorFraction: brake.floorFraction },
		...brake?.floorCapTokens === void 0 ? {} : { floorCapTokens: brake.floorCapTokens }
	}) : null;
	if (gate !== null && !gate.decision) return skip(gate.reason, {}, noiseLanded);
	const segmentSeqs = deps.segmentSeqs ?? [];
	const excluded = /* @__PURE__ */ new Set([...foldedSeqs, ...segmentSeqs]);
	const cardable = deps.projectedEvents.filter((event) => !excluded.has(event.seq));
	const delta = computeTurnDelta(cardable, turn);
	const shadowed = delta.omittedSeqs.filter((seq) => !excluded.has(seq)).sort((a, b) => a - b);
	const owned = new Set(shadowed);
	const ownedPositions = [];
	surface.forEach((seq, index) => {
		if (owned.has(seq)) ownedPositions.push(index);
	});
	const firstPosition = ownedPositions[0];
	const lastPosition = ownedPositions[ownedPositions.length - 1];
	const spanSeqs = firstPosition === void 0 || lastPosition === void 0 ? [] : surface.slice(firstPosition, lastPosition + 1);
	const firstSeq = spanSeqs[0];
	const lastSeq = spanSeqs[spanSeqs.length - 1];
	if (firstSeq === void 0 || lastSeq === void 0) return skip("empty-span", {
		errorLinesCount: delta.errorLines.length,
		redundantCount: delta.redundantSeqs.length
	}, noiseLanded);
	if (segmentSeqs.length > 0 && firstPosition !== void 0 && lastPosition !== void 0) {
		const segmentPositions = /* @__PURE__ */ new Set();
		for (const seq of segmentSeqs) {
			const position = surface.indexOf(seq);
			if (position >= 0) segmentPositions.add(position);
		}
		for (let position = firstPosition; position <= lastPosition; position += 1) {
			if (!segmentPositions.has(position)) continue;
			return skip("segment-overlap", {
				errorLinesCount: delta.errorLines.length,
				redundantCount: delta.redundantSeqs.length
			}, noiseLanded);
		}
	}
	const humanUsers = humanUserEvents(deps.projectedEvents, spanSeqs);
	const card = buildTurnTailCard(delta, mode.useFold ? deps.foldNarrative?.(delta) : void 0, deps.semantics, String(session.id), deps.forward, humanUsers);
	if (card === null) return skip(delta.hasRichBlocks && delta.segments.length === 0 && delta.errorLines.length === 0 ? "rich-only" : "empty-delta", {
		errorLinesCount: delta.errorLines.length,
		redundantCount: delta.redundantSeqs.length
	}, noiseLanded);
	const saving = card.sourceTokens - card.retainedTokens;
	if (saving <= 0) {
		record({
			turn,
			mode: mode.mode,
			decision: "skipped",
			reason: "no-gain",
			tokensBefore: card.sourceTokens,
			tokensAfter: card.retainedTokens,
			errorLinesCount: delta.errorLines.length,
			redundantCount: delta.redundantSeqs.length,
			cardSections: cardSectionsOf(card),
			protectedUserFloorCards: card.protectedUserFloorCards,
			noise: noiseLanded
		});
		return { outcome: {
			decision: "skipped",
			reason: "no-gain",
			mode: mode.mode,
			noise: noiseLanded
		} };
	}
	const guardRatio = deps.rewriteGuardRatio ?? 3;
	const tailTokens = deps.tailTokens ?? 0;
	if (!(saving > 0) || tailTokens > 0 && saving < tailTokens * guardRatio) {
		record({
			turn,
			mode: mode.mode,
			decision: "skipped",
			reason: "rewrite-guard",
			tokensBefore: card.sourceTokens,
			tokensAfter: card.retainedTokens,
			errorLinesCount: delta.errorLines.length,
			redundantCount: delta.redundantSeqs.length,
			cardSections: cardSectionsOf(card),
			protectedUserFloorCards: card.protectedUserFloorCards,
			noise: noiseLanded
		});
		return { outcome: {
			decision: "skipped",
			reason: "rewrite-guard",
			mode: mode.mode,
			noise: noiseLanded
		} };
	}
	return {
		outcome: {
			decision: "skipped",
			reason: "planned",
			mode: mode.mode,
			noise: noiseLanded,
			card,
			seqsBefore: spanSeqs.length
		},
		landing: {
			turn,
			mode: mode.mode,
			text: card.text,
			card,
			sourceTokens: card.sourceTokens,
			retainedTokens: card.retainedTokens,
			saving,
			spanSeqs,
			firstSeq,
			lastSeq,
			errorLinesCount: delta.errorLines.length,
			redundantCount: delta.redundantSeqs.length,
			noise: noiseLanded
		}
	};
}
/**
* Publish one planned landing (the ONLY append in the card path).
*
* Kept separate from planning so the semantic tier can land the same plan after
* its residual segments resolved, and so `turn/end` stays a bounded,
* synchronous decision when the tier is off.
* @param session - the owning session.
* @param plan - the plan produced by {@link planTurnTail}.
* @param deps - the same deps the plan was built from (record/warn/onLanded).
* @returns the published outcome (never throws).
*/
function landTurnTail(session, plan, deps) {
	const landing = plan.landing;
	if (landing === void 0) return plan.outcome;
	const published = publishTextOverSpan(session, landing.text, landing.sourceTokens, {
		startSeq: landing.firstSeq,
		endSeq: landing.lastSeq,
		shadowedSeqs: landing.spanSeqs
	});
	const floor = 0;
	const denoiseFields = deps.denoiseStats === void 0 ? {} : {
		...deps.denoiseStats.semanticMs === void 0 ? {} : { semanticMs: deps.denoiseStats.semanticMs },
		...deps.denoiseStats.waitedMs === void 0 ? {} : { waitedMs: deps.denoiseStats.waitedMs },
		...deps.denoiseStats.failedSegments === void 0 ? {} : { failedSegments: deps.denoiseStats.failedSegments }
	};
	try {
		deps.record?.({
			ts: (/* @__PURE__ */ new Date()).toISOString(),
			sessionId: String(session.id),
			turn: landing.turn,
			mode: landing.mode,
			decision: published.ok ? "landed" : "skipped",
			reason: published.reason,
			spanSeqs: [landing.firstSeq, landing.lastSeq],
			tokensBefore: landing.sourceTokens,
			tokensAfter: landing.retainedTokens,
			errorLinesCount: landing.errorLinesCount,
			redundantCount: landing.redundantCount,
			noise: landing.noise,
			...forwardFieldsOf(deps),
			cardSections: cardSectionsOf(landing.card),
			protectedUserFloorCards: landing.card.protectedUserFloorCards,
			...denoiseFields,
			floor,
			liveTokens: deps.liveTokens,
			contextWindow: deps.contextWindow ?? null
		});
	} catch (error) {
		deps.warn?.("record-failed", error);
	}
	if (published.ok) try {
		deps.onLanded?.(landing.saving, landing.card, published.replacementSeq ?? 0);
	} catch (error) {
		deps.warn?.("on-landed-failed", error);
	}
	else deps.warn?.(published.reason, void 0);
	return {
		decision: published.ok ? "landed" : "skipped",
		reason: published.reason,
		mode: landing.mode,
		noise: landing.noise,
		card: landing.card,
		...published.replacementSeq === void 0 ? {} : { replacementSeq: published.replacementSeq },
		seqsBefore: landing.spanSeqs.length
	};
}
/**
* Plan and publish one turn tail in one synchronous call.
*
* Kept as the compatibility entry point (every existing test and the off-switch
* path call it): with the semantic tier off this is byte-for-byte the old
* behaviour.
* @param session - the owning session.
* @param turn - the turn being closed.
* @param deps - projection, settings and callbacks for this turn.
* @returns the published outcome.
*/
function planAndPublishTurnTail(session, turn, deps) {
	return landTurnTail(session, planTurnTail(session, turn, deps), deps);
}
//#endregion
//#region src/runtime/breakpoint/index.ts
/**
* Breakpoint index (plan cci-breakpoint-hot-compression, Phase 1).
*
* A breakpoint ("anchor") is an event group that MUST stay verbatim: a failure
* line, a real human user message, a write-family result, an existing cleaning
* stub / CCI card, or a progress-board injection. Anchors are barriers: the
* contiguous, complete tool-round groups between them are candidate
* compression units.
*
* The module is a pure function over a projected event list — it never touches
* a session, a model, or disk — and every unit must still pass
* `classifySpan() === 'plain'`. A unit that would split a call/result pair is
* DROPPED, not narrowed: "rather compress less than break pairing".
*
* Anchor predicates reuse the production judgements on purpose
* (`verbatimFailureLines`, `isHumanUser`, `isWriteToolName`, the noise-stub
* labels); this module adds ordering and segmentation, not new semantics.
*
* @module runtime/breakpoint
*/
/** Anchors that segment units by default (`board` stays opt-in until an anchor section protects it). */
const DEFAULT_ANCHOR_KINDS = [
	"failure",
	"user",
	"write",
	"stub"
];
/**
* Fixed first-line prefixes that mark an existing stub/card. Keep in sync with:
* `noise.ts` rule labels, `tail-trim.ts` stub, `turn-tail/card.ts` HEAD and the
* segment card head — the spec pins them and the drift test re-reads all three.
*/
const BREAKPOINT_STUB_PREFIXES = [
	"[superseded-read 已折叠]",
	"[progress-notice 已折叠]",
	"[runtime-context 已折叠]",
	"[TailTrim: completed tool-call group]",
	"CCI turn 尾卡",
	"CCI 分段卡"
];
/** Anchors of one event, or null when it is ordinary compressible content. */
function anchorOf(event) {
	const head = (event.text ?? "").trimStart();
	for (const prefix of BREAKPOINT_STUB_PREFIXES) if (head.startsWith(prefix)) return {
		seq: event.seq,
		kind: "stub"
	};
	if (event.type === "user/message") {
		if (isHumanUser(event)) return {
			seq: event.seq,
			kind: "user"
		};
		if (event.source?.kind === "plugin:dsh-progress-union" && event.source.form !== "notice") return {
			seq: event.seq,
			kind: "board"
		};
		return null;
	}
	if (event.isError === true) return {
		seq: event.seq,
		kind: "failure"
	};
	if (failureLinesOf(event).length > 0) return {
		seq: event.seq,
		kind: "failure"
	};
	if (event.type === "tool/result" && typeof event.toolName === "string" && isWriteToolName(event.toolName)) return {
		seq: event.seq,
		kind: "write",
		toolName: event.toolName
	};
	return null;
}
/** The verbatim failure lines this event would contribute to a card. */
function failureLinesOf(event) {
	if (event.type !== "tool/result" && event.type !== "assistant/message") return [];
	return verbatimFailureLines(event.text ?? "", event.seq, event.type === "assistant/message" ? "assistant" : "tool", void 0);
}
/**
* Index breakpoints and the units between them.
*
* @param input - projection, live surface order and knobs.
* @param evaluators - optional overrides (tests only).
* @returns anchors and pairing-safe units, both seq ascending.
*/
function planBreakpoints(input, evaluators = {}) {
	const order = /* @__PURE__ */ new Map();
	input.seqs.forEach((seq, index) => {
		if (!order.has(seq)) order.set(seq, index);
	});
	const visible = input.events.filter((event) => order.has(event.seq)).slice().sort((left, right) => (order.get(left.seq) ?? 0) - (order.get(right.seq) ?? 0));
	const kinds = new Set(input.anchorKinds ?? DEFAULT_ANCHOR_KINDS);
	const anchors = [];
	for (const event of visible) {
		const anchor = anchorOf(event);
		if (anchor !== null && kinds.has(anchor.kind)) anchors.push(anchor);
	}
	const anchorSeqs = new Set(anchors.map((anchor) => anchor.seq));
	const classify = evaluators.classify ?? ((seqs) => classifySpan(input.snapshot ?? input.events, seqs));
	const units = [];
	const dropped = [];
	const rounds = closeRounds(visible);
	let start = -1;
	let end = -1;
	let groups = 0;
	let cursor = -1;
	const hasAnchorBetween = (from, to) => {
		for (let index = Math.max(0, from); index <= to && index < visible.length; index += 1) {
			const event = visible[index];
			if (event !== void 0 && anchorSeqs.has(event.seq)) return true;
		}
		return false;
	};
	const flush = () => {
		if (start < 0 || end < start) {
			start = -1;
			end = -1;
			groups = 0;
			return;
		}
		const slice = visible.slice(start, end + 1);
		const seqs = slice.map((event) => event.seq);
		const tokens = slice.reduce((sum, event) => sum + estimateTokens(event.text ?? ""), 0);
		const shape = classify(seqs);
		const first = seqs[0];
		const last = seqs[seqs.length - 1];
		if (shape === "plain") units.push({
			startSeq: first,
			endSeq: last,
			seqs,
			tokens,
			shape,
			rounds: groups
		});
		else dropped.push({
			startSeq: first,
			endSeq: last,
			seqs,
			shape,
			rounds: groups
		});
		start = -1;
		end = -1;
		groups = 0;
	};
	for (const round of rounds) {
		if (start >= 0 && hasAnchorBetween(cursor + 1, round.start)) flush();
		if (hasAnchorBetween(round.start, round.end)) {
			flush();
			cursor = round.end;
			continue;
		}
		if (start < 0) start = round.start;
		end = round.end;
		groups += 1;
		cursor = round.end;
	}
	flush();
	return {
		anchors,
		units,
		dropped
	};
}
//#endregion
//#region src/runtime/audit.ts
/** Stable prefix used to locate one JSON audit record in Harness runtime logs. */
const COMPRESSION_AUDIT_PREFIX = "context-compression audit ";
/**
* Encode one stable single-line audit message.
* @param record - content-free structured audit record.
* @returns the fixed prefix followed by one JSON object.
*/
function formatCompressionAudit(record) {
	return `${COMPRESSION_AUDIT_PREFIX}${JSON.stringify(record)}`;
}
/**
* Publish one audit message through the Harness logger.
* @param logger - current plugin logger.
* @param record - structured record committed by the caller.
*/
function emitCompressionAudit(logger, record) {
	try {
		logger.info(formatCompressionAudit(record));
	} catch {}
}
function sanitizeAuditMessage(error) {
	const collapsed = ((error instanceof Error ? error.message : String(error)).split(/\r?\n/u, 1)[0] ?? "").replace(/[\p{Cc}]/gu, " ").trim();
	return collapsed.length > 200 ? collapsed.slice(0, 200) : collapsed;
}
//#endregion
export { planTurnSpan as _, landTurnTail as a, resolveTurnTailMode as c, turnCardHead as d, passesRewriteGuard as f, resolveTrueSpan as g, publishTextOverSpan as h, planBreakpoints as i, turnTailExecutorActive as l, publishSettledCard as m, sanitizeAuditMessage as n, planAndPublishTurnTail as o, projectSurfaceEvent as p, BREAKPOINT_STUB_PREFIXES as r, planTurnTail as s, emitCompressionAudit as t, buildTurnTailCard as u, triageSpanBlocks as v };
