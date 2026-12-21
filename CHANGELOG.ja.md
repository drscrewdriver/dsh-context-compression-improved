# 変更履歴（フォークの追加エントリー）

## [未リリース]

> 完全な履歴（アップストリーム 0.1.0 以前を含む）は [CHANGELOG.md](CHANGELOG.md) を参照。このファイルはフォークの追加エントリーのみを翻訳したものです。 · [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)
## 0.27.2 — 2026-12-21

- 孤児 `compaction/prune` マニフェストの根本原因を修正：マニフェストと置換を append 前にライブ surface へ解決（非連続部分集合は完全な連続区間へ拡大、端点が surface から離れていれば `stale-span` で書き込みゼロ拒否）。ホストの `assertReleasedV4Relationships` が拒否する孤児マニフェストによる履歴全体ロード失敗を防ぐ。

## 0.27.1 — 2026-12-20

- 「全量コンパクションの引き継ぎ」と「lean 相当層」を追加：ホストのグローバル圧縮トリガを引き継ぎ（既定バンド 350000 / 400000 / 保持 20000、`compactTakeover=false` は既定でオフ）、lean 層は比率 0.25 で早めに圧縮し、ツール面を削り、プロンプトをゼロ化します（`leanSurface='auto'` は節約プロファイルのみ）。新しい設定はすべて既定でオフ／挙動を変えない — **breaking なし**。


## 0.21.0-rc.2 - 2026-12-04（プレリリース）

> リリース記録：npm `dsh-context-compression-improved@0.21.0-rc.2`（dist-tag `rc`；`latest` は意図的に `0.20.0` のまま）· git タグ `v0.21.0-rc.2`。`0.21.0-rc.1` に対する修正のみのリリースです。正式版 `0.21.0` は、本 rc が実環境の長いセッションで 48 時間走り切ってから別途公開します。

**ターン末尾の沈殿設定がそもそも保存できず、`llm-first` はホストチャネルで「未設定」として拒否されていました**（報告：モードで「LLM 優先」を選ぶと「機械的」に戻る）。

### 修正

- **両方の設定アームが任意のパス指定書き込みを受け付けるようになりました。** レガシーのブリッジ scope と 0.1.7+ の configForms scope は、それぞれに `mutate` の複製を持っており、どちらも `presetOptions` 以外のヘッダーでは `false` を返すだけでした。沈殿のスイッチは兄弟キーを消さないようパス指定で書く方式に変わっていたため、`['sediment','enabled']` と `['sediment','mode']` は**サポートされるすべてのホスト世代**で空振りしていました。リビジョンは動かず、`writeAndConfirm` が `Context compression settings were not saved.` を投げ、コントロールは保存値に戻る、という挙動です。両複製は共有実装（`client/path-ops.ts`）に置き換え：任意深さのパスを辿り、下りながらオブジェクトを複製し、部分書き込みを残さず fail-closed します。`presetOptions` の挙動は一切変更なし。
- **ホストチャネルでの `llm-first` を「設定済みルート」として扱います。** `FoldRouter` は、そのティアの provider/model が空だと拒否していましたが、共有トランスポート（`SideChannel.resolveHostRoute`）はその場合まさにホストの現在のデフォルトモデルを解決します——推定器のコントロールが以前から提供していた「ホストモデルの再利用」です。準備完了の判定はモード単位に変更：`host` はティアのペアなしで可、`direct` は従来どおり base URL とモデルが必要。ダイジェストの aux チャネル（`digest/scheduler.ts`）も同じ過剰判定を引き継いでいたため揃え、空のホストティアは `aux:host-default` として記録します。
- **圧縮サマリー 1 件につき LLM ルート 1 本**。プロファイルが専用のフォールドルートを宣言していない場合、フォールド・ダイジェスト・ノイズ除去の各チャネルは**推定器チャネルを借用**します（`runtime/fold-route.ts`）。推定器で既に `local-35 / Qwen3.6-35B-A3B` を動かしているホストでは、`llm-first` を選べば機械カードに落ちず実際にナラティブが出ます。借用は**明示的な** `mode: 'llm-first'` でのみ発火し、導出された既定値では発火しないため、推定器だけ設定したプロファイルは引き続き一切消費しません。解決済みのビューは決して書き戻されないため、推定器が唯一のツマミのままです。 `tests/runtime/fold-route.spec.ts`（pruner の各分岐のソース形状ガードを含む）と `tests/settings-routing-labels.client.spec.ts` で固定します。
- **不具合が存在した層回りの回帰テスト**：`tests/sediment-mode-write.client.spec.ts` は実際の保存経路で両アームを駆動（モード、スイッチ、兄弟キーの保持、ホストが拒否した際の報告）し、共有のパス書き込み実装も検証。`tests/runtime/digest-ask-route.spec.ts` と `fold-router.spec.ts` の追加分 2 例でモード別のルート規則を固定しています。うち 4 例は `0.21.0-rc.1` に対して赤になります。

### 既知事項と変更なし

