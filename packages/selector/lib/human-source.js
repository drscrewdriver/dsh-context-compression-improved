import { r as RUNTIME_TOOL_NAMES } from "./tool-names.js";
import { U as estimateTokens } from "./store.js";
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
function protectedUserSection(entries, baseChars, budgetOverride) {
	const budget = budgetOverride ?? protectedUserBudget(baseChars);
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
* @returns the card, or null when the turn must not be carded.
*/
function buildTurnTailCard(delta, narrativeText, semantics, sessionId, forward, protectedUserEntries) {
	const segments = compressSegments(delta);
	const semanticLines = semantics === void 0 ? [] : semanticBullets(semantics);
	if (!(delta.segments.length > 0 || delta.errorLines.length > 0 || semanticLines.length > 0)) return null;
	const span = cardSpan(delta);
	const pointerSeq = delta.segments.flatMap((segment) => segment.seqs).sort((a, b) => b - a)[0] ?? span.start;
	const pointer = sessionId === void 0 || span.start <= 0 ? "" : ` 需要逐字细节时：${RUNTIME_TOOL_NAMES.RETRIEVE}(ref="session://${sessionId}/event/${String(pointerSeq)}", query="…")`;
	const head = `${HEAD}。turn ${delta.turn}，区间 seq ${span.start}-${span.end}；原文已完整留存（本 turn）。${pointer}`;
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
//#endregion
//#region src/runtime/turn-tail/human-source.ts
/**
* Whether a `source` field marks a real user message.
* @param source - `event.source` or `message.source`.
* @returns true only for `{ kind: 'user', rpcId: <non-empty string> }`.
*/
function isHumanUserSource(source) {
	if (source === void 0 || source === null) return false;
	if (source.kind !== "user") return false;
	const rpcId = source.rpcId;
	return typeof rpcId === "string" && rpcId.length > 0;
}
//#endregion
export { cardSectionsOf as a, buildTurnTailCard as i, PROTECTED_USER_HEADING as n, protectedUserSection as o, PROTECTED_USER_MAX_CHARS as r, isHumanUserSource as t };
