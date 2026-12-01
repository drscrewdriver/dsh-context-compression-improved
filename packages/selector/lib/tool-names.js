//#region src/runtime/tool-names.ts
/**
* Runtime tool names owned by this plugin, plus the code-mode calling-convention
* note. Every place that REGISTERS a tool and every place that JUDGES reachability
* or exemption must read the SAME constant. billion-context learned this the hard
* way (#3600 / #3884): a hard-coded omnibus / tool literal silently stopped
* matching after the host renamed its transport, which suppressed the whole
* compression surface without any error. Keeping one source prevents that class
* of silent split here.
*/
const RUNTIME_TOOL_NAMES = Object.freeze({
	RETRIEVE: "context_compression_retrieve",
	/** Shallow read preview: declaration skeleton over a type-classified view. */
	SHALLOW: "context_compression_shallow",
	/** Upgrade-discard pair primitive: drop one side of a shallow/full read pair. */
	DISCARD: "context_compression_discard",
	/** O(1) header probe recommending which shallow view fits a file. */
	PROBE: "context_compression_probe"
});
/**
* Calling-convention note appended to the retrieval tool description. In a
* standard (direct tool-call) preset the model calls the tool directly; when the
* harness folds tool use into an omnibus program (run_code / code_run) the same
* tool is reached through the program's SDK. Naming both keeps one static
* description correct on every preset, since CCI registers a single tool and
* cannot branch its description per preset.
*/
const PTC_BINDING_NOTE = `Call it directly as a tool when the environment allows direct tool calls; if this environment routes all tool use through a program (${Object.freeze(["run_code", "code_run"]).join(" / ")}), call it from inside that program via the tool SDK instead of emitting a standalone call.`;
//#endregion
export { RUNTIME_TOOL_NAMES as n, PTC_BINDING_NOTE as t };