- **設定面は追加していません。** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` はデプロイ設定のまま、ルーティンググループも読み取り専用です——**専用**フォールドエンドポイント用のコントロールは引き続きありません。変わったのは、`llm-first` を動かすために専用エンドポイントが必須ではなくなった点で、推定器ルートがそれを兼任します。手で `sediment.foldMode` を書けば借用より優先されます。

## 0.21.0-rc.1 - 2026-12-04（プレリリース）

> リリース記録：npm `dsh-context-compression-improved@0.21.0-rc.1`（dist-tag `rc`；`latest` は意図的に `0.20.0` のまま）· git tag `v0.21.0-rc.1`。最終版 `0.21.0` は、rc が実ロングセッションで 48h 走ったあとに別途出荷する。

**圧縮がこれからのタスクを参照として読むようになり、さらに沈降の品質トレースログを追加**（プラン cci-forward-task-reference）。`dsh-progress-union` のライブボードを導入した環境では、圧縮は初めて「これから起きること」を読み取るようになり、「すでに起きたこと」だけを見る状態から抜け出す。

### 追加

- **前方リーダー** `runtime/forward/forward-plan.ts`：`readForwardPlan(ctx, sid)` は `progressAnchor` サービスを同期で読み取る（読み取り専用、`version === 1`、`board.enabled === true`）；`buildForwardPlan(anchor, handoff)` は `pending`（≤4）/ `nextSteps`（≤3）/ `files`（≤8）/ `promptText`（≤280 文字の 1 行、項目境界で切る）/ `cardLines`（≤4、重複除去）を返す。`sanitizePath` は 12 のインジェクション文字と、実アーカイブで観測された非ファイル形状 4 種をカバーする（プランが挙げたのは 10 で、実アーカイブにワイルドカード付きパスが混在していたため glob ペア `*` `?` を追加した）。
- **新しいカードセクション** `后续任务（参考，非新指令）:`（`FORWARD_HEADING`）——エラーブロックの後・意味ブロックの前に配置し、`retainedTokens` に算入する；`cardSectionsOf()` は実際に着地したセクション順をエクスポートする。
- **プロンプトスロット**：`SegmentDenoiser` に `upcoming(turn)` オプションを追加。`buildDenoisePrompt` の `Expected next (progress board, do not summarize):` セクションを経由してユーザー本文に届く。プルーナー側のメモは単体テスト可能な `createForwardPromptMemo` に置き換え、キーは `sessionId:turn`——1 ターンの全セグメントが 1 回のサービス読み取りと 1 個の同一ブロックを共有する。revision をキーにすると（revision は読み取り完了後にしか分からないので）読み取りをスキップできず、しかもターン途中で共有プロンプト前置部が揺れてしまう。`DENOISE_SYSTEM` と `DENOISE_PROMPT_VERSION`（依然 2）には手を入れていない。
- **エコーゲート** `echoesForeign(text, foreign, minShingle = 24)`：空白正規化の後に 24 文字シングルヒットが出たら、そのセグメントを `foreign-echo` とマークして即時に機械行へダウングレードする（リトライ無し）。
- **セグメント別トレース** `runtime/denoise/segment-trace.ts`：`segments-<sid>.jsonl`（上限 4000 行）は終端状態（`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`）ごとに 1 行を書き、カウントと長さだけを保持する。
- **品質リーダー** `runtime/sediment-quality.ts`：`summarizeQuality(sid, { turns })` は両ログを結合して `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio` を返す。
- **意思決定行の新フィールド**：`turntail-<sid>.jsonl` に `forward`（由来とカウント）と `cardSections` を追加、いずれも省略可能なので既存の行は今まで通りパースできる。

### 互換性とフォールバック

- `dsh-progress-union` が無い、`progressAnchor` が v1 ではない、ボードがオフ——いずれのケースでもカードとプロンプトは 0.20.0 とバイト単位で一致し、追加の観測は `forward.skipped` の列挙値 1 個だけ。
- **`handoff.objective` は意図的に使わない**：rev-172 のアーカイブで測定したところ、ゴール未設定時は最初の *done* 項目のタイトルへ退化する；それを期待事項として注入すると、この機能が排したい「未来を過去として書く」失敗そのものを捏造することになる。
- `prompt.ts` はこのプランでは編集不要（`upcoming` スロットは cci-segment-denoise が事前に用意していた）；`git diff --name-only` がそれを証明する。

### テスト

- 新規 `tests/runtime/forward/forward-plan.spec.ts`（29、ダーティ値形状は 2 つの実アーカイブからそのまま引用、マシンルート・プラグイン名・セッション ID は CONTRIBUTING 規則 5 に従い架空値へ置換）、`tests/runtime/turn-tail/forward-section.spec.ts`（6）、`tests/runtime/denoise/upcoming.spec.ts`（11）、`tests/runtime/denoise/segment-trace.spec.ts`（6）、`tests/runtime/sediment-quality.spec.ts`（5）。
- 100 ターン × 4 セグメントのセッションで測定したトレース量は、セグメント側 136 KiB / 400 行、ターン側 49 KiB / 100 行；上限まで積み上げた最悪ケースは約 1.36 MiB で、README にも明記した。
- 全ゲート：`pnpm typecheck`、`pnpm test`（127 ファイル、1219 テスト）、`pnpm lint`、`pnpm verify:release` いずれもグリーン；既存の turn-tail と validate のスナップショットは無変更。

## 0.20.0 - 2026-12-03

> リリース記録：npm `dsh-context-compression-improved@0.20.0`（dist-tag `latest`、`0.19.0` から昇格）· git tag `v0.20.0` · GitHub Release には **Latest** バッジが付与される。

**設定 IA の再設計 + ライト/ダークトークン + 意図要約チャネル退役 + 2 種の沈降モード**（プラン settings-ia-consolidation）。内容は承認済み `0.20.0-rc.2` ビルドで、**コード差分ゼロ**——純粋な昇格のみ。

### ハイライト

- **設定 IA**：ステータスヘッダー + セクション A（4/3/3）/ B しきい値スライダー 1 本（600 ms デバウンス、拒否時にロールバック）/ C 能力マトリクス 8 行 / D ルーティングとコスト / E 高度な設定、一次性の退役告知（`cci.intent-summary-retired.v1`）付き。
- **沈降モード**：`sediment.mode` = `mechanical`（既定、LLM 呼び出しゼロ）または `llm-first`（毎ターン fold ルートに依頼、失敗時はフォールバック）。D2 の解決順序：明示値が優先、次に `foldMode` 設定済みなら `llm-first`、それ以外は `mechanical`。ブレーカー `runtime/sediment-fold-breaker.ts`：連続 3 回失敗で 10 分間オープン、その後ハーフオープン・プローブ 1 回。
- **意図要約チャネル退役**：`intentSummary` キー、`/ctx-summary`、モニタの `intent` ブロック、プルーナーの fold パス、`runtime/tokenpilot/intent-*.ts` の 4 モジュールが 10 言語すべてから消えた。古いドキュメントは引き続きデコード可能——`intentSummary.enabled === true` は読み取り時に `sediment{enabled:true, mode:'llm-first'}` へマッピング、派生値であり書き戻しはしない、冪等。fold ルートが無い状態では `llm-first` は正直に mechanical へ退化し、ページにもその旨を表示する。
- **ライト/ダーク**：`client/` 面の全体をトークン化し、`tests/theme-tokens.client.spec.ts` でガードする。
- **挙動の修正**：空の fold 結果が `tier=fold` でナラティブ無しとして着地しなくなった（D3）；`sediment.enabled` / `sediment.mode` はパス指定で書き込むようになり、一方を保存してもう一方の `foldMode` やエンドポイントを消すことは無くなった（C1）。
- **リリースチャネル**：ホストごとの `dsh-*` ラインタグは CI で更新しなくなった——`engines.dsh` は単一のレンジ（`>=0.1.0-rc.2 <0.3.0-0`）で、1 回の公開が 0.1.x から 0.2.x までのホストをカバーする。

### テスト

- `tests/runtime/sediment-mode.spec.ts`（D2 デコード + 5 マスマトリクス + mechanical でのゼロ呼び出し）、`tests/runtime/sediment-fold-breaker.spec.ts`、`tests/settings-threshold.client.spec.tsx`、`tests/settings-capabilities.client.spec.tsx`、`tests/theme-tokens.client.spec.ts`；3 つの intent spec は削除し、そのアサーションは新契約側へ移した。

### 置き換え

- `0.20.0-rc.2`（タールボール内容は同一）と `0.20.0-rc.1`（2 つのリリースゲート lint 修正が着地する前に公開されたもの）。両 rc 節は履歴として下にそのまま残す。

## 0.20.0-rc.2 - 2026-12-03（プレリリース）

> リリース記録：npm `dsh-context-compression-improved@0.20.0-rc.2`（dist-tag `rc`；`latest` は意図的に `0.19.0` のまま）· git tag `v0.20.0-rc.2`。`0.20.0-rc.1` を置き換える——rc.1 は同じソースから、2 つのリリースゲート lint 修正が着地する前に公開されたものだが、rc.2 のタールボールはタグ付きコミットとバイト単位で一致している。最終版 `0.20.0` は受け入れ完了後に別途出荷 **(完了：上記 0.20.0 節に置き換え済み)**。rc 世代にキャッシュされたドキュメントからこの節を読んでいる場合、`latest` に関する記述は昇格前の状態を指している点に注意。

**設定の再設計（プラン A）+ ライト/ダークトークン + 意図要約チャネル退役 + 2 種の沈降モード**（プラン settings-ia-consolidation）。

### 破壊的変更

- **turn-tail の意図要約チャネルを全廃**：設定キー `intentSummary` とそのコントロール、`/ctx-summary`（エイリアス無し）、モニタの `intent` ブロック、プルーナーの `postflightIntentFoldPass` / `applyPendingIntentFold` とその 5 つの WeakMap、`runtime/tokenpilot/intent-*.ts` の 4 モジュール、監査レコード `intent-summary-outcome`、10 言語すべての `intentSummary.*` ロケールキー。
- **自動マイグレーション**：依然 `intentSummary.enabled === true` を持つドキュメントは `sediment{enabled:true, mode:'llm-first'}` としてデコードされる；`sediment.enabled` / `sediment.mode` を明示しているドキュメントは移行しない。派生値であり書き戻しはせず、冪等。`intentSummary` は許容かつ無視するので古いドキュメントはデコード可能のまま残る。
- **マイグレーションはエンドポイントをコピーしない**：要約は `estimatorMode` を使い、沈降ナラティブは `foldMode` を使う；fold ルートが無い状態では `llm-first` は正直に mechanical へ退化（呼び出しゼロ）し、ページには「llm-first · route pending → group D」と表示される。

### 追加

- **`sediment.mode`**：`mechanical`（既定、LLM 無し）/ `llm-first`（毎ターンまず LLM に依頼、失敗時はフォールバック）。D2 の既定値：明示値が優先、次に `foldMode` 設定済みなら `llm-first`、それ以外は `mechanical`。
- **ブレーカー** `runtime/sediment-fold-breaker.ts`：連続 3 回失敗で 10 分間オープン、その後ハーフオープン・プローブ 1 回。
- **新しい `onSkip` 理由**：`llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`。
- **設定 IA**：ステータスヘッダー + A（4/3/3）+ B スライダー 1 本（600 ms デバウンス、ロールバック）+ C 8 行マトリクス + D ルーティングとコスト + E 高度な設定；一次性の退役告知（localStorage の `cci.intent-summary-retired.v1`）。
- **ライト/ダーク**：`client/` 面の全体をトークン化し、`tests/theme-tokens.client.spec.ts` でガードする。

### 修正

- **D3**：空の fold 結果は `tier=fold` でナラティブ無しとして着地しなくなった——`foldText` が非空の場合のみ fold 段階に入る。
- **C1**：`sediment.enabled` / `sediment.mode` はセクション全体を置換して foldMode/エンドポイントを消すのではなく、パス指定（`['sediment','enabled']` / `['sediment','mode']`）で書き込む。

### 削除

- 死んだモジュール `runtime/presets.ts`、`update-checker.ts`、`watchlist.ts`、`conflict-detect.ts`、`client/CutTimeline.tsx`、`client/FieldTooltip.tsx`。

### テスト

- 新規 `tests/runtime/sediment-mode.spec.ts`（D2 デコード + 5 マスマトリクス + mechanical でのゼロ呼び出し）、`tests/runtime/sediment-fold-breaker.spec.ts`、`tests/settings-threshold.client.spec.tsx`、`tests/settings-capabilities.client.spec.tsx`、`tests/theme-tokens.client.spec.ts`；3 つの intent spec は削除し、そのアサーションは新契約側へ移した。

## 0.19.0 - 2026-12-02

**ターン末尾の沈降は自然に終了したターンでのみ走る**（プラン `cci-sediment-natural-turn-gate`）。

### 修正

- **未完了ターンが沈降されていた。** `sedimentTurnEnd()` は末尾から逆方向に最後の `turn/end` を探し、`data.turn` を取って `data.reason` を落としていた；手で止めたターン、dsh-input-traffic / session-guard で強制停止されたターン（いずれも `aborted(user)` を記録）、`error` / `max-tokens` / `interrupted` / `forked` / `blocked` で閉じたターンまで、ターンカードへ要約されターン横断ノイズがフォールドされていた——次のステップがまだ必要としているコンテキストを圧縮で捨てていたことになる。直近 14 セッションで測定すると `completed` 98、`aborted(user)` 17、`error` 1、`interrupted` 1、`aborted(disposed)` 1——およそ 6 ターンに 1 ターンは、完了せずに沈降されていた。

### 変更

- **入口ゲート**：`turn/end.reason.kind !== 'completed'` のとき、`sedimentTurnEnd()` は `activePolicy`、計測、プロジェクション、ノイズスキャンの**前**で return する——両エグゼクタ（A ターンカード、B ターン横断ノイズフォールド）まとめてスキップし、表面への書き込みゼロ、末尾テキストは無変更、ターン毎ダイジェストのキューにも入れない。判定は純述語 `isNaturallyEndedTurnEnd()`；reason が欠落または未知なら非自然とみなす（fail-closed：誤った沈降 1 件のコストは、見逃し 1 件より高い）。
- **観測可能**：スキップしても意思決定インデックス行は 1 行追加され、`reason='non-completed-turn'` と省略可能な `turnEndReason`（`aborted(user)` / `aborted(disposed)` / `error` / …）を保持するので、パネルと `/turn-tail` ルートは「このターンは何もしなかったのはなぜか」に答えられる。
- **ドリフトゼロ**：`completed` 経路は以前とバイト単位で一致；`sediment.enabled=false` でもシームは圧縮仕事を一切しない（観測行が 1 行増えるだけ、既存の mode-off レコードと同じオーダー）。

### テスト

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts`——理由マトリクス（completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + 欠落/未知 reason）、実 Session を使ったシーム上の表面書き込みゼロのアサーション、completed ターンでのドリフトゼロのアサーション。
- ゲート：`pnpm test -- --project runtime` 120 ファイル / 1188 件成功；`pnpm typecheck` グリーン；触れたファイルで eslint クリーン。

