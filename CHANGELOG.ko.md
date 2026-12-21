# 변경 로그(포크 추가 항목)

## [미릴리스]

> 전체 히스토리(업스트림 0.1.0 이전 포함)는 [CHANGELOG.md](CHANGELOG.md)를 참고하세요. 이 파일은 포크의 추가 항목만 번역한 것입니다. · [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [Português](CHANGELOG.pt.md)
## 0.27.2 — 2026-12-21

- 고아 `compaction/prune` 매니페스트 근본 원인 수정: 매니페스트와 치환을 모든 append 전에 라이브 surface로 해석(비연속 부분집합은 완전한 연속 구간으로 확대, 끝점이 surface를 벗어나면 `stale-span`으로 쓰기 없이 거부). 호스트의 `assertReleasedV4Relationships`가 거부하는 고아 매니페스트로 인한 전체 역사 로드 실패 방지.

## 0.27.1 — 2026-12-20

- "전역 압축 인수"와 "lean 등가 계층" 추가: 호스트의 전역 압축 트리거를 인수합니다(기본 대역 350000 / 400000 / 보존 20000, `compactTakeover=false`는 기본 꺼짐). lean 계층은 비율 0.25로 더 일찍 압축하고, 도구 표면을 줄이며, 프롬프트를 0으로 만듭니다(`leanSurface='auto'`는 절약 프로필에서만). 새 설정은 모두 기본 꺼짐이거나 동작을 바꾸지 않습니다 — **breaking 없음**.


## 0.21.0-rc.2 - 2026-12-04（프리릴리스）

> 릴리스 기록: npm `dsh-context-compression-improved@0.21.0-rc.2`（dist-tag `rc`; `latest`는 의도적으로 `0.20.0` 유지）· git 태그 `v0.21.0-rc.2`. `0.21.0-rc.1` 위의 수정 전용 릴리스입니다. 정식 `0.21.0`은 이 rc가 실제 긴 세션에서 48시간을 채운 뒤 별도로 배포합니다.

**턴 끝 침전 설정이 아예 저장되지 않았고, `llm-first`는 호스트 채널에서 빈 경로로 거절됐습니다**（제보: 모드를 「LLM 우선」으로 고르면 「기계식」으로 돌아감）.

### 수정

- **두 설정 암(arm) 모두 임의 경로 지정 쓰기를 허용합니다.** 레거시 브리지 scope과 0.1.7+ configForms scope는 각자 `mutate` 사본을 들고 있었고, 둘 다 `presetOptions` 헤더만 알아본 뒤 나머지는 `false`를 반환했습니다. 침전 스위치는 형제 키를 지우지 않도록 경로 지정으로 쓰도록 바뀐 터라, `['sediment','enabled']`와 `['sediment','mode']`가 **지원되는 모든 호스트 세대**에서 허공에 써버렸습니다. revision은 움직이지 않고, `writeAndConfirm`이 `Context compression settings were not saved.`를 던지고, 컨트롤은 저장값으로 되돌아갔습니다. 두 사본은 공용 구현(`client/path-ops.ts`)으로 대체: 임의 깊이 경로 순회, 내려가며 객체 복사, 부분 쓰기를 남기지 않고 fail-closed. `presetOptions` 동작은 그대로입니다.
- **호스트 채널의 `llm-first`를 설정된 경로로 취급합니다.** `FoldRouter`는 해당 티어의 provider/model 쌍이 비어 있으면 거절했지만, 공용 전송층(`SideChannel.resolveHostRoute`)은 바로 그 경우 호스트의 현재 기본 모델을 해석합니다——추정치 컨트롤이 이미 제공하던 「호스트 모델 재사용」입니다. 준비 판정을 모드로 구분: `host`는 티어 쌍 없이 가능, `direct`는 종전 대로 base URL과 모델 필요. 요약(digest) aux 채널(`digest/scheduler.ts`)도 같은 과도한 판정을 물려받아 맞췄고, 빈 호스트 티어는 `aux:host-default`로 기록합니다.
- **압축 요약 1건당 LLM 경로 1개.** 프로필이 전용 폴드 경로를 지정하지 않으면 폴드·다이제스트·디노이즈 채널이 **추정기 채널을 빌려 씁니다**(`runtime/fold-route.ts`): 추정기에 이미 `local-35 / Qwen3.6-35B-A3B`를 쓰는 호스트에서 `llm-first`를 고르면 기계 카드로 밀리지 않고 실제로 서술이 나옵니다. 빌리기는 **명시적** `mode: 'llm-first'`에서만 발동되고 파생 기본값으로는 발동하지 않으므로, 추정기만 설정한 프로필은 계속 지출이 0입니다. 해석된 뷰는 절대 되돌려 저장되지 않아 추정기가 유일한 조절기로 남습니다. `tests/runtime/fold-route.spec.ts`(pruner 분기의 소스 모양 경비 포함)와 `tests/settings-routing-labels.client.spec.ts`으로 고정합니다.
- **버그가 있던 자리까지 회귀 테스트**: `tests/sediment-mode-write.client.spec.ts`은 실제 저장 경로로 두 암을 구동（모드, 스위치, 형제 키 보존, 호스트가 커밋을 거부했을 때의 보고）하고 공용 경로 쓰기 구현도 검증합니다. `tests/runtime/digest-ask-route.spec.ts`와 `fold-router.spec.ts` 추가 2건으로 모드별 경로 규칙을 고정했습니다. 이 중 4건은 `0.21.0-rc.1`에 대해 빨갛습니다.

### 알려진 사항과 미변경

- **설정 면은 추가하지 않습니다.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*`는 배포 설정으로 남고 라우팅 그룹은 읽기 전용입니다 — **전용** 폴드 엔드포인트용 컨트롤은 여전히 없습니다. 바뀐 점은 `llm-first` 실행에 전용 엔드포인트가 더 이상 필요 없다는 것이며, 추정기 경로가 이를 대신합니다. `sediment.foldMode`를 직접 쓰면 빌려 쓰기보다 우선합니다.

## 0.21.0-rc.1 - 2026-12-04（프리릴리스）

> 출시 기록: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest`는 의도적으로 `0.20.0`에 둔다) · git tag `v0.21.0-rc.1`. 최종 `0.21.0`은 이 rc가 실제 긴 세션에서 48h를 돈 뒤에 별도로 출시한다.

**압축이 이제 앞으로 올 작업을 참고로 읽어들이고, 여기에 침전 품질 추적 로그를 더한다** (plan cci-forward-task-reference). `dsh-progress-union` 라이브 보드가 설치된 환경에서 압축은 처음으로 "지금 일어나려 하는 것"을 본다 — "이미 일어난 것"만 바라보는 데 그치지 않는다.

### 추가됨

