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
export { resolveFoldChannel as n, foldChannelReady as t };