## 0.18.3 - 2026-12-02

ターン末尾統計修正（プラン `cci-turn-tail-stats-fix`）を載せた最初の安定リリース。実際の公開面である `packages/selector` から出荷した。

- npm 上の `0.18.0` は rc.1 状態から切断したもの——この修正を**含まない** denoise 作業のビルドで、その理由から `npm deprecate` 済み。
- `0.18.1` は誤ってリポジトリ**ルート**から公開された：412 ファイル / 6.2 MB、ルートレベルの `dsh.plugin.json` が無いので、このバージョンをインストールしてもロードされない。0.18.3 を推すため `npm deprecate` 済み。
- レジストリは公開を非同期で確定させるようになった（`PUT` → `202`、「being processed」、数分かかる）。`0.18.2` がまだ保留中に同一バージョンへの 2 回目の公開が拒否された（`E409 … previously staged version`）ため、内容は同じまま `0.18.3` としてリリースを再切断した；`0.18.2` は数分後に結局着地したので、`0.18.3` を推すため `npm deprecate` 済み。

ターン末尾の統計修正（プラン `cci-turn-tail-stats-fix`）：seq レゾルバ、台帳ゲート、パネルカウンタ。カードテキスト、圧縮率、denoise の挙動は一切変わらない。

### 修正

- **`eventBySeq()` が seq ではなく配列インデックスで解決していた。** 宣言文は「常に seq で解決する」と言っているのに、本体は `events[Number(seq)]` を返していた。実スナップショットでは seq の無いセッションヘッダーがインデックス 0 に置かれるため、あらゆる検索が 1 ずれていた（1,793 イベントの実セッションで検証：seq 19 → `events[19]` は期待の `assistant/message` ではなく `session/title-llm-request`）。現在は `events[seq].seq === seq`（密な形状、従来動作のまま）なら配列インデックスの高速経路を保ち、ずれた形状では seq キーに対する二分探索へフォールバック、最終的には線形スキャンに落ちる。すべての呼び出し側——既存 4 箇所に加え `pruner.ts` 内の剥き出しの `events[seq]` 4 箇所（修正前ファイルの 1024 / 1428 / 3074 / 3089 / 3257 行）——が正しく解決するようになった。
- **沈降の節約量が一度も計上されていなかった。** `onLanded` は `recordSaving()` を `if (originalText !== '')` で包んでいたが、`savings.ts` において `originalText` は省略可能なリコール・ペアリング用キーであって前提条件ではない。上記 off-by-one と相まって（ずれた検索は `request/header` / `session/*` などテキストの無いイベントに着地することが多かった）このゲートは永久に偽：**85 件の着地 / 1,336,390 tok が `stats.sqlite` の外に残っていた**（`component='sediment'` の行は 0）。両方の着地経路（turn-tail の大刈り、ナラティブ・オーケストレータ）は、いまや単一のシーム `runtime/sediment-ledger.ts` 経由で無条件に計上する；ペアリングハッシュはテキストが解決できた場合に今まで通り登録する。履歴のバックフィルは意図的行わない——cuts ファイルが真実のソースであり続ける。
- **パネルの「沉降刀数」がホスト再起動ごとにゼロへ戻っていた。** `sedimentCuts` は中身空で初期化されるプロセスローカル `Map` だった。現在は初回読み取り時に `countSedimentCuts()`（`cuts-<sid>.jsonl` の沈降行数）でシードし、着地ごとにインクリメントを続けるので、パネルはディスクと一致する（以前は再起動後、ディスク上の 2 に対して 1 と表示していた）。

### 削除

- `~/.dsh/storages/dsh-context-compression/_cards.json` — `packages/` にも `scripts/` にも書き手も読み手も無い。同じ位置にタイムスタンプ付きバックアップを残してある。

### テスト

- `tests/runtime/session-events.spec.ts`——実はずれた形状（seq の無いヘッダー）、密な形状、number/bigint/`{ valueOf }` 入力、欠落/負値/NaN のミスヒット。
- `tests/runtime/sediment-ledger.spec.ts`——原文が空・欠落でも計上される；解決済みテキストではリコールのペアリングが登録される；2 回の着地は累積する。
- `tests/runtime/cut-index.spec.ts`——`countSedimentCuts()` は沈降のみ数える、ファイル欠落時は 0、不正行はスキップ。

### バージョン史補記

- `v0.18.1` / `v0.18.2` は当時手作業で npm へ公開したため git tag が付いていなかった。今回 tag と GitHub release を補完する（それぞれ 0.18.1 切断コミットの `8abcff8`、0.18.2 切断コミットの `821b493` を指す）。3 つの履歴バージョン（0.18.0 / 0.18.1 / 0.18.2）における npm 上の deprecation 文言はすべて **0.18.3** を指すよう統一した。バージョン痕跡の補完のみで、再リリースも中身の変更も行っていない。

## 0.18.0-rc.2 - 2026-12-02（プレリリース）

機械的なターンカードの上のセマンティック denoise（プラン `cci-segment-denoise`）、オプトインで既定はオフ。

### 修正

- **PTC 除外ゲートが間違ったスイッチに紐付いていた。** `ptcAgingBlocked()` は `sediment.enabled === true` でない限り最初に return していたが、`sedimentTurnEnd` はもはやそのスイッチでゲートしていない——モード選択は `resolveTurnTailMode` へ移った。`sediment.enabled=false` + `tailTrim.enabled=true` のとき、エグゼクタは走っているのに盲人プローブ（blindness probe）は不活発のままなので、エイジング判定は PTC セッションを手探りで刈っていた。ゲートは `turnTailExecutorActive()`（`turn-tail/decide.ts` の純関数 1 個）になり、圧力パスが使っているのと同じ式を共有する。
- **PTC 判定メモがイベント数だけをキーにしていた。** 実行中セッションでスイッチを切り替えてもプロファイルを差し替えても古い判定を読み続けていた。キーは現在 `{events, mode, readState}` を運ぶ。
- **`run_code` / `code_run` のカードがラベル代わりにスクリプト前置部を印字していた。** `argumentField(argsJson, ['command','cmd','script','code'])` は omnibus ランナーでは常に `code` しか見つけられず、そのため各カードは `const fs = await import('node:fs');` を表示していた（サンプリングした 5 枚のカードで 67/67、61/61、68/68、54/54、69/69 を測定）；当の呼び出し自身の `description`（867/867 件に存在し、カード内で一意）は一度も読まれていなかった。ラベルはいま `description` → `command`/`cmd` → `script` → `code` の非定型行、の順に解決し、本体が前置文だけなら行そのものを省略する。
- **`EXEC_TOOLS` が omnibus リストからドリフトしていた**（`run_code` はあるが `code_run` が無い）。両者とも `tool-names.ts` の `CODE_MODE_OMNIBUS_TOOL_NAMES` を読むようにし、exec 分類器・PTC 検出器・リトリーバルガイダンスがホストのリネームで分裂しないようにした。

### 追加