- **포워드 리더** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)`는 `progressAnchor` 서비스를 동기식으로 읽는다 (읽기 전용, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)`는 `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (≤280자 한 줄, 항목 경계에서 잘라냄) / `cardLines` (≤4, 중복 제거)를 만들어 낸다. `sanitizePath`는 12개의 주입 문자와 실제 아카이브에서 관측된 파일이 아닌 형태 네 가지를 다룬다 (계획서가 꼽은 것은 10개였고, 실제 아카이브에 와일드카드 경로가 들어 있었기 때문에 glob 쌍 `*` `?`를 추가했다).
- **카드의 새 섹션** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), 오류 블록 뒤·의미 블록 앞에 배치하고 `retainedTokens`에 산입한다; `cardSectionsOf()`는 실제로 착지한 섹션 순서를 export한다.
- **프롬프트 슬롯**: `SegmentDenoiser`에 `upcoming(turn)` 옵션을 추가한다. 이 옵션은 `buildDenoisePrompt`의 `Expected next (progress board, do not summarize):` 섹션을 거쳐 user 본문에 도달한다. pruner 쪽 메모는 이제 단독으로 테스트 가능한 `createForwardPromptMemo`이며 키는 `sessionId:turn`이므로, 한 턴의 모든 세그먼트가 서비스 읽기 한 번과 완전히 같은 블록 하나를 공유한다. revision을 키로 삼으면 읽기를 건너뛸 수 없고 (revision은 읽은 뒤에야 알 수 있다) 게다가 공유 프롬프트 접두어가 턴 도중에 흔들리게 된다. `DENOISE_SYSTEM`과 `DENOISE_PROMPT_VERSION` (여전히 2)은 손대지 않았다.
- **에코 게이트** `echoesForeign(text, foreign, minShingle = 24)`: 공백 정규화 뒤에 24자 싱글 히트가 나면 그 세그먼트를 `foreign-echo`로 표시하고 즉시 기계 행으로 강등한다. 재시도는 없다.
- **세그먼트별 추적** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (용량 4000행)은 종단 상태 (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`)마다 한 행씩 쓰며, 개수와 길이만 담는다.
- **품질 리더** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })`는 두 로그를 합쳐 `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`를 낸다.
- **판단 행의 새 필드**: `turntail-<sid>.jsonl`에 `forward` (유래와 개수)와 `cardSections`를 추가한다. 둘 다 선택 사항이므로 기존 행은 전부 그대로 파싱된다.

### 호환성과 폴백

- `dsh-progress-union`이 없거나, `progressAnchor`가 v1이 아니거나, 보드가 꺼진 상태: 카드와 프롬프트는 0.20.0과 바이트 단위로 동일하고, 추가로 관측되는 것은 `forward.skipped` 열거값 하나뿐이다.
- **`handoff.objective`는 의도적으로 사용하지 않는다**: rev-172 아카이브로 측정한 결과, 목표가 비어 있으면 첫 *done* 항목의 제목으로 격하된다 — 그것을 기대값으로 주입하는 순간, 바로 이 기능이 없애려 하는 "미래를 과거로 써 버리는" 실패를 스스로 만들어 내는 셈이다.
- `prompt.ts`는 이 계획에서 수정이 필요 없었다 (`upcoming` 슬롯은 cci-segment-denoise가 미리 만들어 두었다); `git diff --name-only`가 그것을 증명한다.

### 테스트

- 신규 `tests/runtime/forward/forward-plan.spec.ts` (29, 더티 값 형태는 실제 아카이브 두 개에서 그대로 가져오되 머신 루트·플러그인 이름·세션 id는 CONTRIBUTING 규칙 5에 따라 가상 값으로 교체했다), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- 100턴 × 4세그먼트 세션으로 측정한 추적 용량: 세그먼트 로그 136 KiB / 400행, 턴 로그 49 KiB / 100행; 상한까지 쌓았을 때 최악은 ≈1.36 MiB이며 README에 명시했다.
- 전체 게이트: `pnpm typecheck`, `pnpm test` (127개 파일, 1219개 테스트), `pnpm lint`, `pnpm verify:release` 모두 green; 기존 turn-tail·validate 스냅샷은 무변경.

## 0.20.0 - 2026-12-03

> 출시 기록: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, `0.19.0`에서 승격) · git tag `v0.20.0` · GitHub Release에 **Latest** 배지가 붙는다.

**설정 IA 재편 + 라이트/다크 토큰 + 의도 요약 채널 은퇴 + 침전 모드 두 가지** (plan settings-ia-consolidation). 내용은 승인된 `0.20.0-rc.2` 빌드와 **코드 차이가 없다** — 승격만 수행했다.

### 주요 변경

- **설정 IA**: 상태 헤더 + 섹션 A (4/3/3) / B 임계값 슬라이더 하나 (600 ms 디바운스, 거부 시 롤백) / C 8행 기능 매트릭스 / D 라우팅과 비용 / E 고급, 그리고 일회성 은퇴 안내 (`cci.intent-summary-retired.v1`).
- **침전 모드**: `sediment.mode` = `mechanical` (기본, LLM 호출 0회) 또는 `llm-first` (매 턴 fold 경로에 묻고 실패하면 폴백). D2 해석: 명시값이 우선, 그다음 `foldMode` 설정됨 → `llm-first`, 아니면 `mechanical`. 브레이커 `runtime/sediment-fold-breaker.ts`: 연속 실패 3회면 10분간 열리고, 이후 half-open 프로브 한 번.
- **의도 요약 채널 은퇴**: `intentSummary` 키, `/ctx-summary`, 감시의 `intent` 블록, pruner의 fold 패스, `runtime/tokenpilot/intent-*.ts` 네 모듈이 열 개 언어 전부에서 사라졌다. 옛 문서도 계속 디코딩된다 — `intentSummary.enabled === true`는 읽을 때 `sediment{enabled:true, mode:'llm-first'}`로 매핑되며, 파생만 하고 되돌려 쓰지 않고 멱등이다. fold 경로가 없으면 `llm-first`는 정직하게 mechanical로 강등되고 페이지에 그렇게 적힌다.
- **라이트/다크**: `client/` 전체 표면에 토큰화를 적용했으며 `tests/theme-tokens.client.spec.ts`가 지킨다.
- **동작 수정**: 빈 fold 결과가 서술 없이 `tier=fold`로 착지하지 않는다 (D3); `sediment.enabled` / `sediment.mode`는 경로 주소 방식으로 쓰이므로 한 필드를 저장한다고 `foldMode`와 엔드포인트가 지워지지 않는다 (C1).
- **출시 채널**: 호스트별 `dsh-*` 라인 태그는 더 이상 CI가 올리지 않는다 — `engines.dsh`가 단일 구간 (`>=0.1.0-rc.2 <0.3.0-0`)이므로 한 번의 출시로 0.1.x부터 0.2.x까지의 호스트를 커버한다.

### 테스트

- `tests/runtime/sediment-mode.spec.ts` (D2 디코딩 + 5칸 매트릭스 + mechanical 호출 0회), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; intent spec 세 개는 지우고 그 단언은 새 계약으로 옮겼다.

### 대체

- `0.20.0-rc.2` (동일 tarball 내용)와 `0.20.0-rc.1` (출시 게이트 lint 수정 두 건이 들어오기 전에 출시됨). 두 rc 섹션은 기록으로 아래에 그대로 남긴다.

## 0.20.0-rc.2 - 2026-12-03（프리릴리스）

> 출시 기록: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest`는 의도적으로 `0.19.0`에 둔다) · git tag `v0.20.0-rc.2`. `0.20.0-rc.1`을 대체한다 — rc.1은 같은 출처에서 나왔지만 출시 게이트 lint 수정 두 건이 들어오기 전에 릴리스됐고, rc.2 tarball은 tag가 가리키는 커밋과 바이트 단위로 맞는다. 최종 `0.20.0`은 수용 후에 별도로 출시한다 **(완료: 위의 0.20.0 섹션이 대체)**. 이 섹션을 rc 시절 캐시된 문서에서 읽고 있다면, `latest`에 관한 서술은 승격 이전 상태를 기술하고 있다는 점에 유의하라.

**설정 페이지 재편 (계획 A) + 라이트/다크 토큰 + 의도 요약 은퇴 + 침전 모드 두 가지** (plan settings-ia-consolidation).

### 호환성 깨지는 변경

- **턴 꼬리 의도 요약 채널 전체가 사라진다**: 설정 키 `intentSummary`와 그 컨트롤, `/ctx-summary` (alias 없음), 감시의 `intent` 블록, pruner의 `postflightIntentFoldPass` / `applyPendingIntentFold`와 WeakMap 다섯 개, `runtime/tokenpilot/intent-*.ts` 네 모듈, `intent-summary-outcome` 감사 레코드, 열 개 언어의 모든 `intentSummary.*` locale 키.
- **자동 마이그레이션**: 여전히 `intentSummary.enabled === true`를 담고 있는 문서는 `sediment{enabled:true, mode:'llm-first'}`로 디코딩된다; `sediment.enabled` / `sediment.mode`를 명시적으로 적은 문서는 마이그레이션하지 않는다. 파생만 하고 되돌려 쓰지 않으며 멱등; `intentSummary`는 허용하되 무시하므로 옛 문서도 계속 디코딩된다.
- **마이그레이션은 엔드포인트를 복사하지 않는다**: 요약은 `estimatorMode`를 쓰고 침전 서사는 `foldMode`를 쓴다; fold 경로가 없으면 `llm-first`는 정직하게 mechanical로 강등되고 (호출 0회) 페이지는 "llm-first · 경로 대기 중 → D그룹"이라고 표시한다.

### 추가됨

- **`sediment.mode`**: `mechanical` (기본, LLM 0회) / `llm-first` (매 턴 LLM에 먼저 묻고 실패하면 폴백). D2 기본값: 명시값이 우선, 그다음 `foldMode` 설정됨 → `llm-first`, 아니면 `mechanical`.
- **브레이커** `runtime/sediment-fold-breaker.ts`: 연속 실패 3회면 10분간 열리고, 이후 half-open 프로브 한 번.
- **새로운 `onSkip` 사유**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **설정 IA**: 상태 헤더 + A (4/3/3) + B 슬라이더 하나 (600 ms 디바운스, 롤백) + C 8행 매트릭스 + D 라우팅과 비용 + E 고급; 일회성 은퇴 안내 (localStorage `cci.intent-summary-retired.v1`).
- **라이트/다크**: `client/` 전체 표면에 토큰화를 적용했으며 `tests/theme-tokens.client.spec.ts`가 지킨다.

### 수정됨

- **D3**: 빈 fold 결과가 더 이상 서술 없이 `tier=fold`로 착지하지 않는다 — 비어 있지 않은 `foldText`만 fold 등급에 들어간다.
- **C1**: `sediment.enabled` / `sediment.mode`는 경로 주소 방식 (`['sediment','enabled']` / `['sediment','mode']`)으로 쓴다 — 섹션 전체를 대체해서 foldMode/엔드포인트를 지우는 일이 없다.

### 제거됨