- ターンカード上の**セマンティクスセクション**（`语义要点（LLM）:`）、純粋に追加のみ：エラーは引き続き先頭・逐語、段階オフならカードのテキストは機械版とバイト単位で一致。
- `runtime/denoise/segment.ts`——アトミック単位の境界で 1 ターンを切る（ツール呼び出しは結果から絶対に分離しない）、過大単位は括弧/インデント深さで**行単位**に分割（重複ウィンドウ無し、JSON オブジェクトやスタックの途中で切らない）、逐語保持必須の `literal` トークン（パス、コマンド、エラー行、exit code、seq ポインタ）を、モデルへ渡す `body` と分離する。
- `runtime/denoise/prompt.ts`——v2 の 2 セクション契約（`【事实】` は逐語 8 行まで、`【结论】` は 3 行まで、`- （无）` を許容）。リテラルリストは**セグメント単位**で、ターン全体では作らない。
- `runtime/denoise/validate.ts`——決定論的チェック：両セクションが存在し**かつ**全リテラルトークンが逐語。ミスヒット時は**当該セグメントのみ**機械式ルール行へダウングレード；カードはパスもエラー文字列も絶対に失わない。
- `runtime/denoise/incremental.ts`——`SegmentDenoiser`：durable な `tool/result` ごとにディスパッチ、並行度上限、セグメントキーで重複排除、セグメント単位の不変キャッシュ、**残余セグメント**だけを待つ `awaitTurn(turn, budgetMs)`、セッション dispose で中断。
- `runtime/denoise/hook.ts`、`runtime/denoise/config.ts`——`session/event` シームとノブ畳み込み（clamp + 「有効化には fold エンドポイントの設定が必要」）。
- `DigestStore.putImmutable()`——追記専用ストレージ：同一キーはスキップしてカウントするだけで、絶対に書き換えない（summary-of-summary 無し、マージコストは履歴長に対して線形のまま）。
- `planTurnTail()` / `landTurnTail()`——plan/land 分割；`planAndPublishTurnTail()` は同期ラッパとして残すので、オフスイッチ経路も既存テストも無変更。
- 意思決定レコードに省略可能な `semanticMs` / `waitedMs` / `failedSegments` を追加（古い行は引き続きパース可能）。
- `scripts/denoise-latency.mjs`——prefill（TTFT、`max_tokens=1`）と decode のプローブを分離、p50/p95 を JSON へ、派生量 `denoiseTailWaitMs = max(1500, 2×p95)`。
- `scripts/turntail-replay.mjs` に `--with-semantics`（ask をモックし、カードが依然縮むこと・エラーは逐語であること・`waitedMs ≤ tailWaitMs + 150` をアサート）と `--assert-immutable`（あるターンのモデル入力は決して以前のターンのテキストを含まない）を追加。

### 設定（`sediment` 名前空間、既定はすべて off/neutral）

| キー | 既定 | 意味 |
| --- | --- | --- |
| `denoiseEnabled` | `false` | マスタスイッチ；`foldMode` がエンドポイントを指していることも要求する |
| `denoiseTailWaitMs` | `2500` | `turn/end` が**残余セグメント**を待つ予算（0–5000） |
| `denoiseConcurrency` | `2` | in-flight 呼び出しの上限（1–4） |
| `denoiseMaxSegmentsPerTurn` | `12` | ターンあたりディスパッチ上限（1–16） |
| `denoiseProviderKind` | `'aux'` | `aux` = fold エンドポイント、`main` = セッションモデル |
| `denoiseChunkTokens` | `8000` | セグメントあたりのマテリアル予算（1000–16000） |
| `denoiseMaxChunks` | `4` | ターンあたりのチャンク上限（1–8） |
| `denoiseReasoningTokens` | `2000` | マテリアル中に確保する推論予算（0–8000） |

## 0.18.0-rc.1 - 2026-12-01（プレリリース）

### このプレリリースで修正

- **Harness 0.2.x では turn-tail カードが一度も着地していなかった。** `Session.append()` は `session/event` 観測者からの再入 append を拒否する（`session append cannot reenter while another append is being published`）のに、sediment/turn-tail エグゼクタは `turn/end` 観測者から同期的に manifest + 置換を公開していた。実セッションでは `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` が 2 回記録され、そのたびに 57,075 → 3,234 トークン（95%）のカードを落としていた。
- 修正は順序であって方針ではない：`src/runtime/append-defer.ts` は公開を次のマイクロタスクへ延期する（ホストが `appending` フラグをクリアしたあと、次のステップが履歴を導出する前）。両方の観測者側書込みシームをカバー——`turn/end`（ノイズフォールド + ターンカード）と `compaction/end`（要約ロケータの書き換え）。セッションあたり 1 個の遅延タスク、エラーは既存の fail-open sink へ回す。
- `tests/runtime/append-defer.spec.ts` がカバー：まずホスト側のガードを再現し、そのあと着地順序・キー 1 個につき 1 タスク規則・エラー sink をロックする。

ターン毎ダイジェスト → コンパクション時の組み立て（プラン `turntail-compaction-takeover`）、オプトインで既定はオフ。

### 追加

- 新しいエンジンエントリ `dsh-context-compression-improved/compaction`：`summarize` **のみ**を上書き、replay/durable-marker/locking/pricing/shrink は `@deepseek-ai/dsh-compaction-basic` から継承。オーバーレイ行の `name` がこれへ切り替わるのは `digestEnabled` が true の間だけ；無効時の行はバイト単位で不変。
- バックグラウンドのターン毎ダイジェスト：取り込み → denoise（ノイズはマスク、エラーは逐語）→ ペア安全なチャンク化 → 上限付き補助呼び出し → `Message.id` 集合をキーにした durable な JSONL キャッシュ。`turn/end` のあと発火、深さ 1 のキュー、セッション dispose で中断。
- コンパクション時の組み立て：カバレッジゲート（`digestCoverageMin`）、既存コンパクションチェックポイントの逐語スルーパス、逐語エラー末尾、より大きな要約を提出する代わりに Host summarizer へフォールバックする縮小ガード。
- コマンド `/ctx-compact [dry|now|auto|status]` と `/ctx-digest [status|run [n]|pause|resume|clear]`（`commands` レジストリを持たないホストでは黙って不在）。
- 6 個の永続 `sediment` キー、いずれも既定は neutral：`digestEnabled`、`digestProviderKind`、`digestChunkMaxTokens`、`digestConcurrency`、`digestCoverageMin`、`digestBudgetMs`。

### 補足

- 返された組み立て要約は意図的に**未マーク**（`llmStreamCall` 無し）：組み立てはゼロ回または数回のモデル呼び出しを行い得る。
- `/ctx-compact dry` は書き込みゼロ；`/ctx-compact now` はキャッシュをバイパスするが、既存チェックポイントがあれば逐語コピーは行う。

## 0.17.1 - 2026-12-01

- **パッケージング修正**：0.17.0 は `files` ホワイトリストに `lib/**/*.css` を追加していたが、これは `scripts/verify-release.mjs` の不変条件「selector は別配信の CSS アセットに依存してはならない」に違反し（CI はまさにこのゲートで失敗）、未使用のスタイルシートを同梱する結果になっていた（スタイルは `lib/client.js` にインライン済み）。ホワイトリストは差し戻し——公開面は 38 ファイル / 13.7 MB へ戻った。
- 0.17.0 は npm 上に残す（挙動は同一、害の無い `style.css` 1 個ぶんだけ余計）；0.17.1 を推すため `npm deprecate` 済み。

## 0.17.0 - 2026-12-01

0.16.0 出荷直後の turn-tail 強化：実コーパスのリプレイ（`scripts/turntail-replay.mjs`）が 4 件の欠陥を発見し、トリガーゲートを既定経路から外した——450k は**ホスト全体**のコンパクションの領域であって、ターン末尾圧縮のものではない。

### 修正（実コーパス再生で判明した分）

- **推論モデルでカードが一枚も出ない**：`hasRichSurfaceBlocks` は `reasoning`/`thinking` ブロックを rich content（画像クラス）として扱っていたため、すべてのカードが `rich-blocks` で fail open になっていた。実ローカルセッション 577 件の assistant メッセージのうち 521 件が reasoning ブロックを帯びている——このままではこの機能はそのセッションで一枚もカードを着地できない。reasoning は**中立ブロック**（rich でもなく、カードの assistant 行の一部でもない）に変更。
- **ホストは置換範囲を位置で解決する**：`surfaceOp.replace` の範囲は `indexOf(start)..indexOf(end)` で解決され、`sourceEventSeqs` はその位置スライス内の**すべて**のノードを引用しなければならない。置換マーカーは自分が置いたものの位置を継承するので、ノード列は数値的に昇順にならない；従来数値範囲で張っていた span は挿入済みの user/messages や既存マーカーを取りこぼし、ホストはカードを拒否した。エグゼクタはフォールド後のサーフェス位置テーブルを維持し、カードもノイズのスタブもすべて位置スライスとして公開する。
- **A1b が自分自身を毒していた**：`isMidTurnForcedCompaction` は turn タグの**無い**イベントを「このターンのイベント」として数えていたため、前回のカットで書かれた `compaction/prune` manifest が次回ターンのマーカーにヒット；以後すべてのターンが yield してノイズフォールドが止まった。現在は `data.turn === turn` のイベントだけを数える。