- 죽은 모듈 `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### 테스트

- 신규 `tests/runtime/sediment-mode.spec.ts` (D2 디코딩 + 5칸 매트릭스 + mechanical 호출 0회), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; intent spec 세 개는 지우고 그 단언은 새 계약으로 옮겼다.

## 0.19.0 - 2026-12-02

**턴 꼬리 침전은 자연히 끝난 턴에만 실행된다** (plan `cci-sediment-natural-turn-gate`).

### 수정됨

- **끝나지 않은 턴도 침전되고 있었다.** `sedimentTurnEnd()`는 마지막 `turn/end`를 거슬러 찾아 `data.turn`만 쓰고 `data.reason`은 버렸다. 그래서 손으로 멈춘 턴, dsh-input-traffic / session-guard가 강제로 끝낸 턴 (둘 다 `aborted(user)`를 기록), `error` / `max-tokens` / `interrupted` / `forked` / `blocked`로 닫힌 턴이 턴 카드로 요약되고 cross-turn 노이즈까지 폴딩됐다 — 다음 단계가 아직 필요로 하는 컨텍스트를 압축해 버린 셈이다. 최근 14개 세션으로 측정한 값: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — 대략 여섯 턴 중 한 턴이 끝나지도 않은 채 침전됐다.

### 변경됨

- **진입 게이트**: `turn/end.reason.kind !== 'completed'`이면 `sedimentTurnEnd()`는 `activePolicy`, 측정, 투영, 노이즈 스캔 **이전에** 반환한다 — 실행기 둘 다 (A 턴 카드, B cross-turn 노이즈 폴딩) 함께 건너뛰고, surface 쓰기는 0, 꼬리 텍스트는 그대로이며, 턴별 digest 큐에도 들어가지 않는다. 판단은 순수 술어 `isNaturallyEndedTurnEnd()`가 내린다; reason이 없거나 알려지지 않은 것은 비자연으로 친다 (fail-closed: 잘못 침전시키는 대가가 놓치는 것보다 비싸다).
- **관측 가능**: 건너뛰기마다 판단 색인 행 하나를 계속 덧붙인다 — `reason='non-completed-turn'`, 선택적으로 `turnEndReason` (`aborted(user)` / `aborted(disposed)` / `error` / …). 그래서 패널과 `/turn-tail` 라우트가 "이 턴에 왜 아무 일도 없었나"에 답할 수 있다.
- **드리프트 0**: `completed` 경로는 이전과 바이트 단위로 동일하다; `sediment.enabled=false`이면 이음매는 여전히 압축 노동을 하지 않는다 (관측 행 하나 추가, 기존 mode-off 레코드와 같은 자릿수).

### 테스트

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — 사유 매트릭스 (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + 누락/미지 reason), 실제 Session으로 확인하는 이음매의 surface 쓰기 0 단언, completed 턴의 드리프트 0 단언.
- 게이트: `pnpm test -- --project runtime` 120개 파일 / 1188 통과; `pnpm typecheck` green; 손댄 파일의 eslint는 clean.

## 0.18.3 - 2026-12-02

턴 꼬리 통계 수정을 담은 첫 안정판 (plan `cci-turn-tail-stats-fix`). 실제 출시 면인 `packages/selector`에서 릴리스했다.

- npm의 `0.18.0`은 rc.1 상태에서 잘려 나왔다 — 이 수정 없이 denoise 작업만 담은 버전이며, 그래서 `npm deprecate` 처리했다.
- `0.18.1`은 실수로 저장소 루트에서 릴리스됐다: 412개 파일 / 6.2 MB, 게다가 루트 레벨 `dsh.plugin.json`이 없으므로 그 버전을 설치하면 로드되지 않는다. 0.18.3으로 옮겨 가도록 `npm deprecate` 처리했다.
- 레지스트리는 이제 출시를 비동기로 확정한다 (`PUT` → `202`, "being processed", 몇 분 소요). `0.18.2`가 아직 대기자 상태일 때 같은 버전으로 두 번째 출시는 거부됐다 (`E409 … previously staged version`). 그래서 내용을 그대로 두고 `0.18.3`으로 다시 잘랐고, `0.18.2`는 몇 분 뒤 실제로 반영됐으며 `0.18.3`으로 옮겨 가도록 `npm deprecate` 처리했다.

턴 꼬리 통계 수정 (plan `cci-turn-tail-stats-fix`): seq 해석기, 원장 게이트, 패널 카운터. 카드 텍스트, 압축률, denoise 동작은 아무것도 변하지 않는다.

### 수정됨

- **`eventBySeq()`는 seq가 아니라 배열 인덱스로 해석했다.** 선언부는 "항상 seq로 해석한다"고 적혀 있었지만 본문은 `events[Number(seq)]`를 반환했다. 실제 스냅샷은 인덱스 0에 seq 없는 세션 헤더를 놓으므로 모든 조회가 하나씩 어긋났다 (1,793개 이벤트 세션으로 검증: seq 19 → `events[19]` = `assistant/message`가 아니라 `session/title-llm-request`). 이제 `events[seq].seq === seq`이면 배열 인덱스 빠른 경로를 유지하고 (dense 형태, 무변경), seq 키에 대한 이진 검색으로 폴백하며 (shifted 형태), 마지막에는 선형 순회로 끝낸다. 호출부 전부 — 기존 4곳에 더해 `pruner.ts`의 날것 `events[seq]` 4곳 (수정 전 파일 기준 1024 / 1428 / 3074 / 3089 / 3257) — 이제 올바르게 해석한다.
- **침전 절약량이 한 번도 장부화되지 않았다.** `onLanded`는 `recordSaving()`을 `if (originalText !== '')`로 감싸고 있었지만, `originalText`는 `savings.ts`에서 선택적인 회수 페어링 키이지 전제 조건이 아니다. 하나 어긋난 조회 (주로 텍스트가 없는 `request/header` / `session/*` 이벤트에 떨어졌다)와 겹쳐 게이트는 영구히 거짓이었다: **85 착지 / 1,336,390 tok가 `stats.sqlite` 밖에 남았다** (`component='sediment'`는 0행). 두 착지 경로 (턴 꼬리 대형 커트와 서사 오케스트레이터) 모두 이제 `runtime/sediment-ledger.ts`라는 단일 이음매를 통해 무조건 장부화하며, 페어링 해시는 텍스트가 해석될 때 계속 등록한다. 과거 기록은 의도적으로 소급하지 않는다 — cuts 파일이 계속 진실한 출처다.
- **패널의 "沉降刀数"가 호스트 재시작마다 0으로 돌아갔다.** `sedimentCuts`는 공급원이 없는 프로세스 로컬 `Map`이었다. 이제 처음 읽을 때 `countSedimentCuts()` (`cuts-<sid>.jsonl`의 침전 행 개수를 세는 함수)로 시드되고 착지마다 계속 증가하므로 패널이 디스크와 일치한다 (재시작 후 디스크 2건인데 패널은 1을 보였다).

### 제거됨

- `~/.dsh/storages/dsh-context-compression/_cards.json` — `packages/`와 `scripts/` 어디에도 쓰는 쪽과 읽는 쪽이 없다. 옆에 타임스탬프 백업을 남겨 둔다.

### 테스트

- `tests/runtime/session-events.spec.ts` — 실제 어긋난 형태 (seq 없는 헤더), dense 형태, number/bigint/`{ valueOf }` 입력, 그리고 없는/음수/NaN 미스.
- `tests/runtime/sediment-ledger.spec.ts` — 원문 텍스트가 비어 있거나 없어도 계속 장부화하고, 해석된 텍스트는 계속 회수 페어링을 등록하며, 두 번 착지하면 누적된다.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()`는 침전만 세고, 파일이 없으면 0을 반환하며, 형태가 잘못된 행은 건너뛴다.

### 버전 기록 보충

- `v0.18.1` / `v0.18.2`는 당시 npm 수동 릴리스만 했고 git tag를 붙이지 않았다. 이제 tag와 GitHub release를 보충한다 (각각 0.18.1 절단 커밋 `8abcff8`, 0.18.2 절단 커밋 `821b493`을 가리킨다). 세 개 과거 버전 (0.18.0 / 0.18.1 / 0.18.2)의 npm deprecation 문구는 통일하여 **0.18.3**을 가리키게 한다. 버전 흔적만 보충할 뿐 재릴리스하지 않고 패키지 내용도 바꾸지 않는다.

## 0.18.0-rc.2 - 2026-12-02（프리릴리스）

기계식 턴 카드 위에 시맨틱 denoise를 얹는다 (plan `cci-segment-denoise`). opt-in이며 기본적으로 꺼져 있다.

### 수정됨

- **PTC 제외 게이트가 잘못된 스위스에 매여 있었다.** `ptcAgingBlocked()`는 `sediment.enabled === true`가 아니면 먼저 반환했지만, `sedimentTurnEnd`는 더 이상 그 스위스로 게이트하지 않는다 — 모드 선택이 `resolveTurnTailMode`로 옮겨갔다. `sediment.enabled=false` + `tailTrim.enabled=true`에서 실행기가 도는 동안 맹목 프로브는 죽은 채로 남아, aging 판단이 장님 상태로 PTC 세션을 잘랐다. 게이트는 이제 `turnTailExecutorActive()` (`turn-tail/decide.ts`의 순수 함수 하나)로, pressure 패스가 쓰는 것과 똑같은 표현식이다.
- **PTC 판단 메모가 이벤트 개수만으로 키링되었다.** 살아 있는 세션 안에서 스위스를 바꾸거나 프로필을 교체해도 옛 판단을 계속 읽었다. 이제 키가 `{events, mode, readState}`를 담는다.
- **`run_code` / `code_run` 카드가 라벨 대신 스크립트 preamble을 찍었다.** `argumentField(argsJson, ['command','cmd','script','code'])`은 omnibus 러너에서 항상 `code`만 찾았으므로, 모든 카드가 `const fs = await import('node:fs');`를 보였다 (5개 표본 카드에서 측정한 값 67/67, 61/61, 68/68, 54/54, 69/69). 정작 호출 자체의 `description` — 867/867 호출에 존재하고 모든 카드 안에서 유일 — 은 한 번도 읽히지 않았다. 라벨은 이제 `description` → `command`/`cmd` → `script` → `code`의 정형화되지 않은 한 줄 순으로 해석하고, preamble만 남은 본문은 그 줄을 아예 생략한다.
- **`EXEC_TOOLS`가 omnibus 목록과 엇나갔다** (`run_code`는 있고 `code_run`은 없었다). 이제 둘 다 `tool-names.ts`의 `CODE_MODE_OMNIBUS_TOOL_NAMES`를 읽으므로, exec 분류기·PTC 감지기·회수 안내가 호스트 이름 변경에서 갈라질 수 없다.

### 추가됨

- **턴 카드의 시맨틱 섹션** (`语义要点（LLM）:`), 순수하게 추가만 한다: 오류는 계속 앞에, 그대로 verbatim이며, 단계를 끄면 카드 텍스트는 기계식과 바이트 단위로 동일하다.
- `runtime/denoise/segment.ts` — 한 턴을 원자 단위 경계에서 자른다 (도구 호출은 절대 그 결과와 분리하지 않는다), 초과 크기의 단위는 줄 단위로 대괄호/들여쓰기 깊이에서 나눈다 (중복 창 없음, JSON 객체나 stack 내부에서는 절대 자르지 않는다), 그리고 반드시 그대로 보존해야 할 `literal` 토큰 (경로, 명령, 오류 행, exit code, seq 포인터)을 모델로 보내는 `body`와 분리한다.
- `runtime/denoise/prompt.ts` — v2 2섹션 계약 (`【事实】`은 verbatim ≤8줄, `【结论】`은 ≤3줄, `- （无）` 허용). literal 목록은 세그먼트별이며 턴 전체의 것이 아니다.
- `runtime/denoise/validate.ts` — 결정론적 검사: 두 섹션이 모두 있고 모든 literal 토큰이 verbatim이어야 한다. 미스가 나면 딱 그 한 세그먼트만 그 기계식 규칙 행으로 강등한다; 카드는 경로든 오류 문자열이든 절대 잃지 않는다.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: durable한 `tool/result`마다 dispatch, 동시성 상한, 세그먼트 키로 중복 제거, 세그먼트별 불변 캐시, 나머지 세그먼트만 기다리는 `awaitTurn(turn, budgetMs)`, 세션 dispose 시 중단.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — `session/event` 이음매와 노브 축소 (clamp + "활성화되려면 설정된 fold 엔드포인트도 필요하다").
- `DigestStore.putImmutable()` — append 전용 저장: 같은 키는 건너뛰고 세기만 하며 절대 다시 쓰지 않는다 (요약의 요약 없음, 병합 비용은 기록 길이에 대해 선형을 유지한다).
- `planTurnTail()` / `landTurnTail()` — 계획/착지 분할; `planAndPublishTurnTail()`은 동기 래퍼로 남아 있으므로 off-스위치 경로와 기존 테스트는 무변경이다.
- 판단 레코드에 선택 필드 `semanticMs` / `waitedMs` / `failedSegments` 추가 (과거 행은 계속 파싱된다).
- `scripts/denoise-latency.mjs` — prefill (TTFT, `max_tokens=1`)과 decode 프로브를 분리하고, p50/p95를 JSON으로 내며, 파생값 `denoiseTailWaitMs = max(1500, 2×p95)`를 구한다.
- `scripts/turntail-replay.mjs`에 `--with-semantics` (mock ask, 카드가 계속 줄고 오류가 verbatim으로 남고 `waitedMs ≤ tailWaitMs + 150`임을 검증)와 `--assert-immutable` (한 턴의 모델 입력에 이전 턴 텍스트가 절대 들어 있지 않음)를 추가했다.

### 설정 (`sediment` 네임스페이스, 모두 기본 off/중립)

| 키 | 기본값 | 의미 |
| --- | --- | --- |
| `denoiseEnabled` | `false` | 마스터 스위치; `foldMode`가 엔드포인트를 지정한 상태도 필요하다 |
| `denoiseTailWaitMs` | `2500` | `turn/end`가 나머지 세그먼트를 기다리는 예산 (0–5000) |
| `denoiseConcurrency` | `2` | 진행 중 호출 상한 (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | 턴당 dispatch 상한 (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = fold 엔드포인트, `main` = 세션 모델 |
| `denoiseChunkTokens` | `8000` | 세그먼트당 material 예산 (1000–16000) |
| `denoiseMaxChunks` | `4` | 턴당 chunk 상한 (1–8) |
| `denoiseReasoningTokens` | `2000` | material에 보존하는 reasoning 예산 (0–8000) |

## 0.18.0-rc.1 - 2026-12-01（프리릴리스）

### 이 프리릴리스에서 수정됨

- **턴 꼬리 카드는 Harness 0.2.x에서 한 번도 착지하지 못했다.** `Session.append()`는 `session/event` 관찰자에서 재진입 append를 거부한다 (`session append cannot reenter while another append is being published`) — 침전/턴 꼬리 실행기가 `turn/end` 관찰자에서 manifest와 replacement를 동기식으로 게시했기 때문이다. 실제 세션은 `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"`를 두 번 기록했고, 그때마다 57,075 → 3,234 토큰 카드 (95%)를 버렸다.
- 수정은 정책이 아니라 순서다: `src/runtime/append-defer.ts`는 게시를 다음 마이크로태스크로 미룬다 (호스트가 `appending` 플래그를 내린 뒤, 다음 단계가 히스토리를 파생하기 전). 관찰자 쪽 쓰기 이음매 둘 다 커버한다 — `turn/end` (노이즈 폴딩 + 턴 카드)와 `compaction/end` (요약 locator 재쓰기). 세션당 지연 작업 하나, 오류는 기존 fail-open sink로 보낸다.
- `tests/runtime/append-defer.spec.ts`가 커버한다: 먼저 호스트 가드를 재현하고, 착지 순서·키당 하나 규칙·오류 sink를 고정한다.

턴별 digest → 조립식 컴팩션 (plan `turntail-compaction-takeover`), opt-in이며 기본적으로 꺼져 있다.

### 추가됨

- 새 엔진 항목 `dsh-context-compression-improved/compaction`: `summarize`만 덮어쓰고 replay/durable-marker/locking/pricing/shrink는 `@deepseek-ai/dsh-compaction-basic`에서 상속한다. overlay 행의 `name`은 `digestEnabled`가 true일 때만 그것으로 바뀌고, 비활성화된 행은 바이트 단위로 동일하게 남는다.
- 백그라운드 턴별 digest: 수집 → denoise (노이즈 마스킹, 오류 verbatim) → 페어링 안전 chunking → 상한이 있는 보조 호출 → `Message.id` 집합을 키로 하는 영속 JSONL 캐시. `turn/end` 뒤에 발생, 큐 깊이 1, 세션 dispose 시 중단.
- 커버리지 게이트(`digestCoverageMin`)를 갖춘 컴팩션 시점 조립, 기존 컴팩션 checkpoint의 verbatim 통과, verbatim 오류 꼬리, 그리고 더 큰 요약을 제출하는 대신 호스트 summarizer로 폴백하는 축소 방지.
- 커맨드 `/ctx-compact [dry|now|auto|status]`와 `/ctx-digest [status|run [n]|pause|resume|clear]` (`commands` registry가 없는 호스트에서는 조용히 없다).
- 영속되는 `sediment` 키 여섯 개, 모두 기본값이 중립: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### 참고

- 반환되는 조립 완료 요약은 의도적으로 미표기(UNMARKED)다 (`llmStreamCall` 없음): 조립 과정에서 모델 호출을 0회 또는 여러 번 했을 수 있다.
- `/ctx-compact dry`는 쓰기를 0회 수행한다; `/ctx-compact now`는 캐시를 우회하지만 기존 checkpoint는 여전히 verbatim으로 복사한다.

## 0.17.1 - 2026-12-01

- **패키징 수정**: 0.17.0은 `files` 화이트리스트에 `lib/**/*.css`를 추가했는데, 이는 `scripts/verify-release.mjs`의 불변식 "selector는 따로 제공하는 CSS 자산에 의존하면 안 된다"를 위반한 것 (CI가 정확히 그 게이트에서 실패했다)이며, 쓰이지 않는 stylesheet를 실어 나르는 것이었다 (스타일은 이미 `lib/client.js`에 인라인되어 있다). 화이트리스트를 되돌렸다 — 출시 면은 다시 38개 파일 / 13.7 MB.
- 0.17.0은 npm에 남아 있다 (동일한 동작, 무해한 `style.css` 하나); 0.17.1로 옮겨 가도록 `npm deprecate` 처리했다.

## 0.17.0 - 2026-12-01

0.16.0을 내놓은 직후의 턴 꼬리 보강: 실제 코퍼스 리플레이 (`scripts/turntail-replay.mjs`)가 결함 넷을 찾아냈고, 트리거 게이트를 기본 경로에서 뺀다 — 450k는 호스트의 전역 컴팩션에 속하지, 턴별 꼬리 압축에 속하지 않는다.

### 수정 (실제 코퍼스 리플레이로 밝혀진 것들)

- **reasoning 모델에서는 카드가 하나도 안 나왔다**: `hasRichSurfaceBlocks`가 `reasoning`/`thinking` 블록을 rich content (image 등급)로 다뤄 모든 카드가 `rich-blocks`로 fail-open했다. 실제 로컬 세션의 assistant 메시지 577개 중 521개가 reasoning 블록을 달고 있다 — 그 환경에서 이 기능은 카드 한 장도 착지시킬 수 없다. reasoning은 이제 중립 블록이다 (rich도 아니고 카드의 assistant 행 일부도 아니다).
- **호스트는 replacement 범위를 위치 기준으로 해석한다**: `surfaceOp.replace` 범위는 `indexOf(start)..indexOf(end)`로 해석되고, `sourceEventSeqs`는 그 위치 슬라이스에 있는 모든 노드를 인용해야 한다. replacement 마커는 자기가 대체한 것의 위치를 상속하므로 노드 목록이 숫자 상승이 아니다. 옛 숫자 구간 span은 주입된 user/messages와 기존 마커를 놓쳤고, 호스트는 카드를 거부했다. 실행기는 이제 폴딩 후 surface 위치 표를 유지하고, 카드와 모든 noise stub을 위치 슬라이스로 게시한다.
- **A1b가 스스로를 오염시켰다**: `isMidTurnForcedCompaction`은 turn 태그가 없는 이벤트까지 "이 turn의 이벤트"로 셌다. 그래서 이전 커트가 쓴 `compaction/prune` manifest가 다음 turn의 마커에 걸렸고, 이후 모든 turn이 양보하며 노이즈 폴딩이 멈췄다. 이제 `data.turn === turn`인 이벤트만 센다.

### 변경됨

- **게이트 없음이 기본**: 턴 꼬리 압축은 turn 순번이나 컨텍스트 창 크기와 무관하게 모든 `turn/end`에서 돈다 (의미는 2026-12-01에 사용자가 정정했고 spec A4를 갱신했다). `floorFraction`/`floorCapTokens`는 선택제 브레이크가 된다 (기본 0 = off); `intent-gate`의 0.45 → 0.8 이동은 남고, 서사 채널 비용을 게이트한다.
- **트리거 하한은 죽은 설정이었다**: 두 키 모두 파싱하고 스키마로 검사하고 문서까지 썼지만, 실행기가 그것을 게이트에 넘긴 적이 없다. 이제 해석기 하나 (`resolveTurnTailFloor`)가 게이트와 판단 레코드 양쪽에 급전한다.

### 추가됨

- `scripts/turntail-replay.mjs`: 실제 세션 로그의 오프라인 리플레이 (다중 프레임 zstd 디코딩 + 호스트 자신의 `foldSurface`로 surface를 turn 단위로 검증), 불변식 셋과 함께 (구간이 실제로 surface에서 내려오는가 / 노이즈 보존 상한 / 오류 행 verbatim); 위반이 하나라도 있으면 exit 1, `--freeze`는 sha256 manifest로 코퍼스를 스냅샷한다. 실제 22턴 세션에서 측정한 결과: 카드 20장, 234.0k 토큰 절약.
- 판단 레코드가 이제 `floor` / `liveTokens` / `contextWindow`를 담는다 — `below-floor` 행이 무엇에 막혔는지 숫자로 밝힌다.

## 0.16.0 - 2026-12-01

- feat(turn-tail): 턴 꼬리 압축이 착지했다 (plan turntail-fix). 신규 `runtime/turn-tail/` (세 가지 중복 제거 규칙을 갖춘 delta 추출, cross-turn 노이즈 전처리, 세그먼트 압축, 카드 조립, 게이트/모드 판단, 실행기 `planAndPublishTurnTail` 하나)와 `runtime/turntail-index.ts`. 모든 `turn/end`는 그 turn의 assistant/tool 이벤트를 `CCI turn 尾卡` 하나로 대체한다: verbatim 오류 행을 앞에 (`linePool` 계열 + 0이 아닌 exit code), 그다음 read/write/exec/assistant 세그먼트, 마지막으로 중복 제거 각주. 게시는 새로 만든 `publishTextOverSpan`/`publishNoiseStub`를 통해 검증된 `compaction/prune` + `surfaceOp: replace` 트랜잭션을 재사용한다.
- feat(noise): 과거 progress-union 프로토콜 리마인더를 과거 read와 같은 전처리 단계에서 노이즈로 폴딩한다 (각 883자 / ~347 tok; 한 세션에 동시에 일곱 개가 떠 있었던 경우). 폴딩은 450k 게이트와 세 스위스에 무관하게 모든 `turn/end`에서 돌고 (spec B6), 가장 최신 하나를 남기며, 원문은 seq로 회수할 수 있다. progress-union 자체는 건드리지 않는다.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; 창을 알 수 없으면 fail closed; 마지막 착지 이후 증가는 50k를 넘어야 한다. `INTENT_GATE_FLOOR_FRACTION`은 0.45 → 0.8로 옮기고 같은 450k 상한을 쓴다.
- feat(config): 새로운 `sediment` 키 다섯 개 (`tailRoundsKept` 0-3 기본 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), 엄격 파싱.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…`가 최근 판단 (건너뛴 사유 포함)을 반환하고, `turntail-<session>.jsonl`에 영속 저장한다.
- change(tail-trim): `landOldestTailTrimGroup`은 이제 tail-trim이 선택된 모드일 때만 돌고, `sedimentTurnEnd`는 `sediment.enabled === false`에서 조기 반환하지 않는다 — 노이즈 폴딩은 계속 돌아야 한다.

## 0.15.8 - 2026-11-25

- fix(ci): lint 게이트가 다시 green이 됐고, 그래서 출시 workflow가 실제로 돌아갈 수 있다. 열두 개 오류가 815b870 이후 `pnpm lint`를 실패시키고 `.github/workflows/release.yml`를 게이트 단계에서 막았다: `client/settings-section.tsx`에 두 개 (죽은 `= false` 초기화와 빈 `catch`), `src/pruner.ts`의 미사용 import 세 개 (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`), `tests/runtime/source-kind-audit.spec.ts`의 `no-explicit-any` cast 다섯 개. 동작은 하나도 변하지 않았다: `ok` 플래그는 이제 초기화 없이 선언만 한다 (모든 경로가 대입한다), 빈 `catch`는 이유를 주석으로 담고, 테스트는 이미 타입이 붙은 `message.source`를 cast로 지워버리지 않고 그대로 읽는다.
- fix(runtime): `registerCutsRoute`와 `cut-index.ts`는 `require()` 대신 정적 import로 로드한다. 순환 의존을 주장하던 주석은 낡았다 — `cut-index.ts`는 `node:fs`와 `node:path`만 import한다 — 그리고 `writeFileSync`는 이제 truncate 시점에 지연 로드하지 않고 기존 `node:fs` import 목록을 탄다.
- feat(ci): `scripts/release-notes.mjs`를 추가했다 (표준 single-package 저장소들이 내놓는 그 무의존 생성기와 동일). 출시 workflow의 단계 ⑧은 예전부터 이것을 호출했으므로, 이 파일이 없으면 레지스트리 쓰기 이후 CI 주도 첫 출시가 실패했을 것이다. 출처 우선순위는 `RELEASE-NOTES-v<ver>.md` > `CHANGELOG.md` 섹션 > tag 커밋 메시지이고, 본문이 80자 미만이거나 stub 마커에 걸리면 거부한다.
- fix(ci): 출시 workflow가 이제 저장소 루트가 아니라 `packages/selector`에서 패키징하고 출시한다. 루트 manifest는 같은 `name`을 갖고 있다 — 그것은 git 설치 면이며 그 `dsh.bundle.patch`가 `packages/selector`를 가리킨다 — 그러나 `files` 필드가 없어서, 루트에서 `npm publish`하면 `.agents/plans/`와 `.github/`까지 349개 파일 / 18 MB가 나가게 되고, 루트 레벨 `dsh.plugin.json`이 없어 설치된 플러그인이 로드되지 않는다. 출시 면은 `packages/selector` (38개 파일 / 13.7 MB). 루트는 의도적으로 non-private으로 둔다 — `dsh install https://github.com/...`가 계속 동작해야 하기 때문이다.

## 0.15.7 - 2026-11-25

- fix(bundle): `registerCutsRoute`에 중복 라우트 가드를 달았다 (issue #11). `cordis.patch.yml`이 이 패키지를 두 행에 마운트하므로 `apply()`가 같은 `webServer`에서 두 번 돈다; 두 번째 마운트가 `/endpoint/dsh-context-compression-improved/cuts`에서 충돌해 `webserver: duplicate exact route`를 던졌고, `apply()`의 다시 던지는 catch가 그것을 실패한 행 하나, 롤백된 설치, 읽기 전용 설정 카드로 만들었다. 나머지 라우트 계열 다섯 개는 이미 `isDuplicateRouteError`를 갖고 있었고 cuts만 없었다. 수정은 형제들을 그대로 따랐다: 등록 가드 하나, direct/inject 이중 채널, duplicates는 성공으로 처리, `ctx.effect` 폐기, 중복이 아닌 오류는 warn으로 강등 — 마운트되지 못하는 라우트 하나가 행 전체를 끌어내리는 일을 없앤다.

## 0.12.1 - 2026-11-25

- feat(guide): 온보딩에 4단계 "압축과 폴딩을 로컬 직결 엔드포인트로" (zh + en)를 추가했다 — 추정기 채널에서 "OpenAI 호환 엔드포인트 직결" + 엔드포인트 주소 (/v1) + 소형 모델을 고른다 (이 블록은 "TokenPilot 휴리스틱 모드"에서만 제공된다). 턴 꼬리 폴딩의 2단 엔드포인트 (고처리량 등급 ≤2K / 안정 등급 2~8K)는 `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`를 탄다. "호스트 모델"에 머무르면 압축과 대화가 같은 provider/model을 공유하므로 매 턴 정리마다 대화 token을 소모한다. 앞의 3단계 본문은 한 글자도 움직이지 않았다.
- feat(guide): "온보딩 다시 보기" 입구를 설정 페이지 바닥에서 제목과 설명 아래·팁 위로 옮기고, 항상 렌더링하도록 바꿨다 (예전에는 접힌 뒤에야 나타났다). 건너뜀 표시와 열 개 언어 셸의 의미는 그대로다 (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide): 첫 사용 온보딩 (3단계) — 설정 페이지 상단의 3단계 교육: 압축 등급 (균형 / 절약 / PTC — 코드 스켈레톤, 턴 꼬리 침전, 턴 종료 의도 요약은 직교 스위치이고, Auto Compact 수위만 등급과 연동된다), 첫 라운드 동결 전략 (세션은 런타임에 처음으로 관찰되는 순간 동결된다 — 현재 세션이 반응하지 않는다는 것은 저장 실패가 아니다; 침전은 원문을 대화 뷰에서 끌어내지만 카드 안 번호로 회수할 수 있다), 감시 수치 (플로팅 패널의 순 절약 / 총 절약 / 마이너스 절약 / 캐시 적중률 / 비용 추정; 설정 페이지의 "절약 통계(이 프로세스)"는 첫 커트 전까지 비어 있다). 바닥에는 항상 있는 다시 열기 입구.
- feat(guide): 온보딩 셸에 열 개 언어가 내장된다 (zh·en·ja·ko·fr·de·it·ru·es·pt) — `<html lang>`로 단어를 고르고 알아보지 못하면 en으로 떨어진다. 단계 본문은 zh/en이고 나머지 언어는 en으로 폴백하므로 빈자리가 남지 않는다. Skip과 "시작하기" 모두 `dsh.guide.context-compression.skipped`를 쓴다 — 본 뒤에는 자동으로 다시 뜨지 않고, 건너뛰면 바닥에서 다시 열 수 있다.
- 온보딩 파일 `packages/selector/src/client/guide.tsx`는 `mine-dsh-plugins/_tools/guide-kit/guide.tsx`를 생성한 사본이다 (맨 위에 수동 수정 금지 배너가 있다). 자체 플러그인 아홉 개가 같은 상호작용을 공유하고, 스타일 주입과 저장소 접근은 전부 기능 탐지 + try/catch로 처리한다.
- 전체 테스트: 899 tests / 899 pass / 1 skipped.

## 0.11.4

- i18n: Portuguese (pt-BR) 로케일 추가 — 런타임 사전 (selector 언어 목록의 `Português (Brasil)`), 열 개 언어 전체의 `locale/*.json` 패키지 메타데이터, README/CHANGELOG 미러와 양방향 nav 링크.

## 0.11.3

- 다국어 등록 경고 소음을 수정: `addLanguage`/`register`가 중복 등록에 걸리면 benign skip으로 처리한다 (media-lens와 동일).
- 서버 측 타입 오류를 수정: `candidates[0]`가 `noUncheckedIndexedAccess` 아래에서 `string | undefined`이므로 `as const` 튜플로 바꿨다.

## 0.11.2

- 터미널 면 (dsh-tui / Desktop 커맨드 팔레트 동일 출처): 압축 설정 읽기 전용 면 (status).

## 0.11.0 - 2026-11-07

- sediment: turn 꼬리 침전 (기본 OFF, `sediment.enabled` 게이트) — 턴 전체 원자 대체 + 보호 스위치 셋 (reason=completed만 / 요약 품질 등급화: closing ≥ floor → closing, 아니면 fold 모델, 아니면 기계식만 / 꼬리 라운드는 항상 보존), 행 단위 보호 풀 (signals.ts, 0.4% 크기로 오류 행 100% 회수), 대형 read와 파일 쓰기의 mask 행 (manifest 우선, 스켈레톤 여백), 재작성 비용 가드 (saved ≥ 꼬리 재작성 × ratio; 커뮤니티의 1:15 재지불 방어), 게시 전마다 단축 증명, 그리고 generation-gate가 걸린 tail-trim 출시 면을 재사용하는 `publishSettledCard()`. PTC 인지 aging 단락 (omnibus 러너 등록 + 직접 쓰기 계열 미관측 ⇒ 규칙 기반 superseded aging 사용 불가, 침전이 켜진 동안만) 그리고 보수 모드로 조이는 K=5 부정 피드백 루프 (재작성 가드 ≥5x, 신선한 대형 커트만). fold 경로 (fold-router.ts): 단계별 LAN 엔드포인트 ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K 거부, 큐 깊이 1, 재시도 0, max_tokens 400; 관측 행 `context-compression sediment fold (…): tier=… ok=… latencyMs=…`을 scripts/sediment-latency-report.mjs (p50/p95/p99)가 읽는다. 착지는 실제 durable 이벤트 봉투에 고정되어 있다 (tests/runtime/sediment-real-shapes.spec.ts).
- shallow: upgrade-discard 쌍 primitive — `type(path)` O(1) 헤드 샘플링 선택 (≤2KB, 다섯 형태 분류), 분할 checkpoint (path/커버리지/ref/구조 지문, 절대 discard 불가)와 본문을 갖는 `skeleton`, 방향 비대칭 커버리지 가드를 두는 `discard(ref)` (완전 읽기 ⊇ skeleton 커버리지 ⇒ 거부), 완전 read에서의 형제 쌍 footer, retrieve-as-undo; 모델이 개시한 discard는 별도로 장부화 (`component: shallow-discard`)하므로 피드백 루프가 잘못 세지 않는다.
- ui: 설정 행 (codeSkeleton과 같은 섹션, 아홉 개 언어), 감시의 침전 블록 (커트 / 보수 사유), 표면에서 보이는 제거에 대한 패널 펼침 텍스트; docs/shallow-teaching-preset-template.md의 교육용 preset patch 템플릿 (preset 등급, 비PTC preset에는 주입 0).
- gates: 루트 engines/peers를 구간 형태 (`>=0.1.1-rc.2 <0.3.0`)로 이전하고 verify-release에 구간 형태 검사를 추가; package-contract spec을 scripts/hosts.mjs 단일 출처로 정리; 구간 engines는 15개 이상의 열거 형태 플러그인이 건너뛰지는 환경에서 실제 설치로 호스트 0.2.1-rc.5에 통과된다.

## 0.10.2 - 2026-10-28

- fab: 감시 플로팅 볼의 위치 저장을 viewport 비율 ({fx,fy}, 소수점 4자리)로 바꿨다 — 재시작/최대화/해상도 변경 시 모서리 추격 약속. resize-clamp이 화면에 잡아 두어서 *겉보기에만* 멀쩡했던 절대 pixel 모델을 대체한다. 옛 {x,y} 아카이브는 로드할 때 정규화된다 (마이그레이션 0). 순수 레이아웃 모듈 `src/client/fab-pos.ts`는 dsh-browser-cdp 것과 바이트 단위로 동일하다 (양측 동기화 규율); fab-pos.client.spec.ts (6) + 새로 쓴 monitor-fab 위치 spec (비율 저장 / 옛 값 정규화 / resize 재파생)으로 고정한다.

## 0.10.0 - 2026-10-24

- hosts: 0.2.1-rc.3 선언 등급 열거값 보충 (18 rc; 호스트 출처 분석상 계약 면은 zero diff) — 아래 stats 기능과 함께 출시했다.

- stats: 세션별 패널과 영속화 — 절약 통계를 세 가지 측정 기준으로 (재고 게이지 / N회 call 적산 누적 / 캐시 가중 절약 추정) SQLite에 담는다 (`~/.dsh/storages/dsh-context-compression/stats.sqlite`, 이중 드라이버: better-sqlite3 optional → `node:sqlite`, 없으면 눈에 보이게 강등); claims는 (session_id, 절대 seq, kind, component, basis) 복합 기본키로 멱등하게 저장한다 (BC #2671의 두 가지 교훈에 대한 방어 단언), 원문과 자유 텍스트는 절대 DB에 넣지 않는다; 회수 장부화 수정 (offset은 생존 면에 수렴, 같은 basis가 마이너스로 돌아서면 a−(b+R)로 폴딩하고 하한은 −b, ring buffer의 축출은 장항목을 보호); 옛 세션 jsonl 행위 소급 재주입 (sessionQuery 서비스 면 우선 + 읽기 전용 세대 디코딩 fallback, 청크 단위 스케줄링, 수위 멱등, 세션 파일 쓰기는 절대 안 함); `GET /savings/sessions` 페이징 패널 엔드포인트 추가 (/savings와 /monitor 계약은 freeze로 움직이지 않음); `/ccip` 패널 실시간 제어 커맨드 (rows/mode/session/flush/backfill, optional commands 주입은 여섯 라인에서 안전); 9개 언어 패널 키 추가와 "재시작하면 0" 문구 교체; 감사 errorMessage는 첫 행 + 절단 정화 (자유 텍스트는 영속 면에 들어가지 않는다).

## 0.9.0 - 2026-10-08

### 추가

- **모든 Harness 라인을 단일 버전으로**: 0.9.0은 0.1.0-rc.2부터 0.2.0-rc.2까지 15개 rc
  (6개 호스트 라인)를 하나의 릴리스로 지원합니다. 라인별 dist-tag 방식은 폐지되며, 배포 후
  `latest`, `dsh-0.1.2`, `dsh-0.1.5`, `dsh-0.1.7`, `dsh-0.2.0` 모두 0.9.0을 가리킵니다.
- **3세대 설정 웨이스트**: 시작 시 호스트가 노출하는 설정 면을 감지합니다 — 구형 라인
  (0.1.0-0.1.5)의 `settings.register` 서비스 또는 0.1.7+/0.2.0의 로더 관리 volatile 설정 +
  `configForms` — 일치하는 클라이언트 면(`settings.section` vs `configForms`)만 활성화하고,
  0.1.7+에서는 `plugins.bundle.config` 상세 카드도 등록합니다.
- **설정 브리지**: 구형 라인에서는 도구가 리스 쓰기 가능 설정 네임스페이스를 통해 읽고 쓰고
  (envelope형 도구 결과), 신형 라인에서는 configForms 문서를 직접 읽으며 브리지 쓰기는
  설계대로 409를 반환합니다.
- `plugins.bundle.config` 상세 카드는 클로저로 만든 `useCompression`으로 설정 컴포넌트를
  렌더링합니다(패키지 상세 체인에는 hookContext가 없어 entry 수준 hook 주입이 불가).

### 수정

- 세대 프로브가 wire 시점의 잠정 판정을 캐시하지 않습니다: 행 합성 시(호스트 서비스 미초기화)
  settings 서비스 부재는 서비스가 실제 주입될 때 확정 판정으로 대체됩니다 — 이전에는
  legacy 리스 팔이 0.1.0에서 동작하지 않았습니다.
- tail-trim 검증기는 치환의 source kind를 하드코딩된 플러그인 id 대신 세대 게이트 라이터와
  비교하여 자신의 legacy envelope 출력을 더 이상 거부하지 않습니다.
- configForms 클라이언트 팔은 주입된 오너 Context의 `.configForms` 속성에서 서비스를
  해석합니다. 날 Context를 핸들로 쓰면 `get()`이 `undefined`를 반환해 0.1.7에서 호스트 슬롯
  경계가 설정 섹션을 죽은 셀로 퇴위시켰습니다.

### 변경

- 모든 `@deepseek-ai/dsh-*` peer 범위와 `engines.dsh`는 15 rc를 명시적으로 열거하여
  어떤 호스트 라인에서도 엔진/peer 게이트가 설치를 막지 않습니다.


## 0.8.0-beta.1 - 2026-09-30

### 변경 사항

- Harness 0.2.0 호환 라인 대응: `@deepseek-ai/dsh-*` peer 23건 모두를
  `>=0.2.0-rc.1 <0.2.1-0`으로 이동하고 `engines.dsh`는 세 매니페스트(루트 / selector 패키지 /
  플러그인 매니페스트)에서 동기화했습니다. `publishConfig.tag`는 `dsh-0.2.0`이 됩니다.
  0.1.7 라인은 계속 `dsh-0.1.7`(현재 `0.7.0-beta.1`)으로 제공됩니다.
- overrides 41건 중 39건과 devDependencies 48건 중 46건을 `0.2.0-rc.1`로 올렸습니다.
  `@deepseek-ai/dsh-agent-presets`(`0.1.6-alpha.2`)와 `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`)은 0.2.0 라인 릴리스가 없어 기존 핀을 유지합니다.
- 릴리스 게이트 재정렬: packed-install e2e의 공식 클론 핀을 `dsh-v0.2.0-rc.1`(`4878cdab`)로
  갱신하고, 빌드 아티팩트 계약 테스트는 `configForms` 클라이언트 슬롯을 검증합니다
  (0.1.7 라인에서 `settingsScope`에서 개명).

## 0.6.5 - 2026-09-29

### Fixed

- 개발 의존성을 Harness 0.1.7 라인에 정렬: 48개 `@deepseek-ai/dsh-*` devDependencies 중
  46개를 정확 핀 `0.1.5-rc.2`에서 `0.1.7-rc.2`로 옮기고 `pnpm-lock.yaml`을 클린 트리에서
  재생성. typecheck·build·test·lint·`verify:release`가 이제 실제 0.1.7-rc.2 베이스라인에서
  실행됩니다 (0.1.5 입력으로 0.1.7 적응을 검증하던 가짜 그린 해소). 0.1.7 라인 릴리스가
  없는 2개 패키지는 설치 시 핀 값을 유지: `@deepseek-ai/dsh-agent-presets`
  (`0.1.6-alpha.2`), `@deepseek-ai/dsh-code-runtime` (`0.1.5-rc.3`). `react-dom`에 명시적
  `^18.2.0` devDependency를 추가해 새 해석이 React-DOM 19와 React 18을 섞지 않도록 함.
- 테스트 호스트의 settings 이음새를 실제 0.1.7 호스트에 맞춰 재구축:
  `@deepseek-ai/dsh-settings`에서 `SettingsProvider`가 선언적 `SettingsForms`로 대체되었지만
  플러그인은 legacy `ctx.settings.get(ns)` 폴백을 유지. 각 spec은 벤더링한 0.1.5-rc.2
  프로바이더 복사본(`tests/helpers/legacy-settings/`)을 마운트해 이 폴백을 검증. 실제
  DeepSeek 하니스 테스트는 제거된 자체 완결 `llm-deepseek` 플러그인 대신 0.1.7 어댑터
  시임으로 provider를 등록.
- 실제 베이스라인이 드러낸 테스트 적응: compaction 엔진 픽스처에 `headroomTokens: 0`
  전달 (0.1.7-rc.2는 기본 65536 토큰 headroom으로 픽스처의 1k 토큰 창을 잠식);
  tool-result 자산 어설션은 일급 `role: 'tool'` 메시지 형태를 따름.
- 릴리스 게이트를 공식 0.1.7 릴리스에 재고정: `verify-release.mjs`와 팩 E2E는 selector
  peers `>=0.1.7-rc.1 <0.2.0-0`를, 공식 하니스 클론은 태그 `dsh-v0.1.7-rc.2`
  (commit `477b4f42`, tree `e3e63253`)를 단언.
- `packages/selector/dsh.plugin.json`이 처음으로 릴리스 버전을 새김 (0.6.5; 기존 0.6.x는
  모두 0.1.0 동결값)과 함께 실제 엔진 범위 `>=0.1.7-rc.1 <0.2.0-0` 선언.
- 0.6.3 수동 적응에서 남은 lint 부채 해소: `src/index.ts`, `src/client/index.ts`,
  `src/pruner.ts`와 3개 호스트 spec의 미사용 임포트·변수 제거.

## 0.6.4 - 2026-09-26

### Fixed

- 클라이언트 로케일 바인더를 eager로 전환: 호스트 로케일 변경 시 설정 UI가 리마운트 없이
  따라갑니다.
- 이 버전은 stash에서 공개되어 어떤 브랜치에도 커밋되지 않았음; compat/0.1.7은 0.6.5에서
  레지스트리 tarball과 바이트 단위로 일치하는 콘텐츠를 복원.

## 0.5.4 - 2026-09-20


### Fixed(수정)

- 설치 표면이 `@deepseek-ai/schemastery`를 **런타임 의존성**으로 선언합니다. 패키징된 런타임은 이를
  무조건 임포트합니다(`packages/selector/lib/index.js`, `lib/pruner.js`, `lib/advisor-state.js`의
  `import z from '@deepseek-ai/schemastery'`). 그런데 0.5.3은 소비자 설치가 읽는 어느 위치에도 이를
  선언하지 않았습니다. 배포용 루트 매니페스트는 `@huggingface/tokenizers`와 `js-yaml`만 나열했고,
  `packages/selector/package.json`은 peer로 나열했지만 자신이 설치하는 중첩 패키지에 대해 패키지
  관리자가 그 선언을 참조하지는 않습니다. 그래서 해석 여부는 무관한 다른 설치 패키지가
  `@deepseek-ai/schemastery`를 프로필로 끌어올려 주는지에 달려 있었습니다. 깨끗한 설치에서는 Harness
  설치의 공유 모듈 폴백 `$DSH_HOME/profiles/node_modules`로 떨어졌고, 그 폴백에 빌드된 패키지가 없는
  호스트에서는 모든 플러그인 엔트리 로드가 실패해 Bundle 계층 없이 기동했습니다. 이제 두 매니페스트 모두
  `3.18.2`(이번 릴리스의 빌드와 테스트에 사용한 버전)로 고정하며, selector는 지지 않을 peer 의무를
  주장하지 않습니다.

### Added(추가)

- `verify:release`가 설치 표면 의존성을 패키징된 런타임 파일이 실제로 임포트하는 베어 지정자에서
  도출합니다(`@huggingface/tokenizers`와 `js-yaml`을 손으로 나열하던 방식 제거). 플러그인과 함께
  배포되는 것과 Harness 설치가 제공하는 것의 구분은 **검토된 목록**이며, 어느 매니페스트에도 제공자가 없는
  임포트는 누락된 이름과 함께 게이트가 실패합니다. 이 게이트는 수정 전 매니페스트에 대해 **음성 대조**로
  먼저 실행해 `@deepseek-ai/schemastery`에서 실패함을 확인했습니다.

## 0.5.3 - 2026-09-20

### Fixed(수정)

- Bundle patch가 은퇴한 review 라우트 플래그를 더 이상 설정하지 않습니다. `reviewQueueRoute`는
  review gate 은퇴 시 플러그인의 Config 스키마에서 제거되었지만
  `packages/selector/cordis.patch.yml`에 남아, 결코 등록될 수 없는 라우트를 선언하고 있었습니다.
  호스트는 알 수 없는 설정 키를 허용하므로(플러그인 로드와 서비스 모두 정상, 실기에서 확인)
  이는 **고장이 아니라 오래된 설정**이지만, 플러그인 설정을 엄격히 검증하는 호스트에서는 실패합니다.
- 생성물을 LF로 고정(`packages/selector/lib/** text eol=lf`). `core.autocrlf=true` 환경에서는 체크아웃
  때마다 커밋된 `lib/**`가 CRLF로 다시 쓰여, 브랜치 전환이나 병합 때마다 생성물 디렉터리 전체가
  "줄바꿈만 다른 차이"로 수정된 것으로 표시되었습니다. 그 상태가 커밋된 적은 없지만, 모든 작업 트리가
  지저분해 보이고 실제 생성물 변경을 가릴 수 있습니다.

### Added(추가)

- Bundle patch에 대한 **음성 대조** 계약 핀: 은퇴한 설정 키가 patch에 설정되면 실패하며
  (판정은 "키 할당 줄"에 대해 수행하므로 설명 주석이 그 키 이름을 언급해도 됩니다),
  가동 중인 `estimatorCatalogRoute` 플래그가 계속 배선되어 있을 것을 요구합니다.

### Tests(테스트)

- 클라이언트 시트 계약에 구형 호스트 강등 핀을 추가: 시트를 선언하지 않는 호스트는 슬롯 경계에서 등록을
  거부하며, `apply()`는 이를 삼키고 경고해야 하며 모든 설정 항목을 함께 잃어서는 안 됩니다.

## 0.5.2 - 2026-09-20

### Changed(변경)

- 사람이 승인하는 리뷰 파이프라인(review gate, beta)을 **폐기**했습니다. 그 의미론은
  "조언"으로 대체됩니다. 이익 모델은 여전히 한 패스를 하나의 병합 mutation으로 가격
  책정하지만, 계산한 밴드(`profitable` / `high-impact` / `slow-payback` /
  `unpriceable` / `not-worth-it`)는 이제 `reduction-advice` 감사 레코드로 게시되고 advisor
  리포트 라우트에 스냅샷될 뿐입니다——reduction을 보류·지연·재작성하지 않습니다. 이 gate는
  기능 자체의 요구(축소는 자동 처리를 막지 않는다)와 모순되었고, 출하 기본값(`reviewMode`
  켬 + 4,000 토큰 고영향 임계값 대 8,192 토큰 fresh 트리거)에서는 fresh 배치를 100% 사람
  리뷰로 우회시켜, 이를 켠 사용자에게서 자동 경로를 사실상 빼앗았습니다. 조언 임계값은 이제
  모듈 상수(α `0.1`, 고영향 `4,000` 토큰)입니다. 아무 경로도 이에 따라 동작하지 않으므로
  더 이상 설정 항목이 아닙니다.
- gate와 함께 제거: 리뷰 큐와 그 `storageDomain` 어댑터, 프로세스 전역 레지스트리,
  `review-queue` / `review-decide` HTTP 라우트와 `reviewQueueRoute` 배포 플래그,
  `shell.overlay` 클라이언트 패널, `reviewMode` / `reviewTimeoutTurns` /
  `cacheHitDiscountAlpha` / `reviewHighImpactTokens` 설정 키, `review-outcome` 감사 종류.
  네 개의 설정 키는 **두 디코더 모두에서 계속 허용되고 무시됩니다**——기존 문서(운영 중인
  문서에는 `reviewMode: false`가 있음)는 그대로 로드되고 설정 카드도 렌더링됩니다——그리고
  해석된 policy에는 결코 도달하지 않습니다. 읽기 전용 `GET .../advisor-report`는
  `lastAdvice`도 함께 제공합니다.

### Added(추가)

- 폐기에 대한 회귀 고정: 예전에 전량을 우회시키던 설정(`reviewMode: true`,
  `reviewHighImpactTokens: 1`)으로 fresh 배치가 **그대로 착지**하고 `high-impact` 조언
  레코드가 이를 설명함을 호스트 통합 테스트로 고정했습니다. 런타임 파서와 브라우저 디코더
  양쪽에서 "허용 후 무시"를 고정하는 폐기 계약 테스트도 추가했습니다.

### Rollback(롤백)

- gate를 포함한 마지막 릴리스로 되돌리기: `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  후 `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Fixed(수정)

- 동일 identity를 동시에 compose하는 preset-overlay가 Windows에서 더 이상 실패하지
  않습니다. 게시는 대상 경로별로 직렬화되며, 그래도 원자적 rename이 경쟁에서 지면 대상이
  이미 이 스테이징 파일과 같은 `{mtimeMs, size}` standing key를 가지고 있는지 확인한 뒤에만
  성공으로 간주합니다. Windows의 `MoveFileEx`는 이 경쟁을 `EPERM`/`EBUSY`로 보고하지만
  POSIX `rename`은 대상을 그대로 교체합니다——이 때문에 동시 세션 시작 시
  `standingKeyFor()`가 예외를 던졌습니다. 일치하지 않는 대상은 여전히 명확히 실패하며,
  조용한 세대 재사용은 계속 금지됩니다.
- 이 문제와 다른 기존 레드 게이트를 가리던 릴리스 게이트/테스트 수정
  (packed smoke의 오래된 식별자와 폐기된 audit reason, 낡은 client inject 기대값,
  Windows 전용 spawn 함정).

## 0.5.0 - 2026-09-20

### Added(추가)

- 어드바이저리 관련도 어드바이저(통계와 제안 전용, 기본 꺼짐): 모든 턴 경계에서
  fire-and-forget 패스를 실행하여, 최신 `todo/write` 이벤트에서 세션의 후미 작업 의미를
  요약하고(todolist 가 없으면 최근 사용자 텍스트로 폴백), 역사적 tool-result 후보의
  "내용+주석 의미 ↔ 현재 작업" 관련도를 증분 스코어링하며, prefix-decay 수치(characterPressure
  가중 관련도 평균의 역)를 계산합니다. 관련도가 낮은 오래된 세그먼트는 `recertified` 로
  표시되지만 이는 향후 history 공격성 판단을 위한 제안 입력일 뿐——이번 라운드에서 이를
  소비하는 경로는 없으며, 어드바이저 출력이 착지해야 할 reduction 을 억제·지연·재작성하는
  일은 결코 없습니다(전용 불변 테스트로 고정). `presetOptions.advisor*` 설정 키로 구성
  (`advisorMode` `''|'host'|'direct'`, 기본 `''`; direct 채널은 estimator 엔드포인트 재사용;
  `SideChannel` 에 선택적 overrides 매개변수 추가로 설정 공유 없이 전송 계층 공유).
  관측성: 새로운 `advisor-outcome` 감사 레코드(content-free, summary / scoring / decay 각
  페이즈별 1개)와 읽기 전용 HTTP 라우트 `GET .../advisor-report?sessionId=`(배포 opt-in
  플래그 `advisorReportRoute`, review 라우트와 동일한 뼈대). 클라이언트 UI 는 이번 라운드에서
  의도적으로 제공하지 않습니다.

## 0.4.0 - 2026-09-20

### Fixed(수정)

- 플러그인이 더 이상 라우팅 model id 에 의존하지 않습니다. 모든 계획 게이트는
  exact tokenizer 카운트 대신 문자 기준(Unicode 코드 포인트, `characterPressure` /
  `pressureCost` 경유)으로 판단하므로, 번들 tokenizer 이 없는 라우트(실운영
  `deepseek-flash`)에서도 리라이트가 침묵 없이 착지합니다. token 임계값의 키 이름과
  값은 유지되고(기존 4.0 문자/token 규약으로 변환, 고정된 profile 베이스라인 무변경),
  token 수치는 텔레메트리로 강등되며 rewrite 감사 레코드의 새 필드 `measurementBasis`가
  정직하게 구분합니다(`exact-tokenizer` 와 `characters`, 파생 시
  `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'`).
  롤백: 이후 변경이 이 커밋에 의존하지 않는지 확인한 뒤 `git revert 7a1972a` 를
  실행하세요.
### Changed(0.1.5 호환 / compat/0.1.5 브랜치)

- runtime 패키지를 selector 패키지로 통합했습니다. 한 번의 설치로 전체 스택이 들어오고,
  저장소 루트가 설치면이 됩니다(`name`, `main`, `types`, `./pruner`와 `./invariant`를 포함한
  `exports`, `dependencies`, `dsh`). 툴체인, 스크립트, CI도 단일 패키지로 정리했습니다.
  실기에서 검증한 estimator-catalog 라우트 등록(이중 접두사, 보호된 이중 채널 활성화, 요청별
  서비스 해석, 관측 가능한 수명주기 로그)을 이 라인에 재적용하고 호스트 측 가드를 추가했습니다.
  `ab2175a`에서 `z.any()`로 낮춰졌던 settings 스키마를 복원해 Custom 기본값이 다시 게시됩니다.
- 이 브랜치에서 공식 DeepSeek Harness `v0.1.5-rc.2`에 적응. 모든 `@deepseek-ai/dsh-*` 개발 의존성과 e2e 공식 호스트 목록을 `0.1.1-rc.2`에서 `0.1.5-rc.2`로 업데이트(cordis `4.0.2`, schemastery `3.18.2`, 새 분할 패키지들과 `dsh-client-store` 클라이언트 스택 포함).
- surface 치환은 v3의 `startSeq`/`endSeq` 형태와 브랜딩된 `SessionSeq` 사용. surface node의 이벤트 해석을 배열 인덱스에서 seq 조회로 변경.
- 클라이언트 번들은 제거된 `@deepseek-ai/dsh-client-runtime`을 참조하지 않음. settings 타입은 `@deepseek-ai/dsh-client-ui-settings`, 세션 hooks는 `@deepseek-ai/dsh-client-ui-session`에서 가져옴. `engines.dsh >=0.1.5-alpha.1 <0.2.0-0` 선언.
- Harness 0.1.5는 세션 `agentPreset`을 브라우저에 노출하지 않으므로 클라이언트에서 Minimal 세션을 감지할 수 없음. 셀렉터는 선택 가능한 상태 유지.
- 테스트를 0.1.5 시맨틱에 맞춰 업데이트(`.await()`, `SessionProjectionRegistry`, `stream: []`, 문자열 settings 네임스페이스).

### 수정

- 추정기 카드가 Harness 호스트 채널에서 더 이상 API 키를 요구하지 않습니다. 호스트 채널을 선택하면 라이브 프로바이더/모델 드롭다운이 표시되고 실제로 사용될 라우트(명시적 재정의, 없으면 세션 기본 모델)를 알려줍니다. 키 입력란과 두 번째 수동 모델 입력란은 렌더링되지 않습니다 — 엔드포인트 URL, 모델 텍스트 필드, 쓰기 전용 키는 직접 연결 채널에만 속합니다.
- `presetOptions` 쓰기를 경로 지정 방식으로 변경했습니다. 기존에는 섹션 전체를 교체했기 때문에 추정기의 두 번째 필드(프로바이더, 모델, 엔드포인트)를 건드리면 `estimatorMode`와 다른 모든 재정의가 삭제되어, 패널은 저장 성공을 보고하는데도 추정기가 조용히 꺼졌습니다. 이제 각 필드는 자기 경로만 쓰고, `undefined`는 지목한 필드만 지우며, confirm-on-write는 채널 하나가 아니라 같은 필드 집합을 검증합니다.
- 회귀 커버리지 추가: `packages/selector/tests/preset-options-write.client.spec.ts`(경로 단위 쓰기, 형제 필드 보존, 명시적 삭제, 변경 없음 시 무쓰기, 미커밋 쓰기 보고)와 `packages/selector/tests/estimator-channel.client.spec.tsx`(채널별 필드, 카탈로그 드롭다운, 수동 폴백).

### 추가

- 직교하는 코드 스켈레톤 압축 게이트(`codeSkeleton.enabled`, 기본값 off): 매우 큰 소스코드 도구 결과가 처음 노출될 때 임포트와 선언부의 스켈레톤을 보존할 수 있습니다(함수 본문 생략, 에러 라인 유지). 실패 시 기존의 head 트리밍으로 폴백합니다. 게이트는 모든 프로파일과 독립적이며 정확한 토크나이저 측정이 전제입니다.
- 셀렉터 설정 섹션에 게이트의 토글 추가(간체 중국어·영문 카피 포함).
- 새 섹션의 브라우저/런타임 디코드 정합성 테스트, `saveCodeSkeleton`의 confirm-on-write 컨트랙트 테스트, 전체 문서 패리티 매트릭스 확장.

### 변경

- ESLint 플랫 설정 베이스라인(`pnpm lint`, CI에서도 강제)과 `pnpm test:watch` TDD 루프를 추가. 죽은 임포트를 정리하고, lint 베이스라인에서 드러난 두 오류 경로를 보강했습니다.
- 이 저장소는 이제 `WilliamShi666/dsh-context-compression-selector`의 개선 포크로 관리됩니다. 문서는 영어·중국어(간체)·일본어·한국어로 제공됩니다.