### 変更

- **既定でゲート無し**：turn-tail 圧縮は**すべての** `turn/end` で走る——ターン番号やコンテキストウィンドウサイズに依存しない（2026-12-01 にユーザーによりセマンティクス修正；spec A4 更新）。`floorFraction`/`floorCapTokens` は**任意の**ブレーキ（既定 0 = オフ）に降格；`intent-gate` の 0.45 → 0.8 移動は残り、ナラティブチャネルのコストを調整する。
- **トリガー下限は死んだ設定だった**：両キーは parse も schema 検証もドキュメント化もされていたが、エグゼクタは一度もゲートへ渡していなかった。単一のレゾルバ（`resolveTurnTailFloor`）がゲートと意思決定レコードの両方に供給する。

### 追加

- `scripts/turntail-replay.mjs`：実セッションログのオフラインリプレイ（マルチフレーム zstd 復号 + ホスト自身の `foldSurface` でターンごとにサーフェスを検証）、3 不変条件つき（span が実際にサーフェスから出る / ノイズ保持上限 / エラー行は逐語）；違反があれば exit 1、`--freeze` は sha256 manifest でコーパスをスナップショットする。実 22 ターンセッションで測定：20 枚のカード、234.0k トークン節約。
- 意思決定レコードは `floor` / `liveTokens` / `contextWindow` を運ぶようになり、`below-floor` 行は自分を抑えた数値を明確に名指しする。

## 0.16.0 - 2026-12-01

- feat(turn-tail)：ターン末尾圧縮を着地（プラン turntail-fix）。新規 `runtime/turn-tail/`（3 種の冗長則による差分抽出、ターン横断ノイズの前処理、セグメント圧縮、カード組み立て、ゲート/モード判定、単一エグゼクタ `planAndPublishTurnTail`）＋ `runtime/turntail-index.ts`。すべての `turn/end` で、そのターンの assistant/tool イベントを 1 枚の `CCI turn 尾卡` に置換：まず逐語のエラー行（`linePool` 系統 + 非ゼロ exit code）、次に read/write/exec/assistant セグメント、最後に冗長さの脚注。公開は実証済みの `compaction/prune` + `surfaceOp: replace` トランザクションを新しめの `publishTextOverSpan`/`publishNoiseStub` 経由で再利用する。
- feat(noise)：progress-union の_past_ プロトコリリマインダーは、past reads と**同じ**前処理ステップでノイズとしてフォールド（1 件 883 文字 / 約 347 tok；あるセッションは同時に 7 件を抱えていた）。フォールドは 450k ゲートにも 3 つのスイッチにも依存せず**すべての** `turn/end` で走り（spec B6）、直近 1 件は保持、原本は seq でリトリーバル可能なまま残す。progress-union 自体には触れない。
- feat(gate)：`floor = min(0.8 × contextWindow, 450_000)`；ウィンドウ不明なら fail closed；前着地からの増加は 50k を超える必要がある。`INTENT_GATE_FLOOR_FRACTION` は同じ 450k 上限で 0.45 → 0.8 へ移動。
- feat(config)：新しい `sediment` キー 5 個（`tailRoundsKept` 0-3 既定 0、`floorFraction` 0.8、`floorCapTokens` 450000、`noiseProgressNotice` true、`noiseKeepRecentNotices` 1）、厳格 parse。
- feat(observability)：`GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` は直近の意思決定（スキップ理由含む）を返し、`turntail-<session>.jsonl` へ永続化する。
- change(tail-trim)：`landOldestTailTrimGroup` は tail-trim が**選択済みモード**のときのみ走るように；`sedimentTurnEnd` は `sediment.enabled === false` で早期 return しなくなった——ノイズフォールドは走る必要がある。

## 0.15.8 - 2026-11-25

- fix(ci)：lint ゲートは再びグリーン、リリースワークフローがようやく走るようになった。815b870 以来 12 件のエラーが `pnpm lint` を失敗させ、`.github/workflows/release.yml` の gate ステップをブロックしていた：`client/settings-section.tsx` に 2 件（死んだ `= false` イニシャライザと空 `catch`）、`src/pruner.ts` に未使用 import 3 件（`isInjectedMessage`、`effectiveMinReclaim`、`DisclosurePolicy`）、`tests/runtime/source-kind-audit.spec.ts` に `no-explicit-any` キャスト 5 件。挙動は無変更：`ok` フラグは初期化子なしで宣言するだけ（全経路で代入される）、空 `catch` は理由をコメントで保持、テストはキャストで型を捨てる代わりに型付きの `message.source` を読む。
- fix(runtime)：`registerCutsRoute` と `cut-index.ts` は `require()` ではなく静的 import でロードする。循環依存があると主張していたコメントは陳腐化していた——`cut-index.ts` が import するのは `node:fs` と `node:path` のみ——そして `writeFileSync` は切り捨て時に遅延ロードするのではなく既存の `node:fs` import 一覧に載せる。
- feat(ci)：`scripts/release-notes.mjs` を追加（標準的単一パッケージリポジトリが出荷しているのと同じゼロ依存ジェネレータ）。リリースワークフローのステップ ⑧ は以前からこれを呼んでいたため、このファイルが無いと CI 駆動の初回公開は registry 書き込みの**後に**失敗するところだった。ソース優先度は `RELEASE-NOTES-v<ver>.md` > `CHANGELOG.md` の該当節 > タグコミットメッセージ；本文 80 文字未満または stub マーカーにマッチするものは拒否する。
- fix(ci)：リリースワークフローはリポジトリルートではなく `packages/selector` から pack/publish するようになった。ルートマニフェストは同じ `name` を持つ——これは git インストール面で、`dsh.bundle.patch` は `packages/selector` を指すが——`files` フィールドが無いので、ルートで `npm publish` すると `.agents/plans/` や `.github/` を含めて 349 ファイル / 18 MB を同梱することになり、ルートレベルに `dsh.plugin.json` が無いためインストール済みプラグインはロードされない。公開面は `packages/selector`（38 ファイル / 13.7 MB）。ルートは意図的に non-private のまま——`dsh install https://github.com/...` を動かしておくため。

## 0.15.7 - 2026-11-25

- fix(bundle)：`registerCutsRoute` に重複ルートガードを導入（issue #11）。`cordis.patch.yml` は本パッケージを 2 行にマウントするので、`apply()` は同一 `webServer` に対して 2 回走る；2 回目のマウントは `/endpoint/dsh-context-compression-improved/cuts` で衝突し `webserver: duplicate exact route` を投げ、`apply()` の再スローする catch がこれを失敗行・インストール巻き戻し・設定カード読み取り専用に落としていた。他の 5 ルート群はすでに `isDuplicateRouteError` を持っていて、cuts だけが持っていなかった。修正は兄弟に倣う：単一の登録ガード、direct/inject の二系統チャネル、重複は成功扱い、`ctx.effect` で破棄、重複以外の失敗は warn へ降格——1 本のマウント不能ルートが行全体を道連れにしないように。

## 0.12.1 - 2026-11-25

- feat(guide)：ガイドに第 4 ステップ「圧縮とフォールドをローカル直結エンドポイントへ」（zh + en）を追加——推定器チャネルで「OpenAI 互換エンドポイントへ直結」+ エンドポイントアドレス（/v1）+ 小型モデル（このセクションは「TokenPilot ヒューリスティックモード」でのみ提供）；ターン末尾フォールドの 2 層エンドポイント（スループット重視档 ≤2K / 安定档 2~8K）は `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*` で走る。ホストモデルに留めると圧縮と対話が provider/model を共有し、毎ターンの刈り取りが対話トークンを消費してしまう。前 3 ステップの本文は一切変更していない。
- feat(guide)：「ガイドを再び見る」の入口を設定ページの最下部からタイトルと説明の下・ヒントの上へ移動し、常時レンダリングに変更（以前は折りたたんだ後だけ表示されていた）。スキップマーカと 10 言語の外殻セマンティクスは不変（`dsh.guide.context-compression.skipped`）。

## 0.12.0 - 2026-11-24

- feat(guide)：初回利用ガイド（3 ステップ）——設定ページ上部の 3 ステップチュートリアル：圧縮段階（バランス / 節約 / PTC。コードスケルトン、ターン末尾沈降、ターン末意図要約は直交スイッチで、Auto Compact の水位のみ段階に連動）、初回凍結戦略（セッションがランタイムに初めて観測された時点で凍結、現セッションが無反応でも保存失敗ではない；沈降は元メッセージを対話ビューから撤去するが、カード内の連番で回収できる）、モニタ数値（フローティングパネルの純節約 / 総節約 / 負節約 / キャッシュヒット率 / コスト見積り；設定ページの「節約統計(本プロセス)」は最初の刈り取り前は空）。ページ下部に常時再オープンへの入口。
- feat(guide)：ガイドの外殻は 10 言語（zh·en·ja·ko·fr·de·it·ru·es·pt）を同梱。`<html lang>` で語を選び、判別不能なら en へフォールバック；ステップ本文は zh/en で、他言語は en へフォールバックして空白を残さない。Skip も「はじめる」も、いずれも `dsh.guide.context-compression.skipped` を書く——一度閲覧後は自動で再表示されず、スキップしても下部から再び開ける。
- ガイド本体 `packages/selector/src/client/guide.tsx` は `mine-dsh-plugins/_tools/guide-kit/guide.tsx` の生成コピー（冒頭に手編集禁止バナー）で、9 個の自社プラグインが同一のインタラクションを共有；スタイル注入とストレージアクセスはすべて機能検出 + try/catch 経由。
- 総数：899 tests / 899 pass / 1 skipped。

## 0.11.4

- i18n：Portuguese (pt-BR) ロケールを追加——ランタイム辞書（セレクタの言語一覧に `Português (Brasil)`）、10 言語分の `locale/*.json` パッケージメタデータ、README/CHANGELOG のミラーと双方向ナビリンク。

## 0.11.3

- 多言語登録の警告ノイズを修正：`addLanguage` / `register` が重複登録にヒットしたときは良性のスキップとして扱う（media-lens と同じ）。
- サーバー側の型エラーを修正：`candidates[0]` は `noUncheckedIndexedAccess` 下で `string | undefined` となるため、`as const` タプルへ変更。

## 0.11.2

- ターミナル面（dsh-tui / デスクトップのコマンドパレットとは同源）：圧縮設定の読み取り専用ビュー（status）。

## 0.11.0 - 2026-11-07

- sediment：ターン末尾の沈降（既定 OFF、`sediment.enabled` ゲート）——ターン単位のアトミック置換を 3 ガード付きで（reason=completed のみ / 要約品質の段階付け：closing ≥ floor → closing、でなければ fold-model、さらにダメなら機械のみ / 末尾ラウンドは常に保持）、行レベル保護プール（signals.ts、サイズ 0.4% でエラー行リコール 100%）、大きな read とファイル書き込みに対するマスク行（manifest 優先、スケルトンガター）、書き換えコストガード（節約 ≥ 末尾書き換え × ratio；コミュニティ由来の 1:15 再払い防御）、公開前の短縮証明、`publishSettledCard()` は generation-gate 付き tail-trim 公開面を再利用。PTC 対応のエイジング短絡（omnibus ランナー登録済み + 直接書き込み系統が未観測 ⇒ rule ベースの superseded エイジング無効化、sediment オンの間のみ）、K=5 の負帰還ループで conservative モードへ締める（書き換えガード ≥5x、fresh-large のみカット）。Fold チャネル（fold-router.ts）：段階付き LAN エンドポイント ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K は拒否、キュー深度 1、リトライ 0、max_tokens 400；観測行 `context-compression sediment fold (…): tier=… ok=… latencyMs=…` は scripts/sediment-latency-report.mjs（p50/p95/p99）が消費。着地は実 durable イベントエンベロープに対して固定（tests/runtime/sediment-real-shapes.spec.ts）。
- shallow：upgrade-discard ペア・プリミティブ——`type(path)` の O(1) ヘッドサンプル選択（≤2KB、5 形状分類）、分割チェックポイントつき `skeleton`（path/coverage/ref/構造フィンガープリント、絶対に discard 不可）+ 本文、方向非対称なカバレッジガードつき `discard(ref)`（fully-read ⊇ skeleton coverage ⇒ 拒否）、full read 時の兄弟ペア フッター、retrieve-as-undo；モデル起点の discard は `component: shallow-discard` で別建て計上し、帰還ループが誤カウントしないようにする。
- ui：設定行（codeSkeleton と同じセクション、9 ロケール）、モニタの sediment ブロック（cuts / conservative 理由）、サーフェス可視削除に対するパネル開示テキスト；docs/shallow-teaching-preset-template.md にティーチング preset テンプレート（preset レベル、非 PTC preset では注入ゼロ）。
- gates：ルートの engines/peers をレンジ形状（`>=0.1.1-rc.2 <0.3.0`）へ移行、verify-release にもレンジ形状チェックを追加；package-contract spec は scripts/hosts.mjs を単一ソース化；レンジ形状 engines はホスト 0.2.1-rc.5 の実インストールで受理される——同じ環境では 15+ の enum 形状プラグインがスキップされている。

## 0.10.2 - 2026-10-28

- fab：モニタのフローティングボール位置永続化をビューポート割合（{fx,fy}、小数 4 桁）へ切替——再起動 / 最大化 / 解像度変更時に角追従を約束、絶対ピクセルモデルを置き換える（resize-clamp が画面内に押し留めていたため *見かけ上* 動いていたに過ぎなかった）。旧 {x,y} アーカイブは読み込み時に正規化（マイグレーションゼロ）。純レイアウトモジュール `src/client/fab-pos.ts` は dsh-browser-cdp のものとバイト単位で一致（両側同期の規律）；fab-pos.client.spec.ts（6）+ 書き直した monitor-fab 位置 spec（割合永続化 / 旧形式正規化 / リサイズ時の再導出）で固定。

## 0.10.0 - 2026-10-24

- hosts：0.2.1-rc.3 宣言レベルの enum 補記（18 rc；ホストのソース分析上、契約面は差分ゼロ）——下記の統計機能と同時に出荷。

- stats：セッション単位のパネルと永続化——節約統計の 3 層口径（在庫ダッシュボード / 累計は N 回 call ごとの積分 / キャッシュ格差考慮のコスト見積り）を SQLite に着地（`~/.dsh/storages/dsh-context-compression/stats.sqlite`、二系統ドライバ：better-sqlite3 を optional → `node:sqlite`、欠落時は可視なフォールバック）；claims は複合主キー (session_id, 絶対 seq, kind, component, basis) で冪等に投入（BC #2671 の 2 つの教訓に基づく防御アサーション）、原文とフリーテキストは絶対に DB へ入れない；リコール計上を修正（offset は生存面へ収束、同一 basis で負に転じた分は a−(b+R) を下限 −b でフォールド、リングバッファ退避保護は長項目に対して作動）；旧セッション jsonl の挙動バックフィル（sessionQuery サービス面優先 + 読み取り専用・世代デコードのフォールバック、チャンク投入、水位は冪等、セッションファイルへは一切書かない）；`GET /savings/sessions` ページ付きパネルエンドポイントを新規追加（/savings と /monitor の契約は凍結、変更なし）；`/ccip` パネルのリアルタイム制御コマンド（rows/mode/session/flush/backfill、optional commands 注入は 6 ラインで安全）；9 言語のパネルキー追加と「再起動でゼロ戻し」文言の置換；監査の errorMessage は先頭行 + トランケートで浄化（フリーテキストは永続面へ入れない）。

## 0.9.0 - 2026-10-08

### 追加

- **全 Harness ラインを 1 バージョンで**: 0.9.0 は 0.1.0-rc.2 から 0.2.0-rc.2 までの
  15 rc（6 ホストライン）を単一リリースでサポートします。ライン別 dist-tag 方式は廃止 —
  公開後は `latest`・`dsh-0.1.2`・`dsh-0.1.5`・`dsh-0.1.7`・`dsh-0.2.0` のすべてが
  0.9.0 を指します。
- **三世代設定ウェスト**: 起動時にホストが公開する設定面を検出 — 旧ライン（0.1.0-0.1.5）の
  `settings.register` サービスか、0.1.7+/0.2.0 のローダー管理 volatile 設定 +
  `configForms` か — 対応するクライアント面（`settings.section` vs `configForms`）のみを
  有効化し、0.1.7+ では `plugins.bundle.config` 詳細カードも登録します。
- **設定ブリッジ**: 旧ラインではツールはリース書き込み可能な設定名前空間経由で読み書き
  （envelope 型ツール結果）、新ラインでは configForms ドキュメントを直接読み、ブリッジ書き込みは
  設計通り 409 を返します。
- `plugins.bundle.config` 詳細カードはクロージャ構築の `useCompression` で設定コンポーネントを
  描画します（パッケージ詳細チェーンには hookContext がなく、entry レベルの hook 注入は不可）。

### 修正

- 世代プローブは wire 時の暫定判定をキャッシュしなくなりました: 行合成時（ホストサービス
  未初期化）の settings サービス不在は、サービス注入時に確定判定に差し替えられます —
  従来は legacy リース腕が 0.1.0 で機能しませんでした。
- tail-trim 検証器は置換元の source kind をハードコードしたプラグイン id ではなく世代ゲート付き
  ライターと比較するため、自らの legacy envelope 出力を拒否しなくなりました。
- configForms クライアント腕は注入されたオーナー Context の `.configForms` プロパティから
  サービスを解決します。生 Context をハンドルにすると `get()` が `undefined` を返し、
  0.1.7 でホストのスロット境界が設定セクションを死んだセルに退避させていました。

### 変更

- `@deepseek-ai/dsh-*` peer 範囲と `engines.dsh` は 15 rc を明示的に列挙し、
  どのホストラインでもエンジン/peer ゲートはインストールを妨げません。


## 0.8.0-beta.1 - 2026-09-30

### 変更

- Harness 0.2.0 互換ラインへの対応：`@deepseek-ai/dsh-*` peer 23 件すべてを
  `>=0.2.0-rc.1 <0.2.1-0` に移行し、`engines.dsh` も 3 つのマニフェスト
  （ルート / selector パッケージ / プラグインマニフェスト）で同期。`publishConfig.tag` は
  `dsh-0.2.0` になります。0.1.7 系は引き続き `dsh-0.1.7`（現在は `0.7.0-beta.1`）で提供します。
- overrides 41 件のうち 39 件と devDependencies 48 件のうち 46 件を `0.2.0-rc.1` に更新。
  `@deepseek-ai/dsh-agent-presets`（`0.1.6-alpha.2`）と `@deepseek-ai/dsh-code-runtime`
  （`0.1.5-rc.3`）は 0.2.0 系のリリースが存在しないため既定ピンを維持します。
- リリースゲートを再調整：packed-install e2e の公式クローンピンを `dsh-v0.2.0-rc.1`
  （`4878cdab`）に更新し、built 成果物の契約テストは `configForms` クライアントスロットを
  検証します（0.1.7 系で `settingsScope` から改名）。

## 0.6.5 - 2026-09-29

### Fixed

- 開発依存を Harness 0.1.7 系に整合：48 個の `@deepseek-ai/dsh-*` devDependencies のうち
  46 個を厳密ピン `0.1.5-rc.2` から `0.1.7-rc.2` へ移し、`pnpm-lock.yaml` をクリーンな
  ツリーから再生成。typecheck・build・test・lint・`verify:release` が 0.1.5 の入力で
  0.1.7 適応を検証する偽の緑ではなく、実際の 0.1.7-rc.2 ベースラインで走るようになった。
  0.1.7 系のリリースが存在しない 2 パッケージはインストール時のピンを維持：
  `@deepseek-ai/dsh-agent-presets`（`0.1.6-alpha.2`）と `@deepseek-ai/dsh-code-runtime`
  （`0.1.5-rc.3`）。`react-dom` に明示的な `^18.2.0` devDependency を追加し、新規解決で
  React-DOM 19 と React 18 が混在しないようにした。
- テストホストの settings シームを実際の 0.1.7 ホストに合わせて再構築：
  `@deepseek-ai/dsh-settings` から `SettingsProvider` は削除され（宣言的 `SettingsForms`
  に置換）、プラグインは legacy `ctx.settings.get(ns)` をホスト形状フォールバックとして
  維持している。各 spec はベンダー copies した 0.1.5-rc.2 プロバイダー
  （`tests/helpers/legacy-settings/`）をマウントしてこのフォールバックを検証する。実
  DeepSeek ハーネスのテストは削除された自己完結 `llm-deepseek` プラグインの代わりに
  0.1.7 アダプターシームで provider を登録する。
- 実ベースラインで露呈したテスト適応：compaction エンジンのフィクスチャは
  `headroomTokens: 0` を渡す（0.1.7-rc.2 は既定で 65536 トークンの headroom を取り、
  フィクスチャの 1k トークン窓を食い潰す）；tool-result アセットのアサーションは
  第一級 `role: 'tool'` メッセージ形状に追従。
- リリースゲートを公式 0.1.7 リリースに再ピン：`verify-release.mjs` とパック E2E は
  selector peers `>=0.1.7-rc.1 <0.2.0-0` を、公式ハーネスクローンはタグ
  `dsh-v0.1.7-rc.2`（commit `477b4f42`、tree `e3e63253`）をアサートする。
- `packages/selector/dsh.plugin.json` が初めてリリースバージョンを刻む（0.6.5；従来の
  0.6.x はすべて 0.1.0 の凍結値）とともに、正直なエンジン範囲
  `>=0.1.7-rc.1 <0.2.0-0` を宣言。
- 0.6.3 の手動適応で残った lint 負債を解消：`src/index.ts`・`src/client/index.ts`・
  `src/pruner.ts` と 3 つのホスト spec の未使用インポート・変数の削除。

## 0.6.4 - 2026-09-26

### Fixed

- クライアントのロケールバインダーを eager 化：ホストのロケール切替に設定 UI が
  再マウントなしで追従する。
- このバージョンは stash から公開され、どのブランチにもコミットされなかった；
  compat/0.1.7 は 0.6.5 でレジストリ tarball とバイト一致する内容を復元した。

## 0.5.4 - 2026-09-20


### Fixed（修正）

- インストール面が `@deepseek-ai/schemastery` を**ランタイム依存**として宣言するようになりました。
  パッケージ済みランタイムはこれを無条件にインポートします（`packages/selector/lib/index.js`、
  `lib/pruner.js`、`lib/advisor-state.js` の `import z from '@deepseek-ai/schemastery'`）。しかし
  0.5.3 はコンシューマーのインストールが読む場所のどこにも宣言していませんでした。公開用ルートマニフェストは
  `@huggingface/tokenizers` と `js-yaml` のみを列挙し、`packages/selector/package.json` は peer として
  列挙していましたが、自身がインストールするネストしたパッケージについてパッケージマネージャーがその宣言を
  参照することはありません。そのため解決は、無関係なインストール済みパッケージが
  `@deepseek-ai/schemastery` をプロファイルへ持ち上げているかどうかに依存していました。クリーン
  インストールでは Harness インストールの共有モジュールフォールバック
  `$DSH_HOME/profiles/node_modules` に落ち、そこにビルド済みパッケージが無いホストでは全プラグイン
  エントリのロードが失敗し、Bundle 層なしで起動していました。両マニフェストが `3.18.2`（本リリースの
  ビルドとテストに使用した版）に固定し、selector は負っていない peer 義務を主張しなくなりました。

### Added（追加）

- `verify:release` は、インストール面の依存をパッケージ済みランタイムファイルが実際にインポートする裸の
  指定子から導出するようになりました（`@huggingface/tokenizers` と `js-yaml` を手で列挙する方式を廃止）。
  同梱するものと Harness インストールが提供するものの分界は**レビュー済みリスト**で、どちらのマニフェスト
  にも提供者が無いインポートは欠落名と共にゲートが失敗します。このゲートは未修正のマニフェストに対して
  **陰性対照**として先に実行し、`@deepseek-ai/schemastery` で失敗することを確認しました。

## 0.5.3 - 2026-09-20

### Fixed（修正）

- Bundle patch が退役した review ルートフラグを設定しなくなりました。`reviewQueueRoute` は review
  gate の退役時にプラグインの Config スキーマから削除されましたが、`packages/selector/cordis.patch.yml`
  に残っており、決して登録できないルートを宣言していました。ホストは未知の設定キーを許容するため
  （プラグインのロードと配信は正常。実機で確認済み）、これは**故障ではなく古い設定**ですが、プラグイン
  設定を厳格に検証するホストでは失敗します。
- 生成物を LF に固定（`packages/selector/lib/** text eol=lf`）。`core.autocrlf=true` ではチェックアウト
  のたびにコミット済み `lib/**` が CRLF に書き換えられ、ブランチ切替やマージのたびに生成物ディレクトリ
  全体が「行末のみの差分」で変更扱いになっていました。その状態がコミットされたことはありませんが、
  作業ツリーが常に汚れて見え、実際の生成物変更を隠してしまいます。

### Added（追加）

- Bundle patch に対する**陰性対照**の契約ピン：退役した設定キーが patch に設定されると失敗し
  （判定は「キー代入行」に対して行うため、説明コメントがそのキー名に言及しても構いません）、
  稼働中の `estimatorCatalogRoute` フラグが配線されたままであることを要求します。

### Tests（テスト）

- クライアントのシート契約に旧ホスト向けの降格ピンを追加：シートを宣言しないホストはスロット境界で
  登録を拒否し、`apply()` はそれを握りつぶして警告すべきで、全ての設定エントリを巻き込んではいけません。

## 0.5.2 - 2026-09-20

### Changed（変更）

- 人手ゲート付きレビューパイプライン（review gate、beta）を**廃止**しました。その意味論は
  「助言」に置き換わります。便益モデルは従来どおり 1 パスを 1 回の統合 mutation として
  価格付けしますが、算出したバンド（`profitable` / `high-impact` / `slow-payback` /
  `unpriceable` / `not-worth-it`）は `reduction-advice` 監査レコードとして公開され、
  advisor レポートルートにスナップショットされるだけになりました——reduction を保留・遅延・
  書き換えることはありません。この gate は機能自身の要件（削減は自動処理を妨げない）と矛盾し、
  出荷既定（`reviewMode` 有効 + 4,000 トークンの高影響しきい値に対し 8,192 トークンの
  fresh トリガー）では fresh バッチを 100% 人手レビューへ迂回させ、有効化した利用者から
  自動経路を事実上奪っていました。助言のしきい値はモジュール定数（α `0.1`、高影響
  `4,000` トークン）になりました。何もこれに従って動作しないため、設定項目ではなくなります。
- gate とともに削除：レビューキューとその `storageDomain` アダプタ、プロセス全体の
  レジストリ、`review-queue` / `review-decide` の HTTP ルートと `reviewQueueRoute` 配置
  フラグ、`shell.overlay` クライアントパネル、`reviewMode` / `reviewTimeoutTurns` /
  `cacheHitDiscountAlpha` / `reviewHighImpactTokens` の設定キー、`review-outcome` 監査種別。
  4 つの設定キーは**両方のデコーダで引き続き受理され無視されます**——既存の文書（稼働中は
  `reviewMode: false` を含む）はそのまま読み込まれ、設定カードも表示されます——そして解決済み
  policy には決して到達しません。読み取り専用の `GET .../advisor-report` は `lastAdvice` も
  返します。

### Added（追加）

- 廃止に対する回帰ピン：かつて全量を迂回させていた設定（`reviewMode: true`、
  `reviewHighImpactTokens: 1`）で fresh バッチが**そのまま着地**し、`high-impact` の助言
  レコードがそれを記述することをホスト統合テストで固定。ランタイムパーサとブラウザデコーダの
  両側で「受理して無視」を固定する非推奨契約テストも追加。

### Rollback（ロールバック）

- gate を含む最後のリリースへ戻す：`npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  の後、`dsh plugin --profile web add dsh-context-compression-improved@0.5.1`。

## 0.5.1 - 2026-09-20

### Fixed（修正）

- 同一 identity を並行して compose する preset-overlay が Windows で失敗しなくなりました。
  公開は宛先パスごとに直列化し、それでも原子的 rename が競合に敗れた場合は、宛先が
  このステージングファイルと同じ `{mtimeMs, size}` standing key を既に持っていることを
  確認してから成功と見なします。Windows の `MoveFileEx` はこの競合を `EPERM`/`EBUSY` と
  して報告しますが、POSIX の `rename` は単に置き換えます——これが並行セッション開始時に
  `standingKeyFor()` を投げさせていました。一致しない宛先はこれまで通り明確に失敗し、
  静かな世代の再利用は禁止されたままです。
- この問題と他の既存レッドゲートを覆い隠していたリリースゲート／テストの修正
  （packed smoke の陳旧な識別子と廃止済み audit reason、古い client inject 期待値、
  Windows 限定の spawn トラップ）。

## 0.5.0 - 2026-09-20

### Added（追加）

- アドバイザリー関連度アドバイザー（統計と提案のみ、デフォルト無効）：各ターン境界で
  fire-and-forget のパスを実行し、最新の `todo/write` イベントからセッションの末端タスク
  意味を要約し（todolist が無い場合は直近のユーザーテキストへフォールバック）、履歴
  tool-result 候選の「内容+コメント意味 ↔ 現在タスク」の関連度を増分スコアリングし、
  prefix-decay（characterPressure 重み付けの関連度平均の逆数）を算出します。関連度の低い
  古いセグメントは `recertified` として記録されますが、これは将来の history 積極度判断への
  提案入力に過ぎず——今回それを消費する経路は存在せず、アドバイザーの出力が着地すべき
  reduction を抑制・遅延・書き換えすることは決してありません（専用の不変テストで固定）。
  `presetOptions.advisor*` 設定キーで設定（`advisorMode` `''|'host'|'direct'`、既定 `''`；
  direct チャネルは estimator のエンドポイントを再利用；`SideChannel` に任意の overrides
  引数を追加し、設定を共有せずトランスポートを共有）。可観測性：新しい `advisor-outcome`
  監査レコード（content-free、summary / scoring / decay の各フェーズごとに 1 件）と、読み
  取り専用 HTTP ルート `GET .../advisor-report?sessionId=`（デプロイ opt-in フラグ
  `advisorReportRoute`、review ルートと同じ骨格）。クライアント UI は今回意図的に未提供。

## 0.4.0 - 2026-09-20

### Fixed（修正）

- プラグインはルーティング model id に依存しなくなりました。すべての計画ゲートは
  exact tokenizer カウントの代わりに文字基数（Unicode コードポイント、
  `characterPressure` / `pressureCost` 経由）で判定するため、バンドル tokenizer を
  持たないルート（実運用の `deepseek-flash`）でもリライトが沈黙せず着地します。
  token しきい値のキー名と値は保持され（既存の 4.0 文字/token 規約で変換、
  凍結済み profile ベースラインは無変更）、token 数値はテレメトリに降格され、
  rewrite 監査レコードの新フィールド `measurementBasis` が正直に区別します
  （`exact-tokenizer` と `characters`、派生時は `tokenizerId: 'characters'` /
  `tokenizerRevision: 'chars-per-token-4.0'`）。ロールバック: 後続の変更が本コミットに
  依存していないことを確認した上で `git revert 7a1972a` を実行してください。
### Changed（0.1.5 互換 / compat/0.1.5 ブランチ）

- runtime パッケージを selector パッケージへ統合しました。1 回のインストールでスタック全体が入り、
  リポジトリのルートがインストール面になります（`name`、`main`、`types`、`./pruner` と
  `./invariant` を含む `exports`、`dependencies`、`dsh`）。ツールチェーン・スクリプト・CI も
  単一パッケージへ揃えました。実機で検証済みの estimator-catalog ルート登録（二重プレフィックス、
  保護された二経路の有効化、リクエスト毎のサービス解決、可観測なライフサイクルログ）を本ラインへ
  再適用し、ホスト側のガードを追加しました。`ab2175a` で `z.any()` に落とされていた settings
  スキーマを復元し、Custom の既定値が再び公開されます。
- ブランチ上で公式 DeepSeek Harness `v0.1.5-rc.2` に適応。`@deepseek-ai/dsh-*` 全開発依存と e2e 公式ホスト一覧を `0.1.1-rc.2` から `0.1.5-rc.2` へ更新（cordis `4.0.2`、schemastery `3.18.2`、新分割パッケージ群と `dsh-client-store` クライアントスタックを含む）。
- surface 置換は v3 の `startSeq`/`endSeq` 形状とブランド化 `SessionSeq` を使用。surface node のイベント解決は配列インデックスではなく seq 検索に変更。
- クライアントバンドルは削除された `@deepseek-ai/dsh-client-runtime` を参照しない。settings 型は `@deepseek-ai/dsh-client-ui-settings`、セッション hooks は `@deepseek-ai/dsh-client-ui-session` から取得。`engines.dsh >=0.1.5-alpha.1 <0.2.0-0` を宣言。
- Harness 0.1.5 はセッション `agentPreset` をブラウザへ公開しないため、クライアント側で Minimal セッションを検出できない。セレクターは選択可能なまま。
- テストを 0.1.5 のセマンティクスに更新（`.await()`、`SessionProjectionRegistry`、`stream: []`、文字列の settings 名前空間）。

### 修正

- エスティメーターカードは Harness ホストチャネルで API キーを要求しなくなりました。ホストチャネルを選ぶと、ライブのプロバイダー/モデル ドロップダウンが表示され、実際に使われるルート（明示的な上書き、なければセッション既定モデル）を明示します。キー入力欄と 2 つ目の手入力モデル欄は表示されません — エンドポイント URL、モデルのテキスト欄、書き込み専用キーはダイレクト接続チャネルだけに属します。
- `presetOptions` の書き込みをパス指定方式に変更しました。従来はセクション全体を置き換えていたため、エスティメーターの 2 つ目のフィールド（プロバイダー、モデル、エンドポイント）に触れると `estimatorMode` と他のすべての上書きが削除され、パネルは保存成功と表示したままエスティメーターが静かにオフへ戻っていました。現在は各フィールドが自分のパスだけを書き込み、`undefined` は指定したフィールドだけを消去し、confirm-on-write はチャネル単独ではなく同じフィールド群を検証します。
- 回帰カバレッジを追加：`packages/selector/tests/preset-options-write.client.spec.ts`（パス単位の書き込み、兄弟フィールドの保持、明示的な消去、変更なし時の無書き込み、未コミット書き込みの報告）と `packages/selector/tests/estimator-channel.client.spec.tsx`（チャネル別フィールド、カタログのドロップダウン、手入力フォールバック）。

### 追加

- 直交するコードスケルトン圧縮ゲート（`codeSkeleton.enabled`、デフォルトはオフ）：超大規模なソースコード系ツール結果の初回露出時に、インポートと宣言のスケルトンを保持できます（関数本体は省略、エラー行は保持）。失敗時は元の先頭トリミングへフォールバックします。ゲートはすべてのプロファイルから独立し、正確なトークナイザー計測を前提とします。
- セレクター設定セクションにゲートのトグルを追加（簡体字中国語・英語のコピー付き）。
- 新セクションのブラウザー/ランタイム デコード整合テスト、`saveCodeSkeleton` の confirm-on-write コントラクトテスト、およびドキュメント全体のパリティ行列拡張。

### 変更

- ESLint フラット設定ベースライン（`pnpm lint`、CI でも強制）と `pnpm test:watch` による TDD ループを追加。デッドインポートを整理し、lint ベースラインで浮かび上がった 2 つのエラー経路を強化しました。
- 本リポジトリは `WilliamShi666/dsh-context-compression-selector` の改良フォークとして管理されます。ドキュメントは英語・簡体字中国語・日本語・韓国語で提供されます。
