# Registro delle modifiche

## [Non pubblicato]

> [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)

Tutte le modifiche rilevanti sono annotate in questo file. Il progetto segue il versionamento semantico dopo `0.1.0`.
## 0.27.2 — 2026-12-21

- Corretta la causa radice del manifesto orfano `compaction/prune`: manifesto e sostituzione vengono risolti sulla superficie viva prima di ogni append (i sottoinsiemi non continui si allargano ai segmenti continui completi; estremi abbandonati = rifiuto senza scrittura, `stale-span`). Nessun più manifesto orfano rifiutato dall'Host che impedisce il caricamento della storia completa.

## 0.27.1 — 2026-12-20

- Nuovi «rilevamento della compressione globale» e «livello lean»: assume il trigger globale di compressione (bande predefinite 350000 / 400000 / conservazione 20000, `compactTakeover=false` spento per impostazione predefinita); il livello lean compatta prima al rapporto 0.25, riduce la superficie degli strumenti e azzera i prompt (`leanSurface='auto'` solo nel profilo risparmio). Ogni nuova configurazione è spenta per impostazione predefinita o non cambia il comportamento — **senza breaking**.


## 0.21.0-rc.2 - 2026-12-04 (Versione preliminare)

> Nota di rilascio: npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc`; `latest` resta volutamente a `0.20.0`) · tag git `v0.21.0-rc.2`. Rilascio solo correttivo sopra `0.21.0-rc.1`; la `0.21.0` finale arriverà dopo che questo rc avrà corso 48 h in una sessione lunga reale.

**La sedimentazione di fine turno non si salvava affatto, e `llm-first` veniva rifiutato sul canale host** (segnalazione: scegliere «LLM prima» e ricadere su «meccanico»).

### Corretto

- **Entrambe le braccia delle impostazioni accettano qualsiasi scrittura per percorso.** Lo scope bridge ereditato e lo scope configForms (0.1.7+) portavano ciascuno una propria copia di `mutate`, che capiva solo la testa `presetOptions` e restituiva `false` per tutto il resto. Poiché gli interruttori di sedimentazione scrivono per percorso — perché salvare una manopola non cancelli le sorelle — `['sediment','enabled']` e `['sediment','mode']` finivano nel vuoto su **tutte le generazioni di host supportate**: la revisione non cambiava, `writeAndConfirm` sollevava `Context compression settings were not saved.`, e il controllo tornava al valore memorizzato. Un'implementazione condivisa (`client/path-ops.ts`) sostituisce le due copie: percorsi di qualsiasi profondità, copia oggetto per oggetto, e fallisce chiuso invece di persistere una scrittura parziale. Il comportamento di `presetOptions` resta identico.
- **`llm-first` sul canale host conta ora come rotta configurata.** `FoldRouter` rifiutava qualsiasi livello con la coppia provider/modello vuota, mentre il trasporto condiviso risolve esattamente in quel caso il modello predefinito corrente dell'host (`SideChannel.resolveHostRoute`) — cioè il «modello host riusato» che i controlli dello stimatore offrono già. La prontezza si valuta per modalità: `host` può stare senza coppia, `direct` continua a richiedere URL base e modello. Il canale ausiliario del digest (`digest/scheduler.ts`) aveva la stessa verifica troppo severa ed è allineato; un livello host vuoto viene registrato come `aux:host-default`.
- **Una rotta LLM per ogni riepilogo di compressione.** I canali di piegatura, digest e denoise prendono in prestito la rotta dello stimatore quando il profilo non dichiara una rotta propria (`runtime/fold-route.ts`): un host che già esegue `local-35 / Qwen3.6-35B-A3B` per lo stimatore narra davvero con `llm-first` invece di ripiegare sulla scheda meccanica, e la riga di routing non dice più «non configurata». Il prestito scatta solo con un `mode: 'llm-first'` **esplicito** — mai sul default derivato — quindi un profilo che ha configurato solo lo stimatore non spende nulla; la vista risolta non viene mai riscritta e lo stimatore resta l'unica manopola. Fissato da `tests/runtime/fold-route.spec.ts` (compresa una guardia di forma sui rami del pruner) e `tests/settings-routing-labels.client.spec.ts`.
- **Copertura di regressione proprio dove sedeva il difetto**: `tests/sediment-mode-write.client.spec.ts` guida le due braccia lungo il vero percorso di salvataggio (modalità, interruttore, conservazione delle sorelle, segnalazione di un commit rifiutato dall'host) più lo scrivente di percorsi condiviso; `tests/runtime/digest-ask-route.spec.ts` e due casi aggiunti in `fold-router.spec.ts` fissano la regola per modalità. Quattro di questi erano rossi contro `0.21.0-rc.1`.

### Nota e invariato

- **Nessuna nuova superficie di impostazioni.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` restano configurazione di deployment e il gruppo routing resta in sola lettura: non c'è alcun controllo per un endpoint di piegatura *dedicato*. Ciò che cambia è che l'endpoint dedicato non serve più perché `llm-first` giri: gli serve la rotta dello stimatore, e scrivere `sediment.foldMode` a mano continua ad avere la precedenza.

## 0.21.0-rc.1 - 2026-12-04 (Versione preliminare)

> Record di rilascio: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` resta intenzionalmente su `0.20.0`) · git tag `v0.21.0-rc.1`. Lo `0.21.0` finale parte separatamente dopo che l'rc ha girato 48h in una vera sessione lunga.

**La compressione ora legge i task imminenti come riferimento, più un log di traccia di qualità della sedimentazione** (piano cci-forward-task-reference). Con la lavagna live `dsh-progress-union` installata, la compressione vede per la prima volta "cosa sta per accadere" invece di soli "cosa è già accaduto".

### Aggiunto

- **Lettore forward** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)` legge il servizio `progressAnchor` in modo sincrono (sola lettura, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)` produce `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (una riga ≤280 caratteri, troncata sui confini degli item) / `cardLines` (≤4, deduplicate). `sanitizePath` copre i 12 caratteri di iniezione e quattro forme non-file osservate in archivi reali (il piano ne elencava 10; la coppia glob `*` `?` è stata aggiunta perché un archivio reale trasporta un path con wildcard).
- **Nuova sezione della carta** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), collocata dopo il blocco errori e prima del blocco semantico, conteggiata in `retainedTokens`; `cardSectionsOf()` esporta l'ordine di sezioni effettivamente atterrato.
- **Slot nel prompt**: `SegmentDenoiser` acquisisce l'opzione `upcoming(turn)` che raggiunge il body utente attraverso la sezione `Expected next (progress board, do not summarize):` di `buildDenoisePrompt`; il memo del pruner è ora il `createForwardPromptMemo` unit-testabile, keyato `sessionId:turn`, così ogni segmento di un turn condivide una singola lettura del servizio e un singolo blocco identico — keyare sulla revisione non avrebbe mai potuto saltare la lettura (la revisione è nota solo dopo) e avrebbe fatto oscillare il prefisso prompt condiviso a metà turn. `DENOISE_SYSTEM` e `DENOISE_PROMPT_VERSION` (ancora 2) restano invariati.
- **Gate di eco** `echoesForeign(text, foreign, minShingle = 24)`: dopo la piegatura degli spazi, un colpo di shingle da 24 caratteri marca il segmento come `foreign-echo` e lo degrada immediatamente alla riga meccanica, senza riprova.
- **Traccia per segmento** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (cappuccio 4000 righe) scrive una riga per stato terminale (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`) portando solo contatori e lunghezze.
- **Lettore di qualità** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })` unisce entrambi i log in `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **Nuovi campi sulla riga-decisione**: `turntail-<sid>.jsonl` acquisisce `forward` (origine e contatori) e `cardSections`, entrambi opzionali, così ogni riga preesistente resta parsabile.

### Compatibilità e degrado

- Senza `dsh-progress-union`, con un `progressAnchor` non-v1, o con la lavagna spenta: la carta e il prompt sono byte-identici a 0.20.0 e l'unica osservazione aggiuntiva è un enum `forward.skipped`.
- **`handoff.objective` è deliberatamente inutilizzato**: misurato su un archivio rev-172, degrada al titolo del primo item *done* quando non è impostato un obiettivo, e iniettarlo come aspettativa fabbrica esattamente il fallimento "futuro scritto come passato" che questa feature esiste per eliminare.
- `prompt.ts` non ha richiesto modifiche in questo piano (lo slot `upcoming` era stato pre-costruito da cci-segment-denoise); `git diff --name-only` lo dimostra.

### Test

- Nuovo `tests/runtime/forward/forward-plan.spec.ts` (29, forme di valori sporchi sollevate verbatim da due archivi reali, con root macchina, nomi plugin e session id sostituiti da finzioni secondo la regola 5 di CONTRIBUTING), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Volume di traccia misurato per una sessione 100-turn × 4-segmenti: 136 KiB / 400 righe-segmento e 49 KiB / 100 righe-turn; il worst case ai cappucci è ≈1,36 MiB, ora dichiarato nel README.
- Gate completi: `pnpm typecheck`, `pnpm test` (127 file, 1219 test), `pnpm lint` e `pnpm verify:release` tutti verdi; gli snapshot turn-tail e validate esistenti restano invariati.

## 0.20.0 - 2026-12-03

> Record di rilascio: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, promosso da `0.19.0`) · git tag `v0.20.0` · GitHub Release porta il badge **Latest**.

**Riprogettazione IA impostazioni + token chiaro/scuro + ritiro intent-summary + due modalità sediment** (piano settings-ia-consolidation). Il contenuto è la build `0.20.0-rc.2` accettata **senza delta di codice** — solo promozione.

### Punti salienti

- **IA impostazioni**: header di stato + sezioni A (4/3/3) / B uno slider di soglia (debounce 600 ms, rollback su rifiuto) / C matrice di capacità a otto righe / D routing e costo / E avanzate, con un avviso di ritiro una-tantum (`cci.intent-summary-retired.v1`).
- **Modalità sediment**: `sediment.mode` = `mechanical` (default, zero chiamate LLM) o `llm-first` (chiedi la rotta fold ogni turn, fallback su fallimento). Risoluzione D2: il valore esplicito vince, altrimenti `foldMode` impostato → `llm-first`, altrimenti `mechanical`. Il breaker `runtime/sediment-fold-breaker.ts`: tre fallimenti consecutivi lo aprono per dieci minuti, poi una sonda half-open.
- **Canale intent-summary ritirato**: la chiave `intentSummary`, `/ctx-summary`, il blocco `intent` del monitor, il pass fold del pruner e i quattro moduli `runtime/tokenpilot/intent-*.ts` sono rimossi in tutte e dieci le lingue. I vecchi documenti si decodificano ancora — `intentSummary.enabled === true` mappa su `sediment{enabled:true, mode:'llm-first'}` in lettura, derivato e mai riscritto, idempotente. Senza una rotta fold `llm-first` degrada onestamente a mechanical e la pagina lo dice.
- **Chiaro/scuro**: l'intera superficie `client/` è tokenizzata e protetta da `tests/theme-tokens.client.spec.ts`.
- **Correzioni di comportamento**: un risultato fold vuoto non atterra più come `tier=fold` senza narrativa (D3); `sediment.enabled` / `sediment.mode` vengono scritti path-addressed così il salvare un campo non cancella più `foldMode` e gli endpoint (C1).
- **Canale di rilascio**: i tag di linea `dsh-*` per host non sono più incrementati dalla CI — `engines.dsh` è un singolo range (`>=0.1.0-rc.2 <0.3.0-0`), quindi una pubblicazione copre gli host da 0.1.x a 0.2.x.

### Test

- `tests/runtime/sediment-mode.spec.ts` (decodifica D2 + matrice a cinque celle + zero-chiamata mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; tre spec intent cancellate con le loro asserzioni spostate nel nuovo contratto.

### Sostituisce

- `0.20.0-rc.2` (stesso contenuto tarball) e `0.20.0-rc.1` (pubblicato prima che atterrassero due correzioni lint al gate di rilascio). Entrambe le sezioni rc restano qui sotto per storia.

## 0.20.0-rc.2 - 2026-12-03 (Versione preliminare)

> Record di rilascio: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` resta intenzionalmente su `0.19.0`) · git tag `v0.20.0-rc.2`. Sostituisce `0.20.0-rc.1`, pubblicato dalla stessa fonte prima che atterrassero le due correzioni lint al gate di rilascio — il tarball rc.2 è allineato byte-per-byte al commit taggato. Lo `0.20.0` finale parte separatamente dopo l'accettazione **(fatto: sostituito dalla sezione 0.20.0 qui sopra)**. Se leggi questa sezione da un documento in cache dell'era rc, nota che le affermazioni su `latest` descrivono lo stato pre-promozione.

**Riprogettazione impostazioni (piano A) + token chiaro/scuro + ritiro intent-summary + due modalità sediment** (piano settings-ia-consolidation).

### Modifiche incompatibili

- **L'intero canale intent-summary del turn-tail è rimosso**: la chiave impostazioni `intentSummary`, i suoi controlli, `/ctx-summary` (nessun alias), il blocco `intent` del monitor, `postflightIntentFoldPass` / `applyPendingIntentFold` del pruner e le sue cinque WeakMaps, i quattro moduli `runtime/tokenpilot/intent-*.ts`, il record di audit `intent-summary-outcome` e ogni chiave locale `intentSummary.*` in tutte e dieci le lingue.
- **Migrazione automatica**: un documento che ancora dice `intentSummary.enabled === true` si decodifica come `sediment{enabled:true, mode:'llm-first'}`; i documenti che dichiarano esplicitamente `sediment.enabled` / `sediment.mode` non vengono migrati. Derivato, mai riscritto, idempotente; `intentSummary` è tollerato e ignorato così i vecchi documenti restano decodificabili.
- **La migrazione non copia gli endpoint**: il riassunto usava `estimatorMode`, la narrativa sediment usa `foldMode`; senza una rotta fold `llm-first` degrada onestamente a mechanical (zero chiamate) e la pagina dice "llm-first · route pending → group D".

### Aggiunto

- **`sediment.mode`**: `mechanical` (default, zero LLM) / `llm-first` (chiedi prima all'LLM ogni turn, fallback su fallimento). Default D2: il valore esplicito vince, altrimenti `foldMode` impostato → `llm-first`, altrimenti `mechanical`.
- **Breaker** `runtime/sediment-fold-breaker.ts`: tre fallimenti consecutivi lo aprono per dieci minuti, poi una sonda half-open.
- **Nuovi motivi `onSkip`**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **IA impostazioni**: header di stato + A (4/3/3) + B uno slider (debounce 600 ms, rollback) + C matrice a otto righe + D routing e costo + E avanzate; avviso di ritiro una-tantum (localStorage `cci.intent-summary-retired.v1`).
- **Chiaro/scuro**: l'intera superficie `client/` è tokenizzata e protetta da `tests/theme-tokens.client.spec.ts`.

### Corretto

- **D3**: un risultato fold vuoto non atterra più come `tier=fold` senza narrativa — solo un `foldText` non vuoto entra nel tier fold.
- **C1**: `sediment.enabled` / `sediment.mode` vengono scritti path-addressed (`['sediment','enabled']` / `['sediment','mode']`) invece di sostituire la sezione e cancellare foldMode/endpoint.

### Rimosso

- Moduli morti `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Test

- Nuovo `tests/runtime/sediment-mode.spec.ts` (decodifica D2 + matrice a cinque celle + zero-chiamata mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; tre spec intent cancellate con le loro asserzioni spostate nel nuovo contratto.

## 0.19.0 - 2026-12-02

**La sedimentazione del turn-tail gira solo per un turn terminato naturalmente** (piano `cci-sediment-natural-turn-gate`).

### Corretto

- **I turn non conclusi venivano sedimentati.** `sedimentTurnEnd()` scansionava all'indietro per l'ultimo `turn/end`, prendeva `data.turn` e scartava `data.reason`, quindi un turn fermato a mano, forzato a fermarsi da dsh-input-traffic / session-guard (entrambi loggano `aborted(user)`), o chiuso da `error` / `max-tokens` / `interrupted` / `forked` / `blocked` veniva riassunto in una carta-turn e il suo rumore cross-turn veniva piegato — comprimendo via contesto che il passo successivo ancora necessitava. Misurato sulle 14 sessioni più recenti: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — circa un turn su sei veniva sedimentato senza concludersi.

### Modificato

- **Gate di ingresso**: quando `turn/end.reason.kind !== 'completed'`, `sedimentTurnEnd()` ritorna PRIMA di `activePolicy`, misurazione, proiezione o scansione rumore — entrambi gli esecutori (A carta-turn e B piegatura rumore cross-turn) saltano insieme, con zero scritture in superficie e il testo tail intatto, e il turn non viene messo in coda nemmeno per il digest per-turn. La decisione è il predicato puro `isNaturallyEndedTurnEnd()`; una reason mancante o sconosciuta conta come non-naturale (fail-closed: una sedimentazione sbagliata costa più di una persa).
- **Osservabile**: ogni salto aggiunge comunque una riga-indice-decisione con `reason='non-completed-turn'` e un opzionale `turnEndReason` (`aborted(user)` / `aborted(disposed)` / `error` / …), così il pannello e la rotta `/turn-tail` possono rispondere a "perché questo turn non è successo nulla".
- **Zero drift**: il percorso `completed` è byte-identico a prima; con `sediment.enabled=false` la cucitura continua a non fare lavoro di compressione (una riga di osservazione extra, lo stesso ordine di grandezza del record mode-off esistente).

### Test

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — la matrice delle reason (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + reason mancante/sconosciuta), un'asserzione di cucitura Session reale su zero scritture in superficie, e un'asserzione zero-drift per un turn completed.
- Gate: `pnpm test -- --project runtime` 120 file / 1188 passati; `pnpm typecheck` verde; eslint pulito sui file toccati.

## 0.18.3 - 2026-12-02

Prima release stabile che porta la correzione delle statistiche turn-tail (piano `cci-turn-tail-stats-fix`). Rilasciata da `packages/selector`, la vera superficie di pubblicazione.

- `0.18.0` su npm è stato tagliato dallo stato rc.1 — il lavoro denoise SENZA questa correzione, ed è deprecato con `npm deprecate` per questo motivo.
- `0.18.1` è stato pubblicato per errore dalla RADICE del repository: 412 file / 6,2 MB, e nessun `dsh.plugin.json` a livello radice, quindi un'installazione di quella versione non carica. È deprecato con `npm deprecate` a favore di 0.18.3.
- La registry finalizza ora una pubblicazione in modo asincrono (`PUT` → `202`, "being processed", parecchi minuti). Mentre `0.18.2` era ancora in sospeso, una seconda pubblicazione sulla stessa versione è stata rifiutata (`E409 … previously staged version`), quindi la release è stata ritagliata come `0.18.3` con contenuto identico; `0.18.2` è atterrato minuti dopo ed è deprecato con `npm deprecate` a favore di `0.18.3`.

Correzione statistiche turn-tail (piano `cci-turn-tail-stats-fix`): il resolver seq, il gate del ledger e il contatore del pannello. Nessun cambiamento al testo della carta, al rapporto di compressione o al comportamento denoise.

### Corretto

- **`eventBySeq()` risolveva per indice di array, non per seq.** La dichiarazione dice "risolvi sempre per seq" mentre il body restituiva `events[Number(seq)]`. Gli snapshot reali mettono un header-sessione senza seq all'indice 0, quindi ogni lookup era sfasato di uno (verificato su una sessione da 1.793 eventi: seq 19 → `events[19]` = `session/title-llm-request` invece di `assistant/message`). Ora mantiene il fast path indice-di-array quando `events[seq].seq === seq` (forma densa, invariata), ricade su una ricerca binaria sulla chiave seq (forma spostata), e termina in una scansione lineare. Ogni chiamante — i 4 preesistenti più i 4 siti nudi `events[seq]` in `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 nel file pre-correzione) — risolve correttamente.
- **I risparmi sediment non sono mai stati registrati.** `onLanded` avvolgeva `recordSaving()` in `if (originalText !== '')`, ma `originalText` è una chiave opzionale di accoppiamento-recupero in `savings.ts`, non una precondizione. Combinato con il lookup off-by-one (che atterrava per lo più su eventi `request/header` / `session/*` senza testo) il gate era permanentemente falso: **85 atterraggi / 1.336.390 tok sono rimasti fuori da `stats.sqlite`** (`component='sediment'` aveva 0 righe). Entrambi i percorsi di atterraggio (grande coltello turn-tail e orchestratore narrativo) ora registrano incondizionatamente attraverso una singola cucitura, `runtime/sediment-ledger.ts`; l'hash di accoppiamento viene ancora registrato ogniqualvolta il testo si risolve. La storia intenzionalmente non viene riempita retroattivamente — i file cuts restano la fonte di verità.
- **Il "沉降刀数" del pannello si azzerava a ogni riavvio host.** `sedimentCuts` era una `Map` locale di processo seminata da nulla. Ora è seminata alla prima lettura da `countSedimentCuts()` (il conteggio righe sediment di `cuts-<sid>.jsonl`) e continua a incrementarsi per atterraggio, così il pannello coincide con il disco (dopo un riavvio mostrava 1 contro 2 su disco).

### Rimosso

- `~/.dsh/storages/dsh-context-compression/_cards.json` — nessun writer e nessun reader in nessun punto di `packages/` o `scripts/`. Un backup con timestamp è tenuto accanto.

### Test

- `tests/runtime/session-events.spec.ts` — la forma spostata reale (header senza seq), la forma densa, gli input number/bigint/`{ valueOf }`, e i miss assente/negativo/NaN.
- `tests/runtime/sediment-ledger.spec.ts` — il testo originale vuoto o assente registra comunque; un testo risolto continua a registrare l'accoppiamento-recupero; due atterraggi si accumulano.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` conta solo sediment, restituisce 0 su file mancante, salta righe malformate.

### Nota sulla cronologia versioni

- `v0.18.1` / `v0.18.2` all'epoca uscirono con npm manuale, senza tag git. Ora si aggiungono tag e GitHub release (puntano rispettivamente al commit di taglio 0.18.1 `8abcff8` e al commit di taglio 0.18.2 `821b493`); il testo di deprecation su npm delle tre versioni storiche (0.18.0 / 0.18.1 / 0.18.2) punta uniformemente a **0.18.3**. Si aggiungono solo tracce di versione, non si ripubblica e non si cambia il contenuto del pacchetto.

## 0.18.0-rc.2 - 2026-12-02 (Versione preliminare)

Denoise semantico sopra la carta-turn meccanica (piano `cci-segment-denoise`), opt-in e spento di default.

### Corretto

- **Il gate di esclusione PTC era keyato sull'interruttore sbagliato.** `ptcAgingBlocked()` ritornava subito a meno che `sediment.enabled === true`, ma `sedimentTurnEnd` non gatea più su quell'interruttore — la selezione modalità si è spostata in `resolveTurnTailMode`. Con `sediment.enabled=false` + `tailTrim.enabled=true` un esecutore girava mentre la sonda di cecità restava inerte, quindi le decisioni di aging tagliavano le sessioni PTC al buio. Il gate ora è `turnTailExecutorActive()` (una funzione pura in `turn-tail/decide.ts`), la STESSA espressione usata dal pass di pressione.
- **Il memo del verdetto PTC era keyato solo sul conteggio eventi.** Girare un interruttore o scambiare il profilo dentro una sessione live continuava a leggere il vecchio verdetto. La chiave ora porta `{events, mode, readState}`.
- **Le carte `run_code` / `code_run` stampavano un preambolo di script invece di un'etichetta.** `argumentField(argsJson, ['command','cmd','script','code'])` trovava solo `code` per un runner omnibus, quindi ogni carta mostrava `const fs = await import('node:fs');` (misurato 67/67, 61/61, 68/68, 54/54, 69/69 su 5 carte campionate) mentre la `description` della chiamata stessa — presente in 867/867 chiamate e unica dentro ogni carta — non veniva mai letta. L'etichetta ora risolve `description` → `command`/`cmd` → `script` → una riga non boilerplate di `code`, e un body solo-preambolo omette del tutto la riga.
- **`EXEC_TOOLS` era derivato dalla lista omnibus** (`run_code` presente, `code_run` mancante). Entrambi ora leggono `CODE_MODE_OMNIBUS_TOOL_NAMES` da `tool-names.ts`, così il classificatore exec, il detector PTC e la guida di retrieval non possono dividersi su un rename dell'host.

### Aggiunto

- **Sezione semantica sulla carta-turn** (`语义要点（LLM）:`), puramente additiva: gli errori restano per primi e verbatim, e con il tier spento il testo della carta è byte-identico a quello meccanico.
- `runtime/denoise/segment.ts` — taglia un turn sui confini di unità atomiche (una tool call non è mai separata dai suoi risultati), divide le unità sovradimensionate PER RIGA a profondità di parentesi/indentazione (nessuna finestra di sovrapposizione, mai dentro un oggetto JSON o uno stack), e separa i token `literal` da-tenere-verbatim (path, comandi, righe-errore, exit code, puntatori seq) dal `body` mandato al modello.
- `runtime/denoise/prompt.ts` — il contratto v2 a due sezioni (`【事实】` ≤8 righe verbatim, `【结论】` ≤3 righe, `- （无）` ammesso). La lista dei letterali è PER SEGMENTO, mai quella dell'intero turn.
- `runtime/denoise/validate.ts` — controllo deterministico: entrambe le sezioni presenti E ogni token letterale verbatim. Un miss degrada QUEL singolo segmento alla sua riga-meccanica; la carta non perde mai un path o una stringa di errore.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: dispatch su ogni `tool/result` durevole, concorrenza limitata, dedupe per chiave-segmento, cache immutabile per-segmento, `awaitTurn(turn, budgetMs)` che aspetta solo i segmenti RESIDUI, e abort su dispose della sessione.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — la cucitura `session/event` e la piegatura dei parametri (clamp + "abilitato richiede anche un endpoint fold configurato").
- `DigestStore.putImmutable()` — storage append-only: la stessa chiave viene saltata e contata, mai riscritta (nessun riassunto-di-riassunto, il costo di merge resta lineare nella lunghezza della storia).
- `planTurnTail()` / `landTurnTail()` — la separazione piano/atterraggio; `planAndPublishTurnTail()` resta come wrapper sincrono così il percorso di interruttore-off e ogni test esistente restano invariati.
- I record di decisione acquisiscono gli opzionali `semanticMs` / `waitedMs` / `failedSegments` (le righe più vecchie restano parsabili).
- `scripts/denoise-latency.mjs` — separa le sonde prefill (TTFT, `max_tokens=1`) e decode, p50/p95 in JSON, e il derivato `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` acquisisce `--with-semantics` (ask mock, asserisce che la carta si restringe ancora, gli errori restano verbatim e `waitedMs ≤ tailWaitMs + 150`) e `--assert-immutable` (l'input-model di un turn non contiene mai il testo di un turn precedente).

### Configurazione (namespace `sediment`, tutti spenti/neutri di default)

| chiave | default | significato |
| --- | --- | --- |
| `denoiseEnabled` | `false` | interruttore principale; richiede anche che `foldMode` nomini un endpoint |
| `denoiseTailWaitMs` | `2500` | budget che `turn/end` attende i segmenti RESIDUI (0–5000) |
| `denoiseConcurrency` | `2` | tetto chiamate in-flight (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | tetto dispatch per turn (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = l'endpoint fold, `main` = il modello di sessione |
| `denoiseChunkTokens` | `8000` | budget materiale per segmento (1000–16000) |
| `denoiseMaxChunks` | `4` | tetto chunk per turn (1–8) |
| `denoiseReasoningTokens` | `2000` | budget reasoning tenuto nel materiale (0–8000) |

## 0.18.0-rc.1 - 2026-12-01 (Versione preliminare)

### Corretto in questa versione preliminare

- **Le carte turn-tail non atterravano mai su Harness 0.2.x.** `Session.append()` rifiuta un append re-entrante da un osservatore `session/event` (`session append cannot reenter while another append is being published`), e l'esecutore sediment/turn-tail pubblicava il suo manifest + sostituzione in modo sincrono dall'osservatore `turn/end`. Una sessione reale ha registrato `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` due volte, scartando ogni volta una carta da 57.075 → 3.234 token (95%).
- La correzione è ordine, non policy: `src/runtime/append-defer.ts` rimanda la pubblicazione al microtask successivo (dopo che l'host ha azzerato il suo flag `appending`, ancora prima che il passo successivo derivi la storia). Entrambe le cuciture di scrittura lato-osservatore sono coperte — `turn/end` (piegatura rumore + carta-turn) e `compaction/end` (riscrittura del localizzatore del riassunto). Un task rimandato per sessione, errori instradati al sink fail-open esistente.
- Coperto da `tests/runtime/append-defer.spec.ts`: riproduce prima la guardia host, poi fissa l'ordine di atterraggio, la regola uno-per-chiave e il sink errori.

Digest per-turn → compaction assemblata (piano `turntail-compaction-takeover`), opt-in e spento di default.

### Aggiunto

- Nuovo engine entry `dsh-context-compression-improved/compaction`: sovrascrive SOLO `summarize`, eredita replay/marker-durevole/locking/prezzo/shrink da `@deepseek-ai/dsh-compaction-basic`. Il `name` della riga overlay si scambia su di esso solo mentre `digestEnabled` è true; la riga disabilitata resta byte-identica.
- Digest per-turn in background: ingest → denoise (rumore mascherato, errori verbatim) → chunking pair-safe → chiamate ausiliarie limitate → cache JSONL durevole keyata dall'insieme `Message.id`. Scatta dopo `turn/end`, coda depth-1, abortita su dispose della sessione.
- Assemblaggio al momento della compaction con un gate di copertura (`digestCoverageMin`), pass-through verbatim di un checkpoint di compaction esistente, tail errori verbatim, e una guardia di shrink che ricade sul summarizer Host invece di sottomettere un riassunto più grande.
- Comandi `/ctx-compact [dry|now|auto|status]` e `/ctx-digest [status|run [n]|pause|resume|clear]` (silenziosamente assenti su host senza la registry `commands`).
- Sei chiavi `sediment` persistite, tutte neutrali di default: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Note

- Un riassunto assemblato restituito è intenzionalmente SENZA MARCA (`llmStreamCall` assente): l'assemblaggio potrebbe aver fatto zero o parecchie chiamate al modello.
- `/ctx-compact dry` esegue zero scritture; `/ctx-compact now` bypassa la cache ma copia ancora un checkpoint esistente verbatim.

## 0.17.1 - 2026-12-01

- **Correzione packaging**: 0.17.0 aveva aggiunto `lib/**/*.css` alla whitelist `files`, violando l'invariante di `scripts/verify-release.mjs` "il selector non deve fare affidamento su asset CSS serviti separatamente" (la CI falliva proprio su quel gate) e spedendo un stylesheet inutilizzato (gli stili sono già inline in `lib/client.js`). La whitelist è revertita — la superficie di pubblicazione torna a 38 file / 13,7 MB.
- 0.17.0 resta su npm (stesso comportamento, un `style.css` innocuo); è deprecato con `npm deprecate` a favore di 0.17.1.

## 0.17.0 - 2026-12-01

Rinforzo del turn-tail subito dopo che 0.16.0 è uscito: un replay su corpus reale (`scripts/turntail-replay.mjs`) ha trovato quattro difetti, e il gate di trigger viene rimosso dal percorso di default — i 450k appartengono alla compaction globale dell'HOST, non alla compressione tail per-turn.

### Correzioni (trovate dal replay su corpus reale)

- **Nessuna carta su un modello reasoning**: `hasRichSurfaceBlocks` trattava i blocchi `reasoning`/`thinking` come contenuto ricco (classe immagine), quindi ogni carta falliva in aperto con `rich-blocks`. 521 su 577 messaggi assistant in una sessione locale reale portano un blocco reasoning — la feature non avrebbe mai fatto atterrare una sola carta lì. Il reasoning ora è un blocco NEUTRO (non ricco, e non parte della riga assistant della carta).
- **L'host risolve gli intervalli di sostituzione posizionalmente**: gli intervalli di `surfaceOp.replace` sono risolti con `indexOf(start)..indexOf(end)`, e `sourceEventSeqs` deve citare OGNI nodo in quella fetta posizionale. Un marcatore di sostituzione eredita la posizione di ciò che ha sostituito, quindi la lista dei nodi non è numericamente ascendente; la vecchia span di intervallo numerico perdeva user/messages iniettati e marcatori esistenti, e l'host rifiutava la carta. L'esecutore ora mantiene la tabella di posizione-superficie post-fold e pubblica sia la carta che ogni stub-rumore come fetta posizionale.
- **A1b si avvelenava da sé**: `isMidTurnForcedCompaction` contava gli eventi SENZA tag turn come "eventi di questo turn", quindi il manifest `compaction/prune` scritto dal taglio precedente veniva colpito dal marcatore del turn successivo; ogni turn seguente poi cedeva e il rumore smetteva di piegarsi. Ora contano solo gli eventi `data.turn === turn`.

### Modificato

- **Senza gate di default**: la compressione turn-tail gira su OGNI `turn/end` indipendentemente dall'indice del turn o dalla dimensione della finestra di contesto (semantica corretta dall'utente il 2026-12-01; spec A4 aggiornato). `floorFraction`/`floorCapTokens` diventano un freno OPZIONALE (default 0 = spento); lo spostamento `intent-gate` da 0.45 → 0.8 resta, che gatea il costo del canale narrativo.
- **Il pavimento di trigger era config morta**: entrambe le chiavi erano parsate, validate con schema e documentate, ma l'esecutore non le passava mai al gate. Un resolver (`resolveTurnTailFloor`) ora alimenta sia il gate sia il record di decisione.

### Aggiunto

- `scripts/turntail-replay.mjs`: replay offline di log di sessione reali (decodifica zstd multi-frame + il `foldSurface` dello stesso host per verificare la superficie turn per turn) con tre invarianti (lo span lascia davvero la superficie / limite di ritenzione rumore / righe-errore verbatim); ogni violazione esce con 1, e `--freeze` fa uno snapshot del corpus con un manifest sha256. Misurato su una sessione reale di 22 turn: 20 carte, 234,0k token risparmiati.
- I record di decisione ora portano `floor` / `liveTokens` / `contextWindow`, così una riga `below-floor` nomina il numero che l'ha bloccata.

## 0.16.0 - 2026-12-01

- feat(turn-tail): la compressione turn-tail atterra (piano turntail-fix). Nuovo `runtime/turn-tail/` (estrazione delta con le tre regole di ridondanza, pre-processing rumore cross-turn, compressione segmento, assemblaggio carta, decisioni gate/modo, un esecutore `planAndPublishTurnTail`) più `runtime/turntail-index.ts`. Ogni `turn/end` sostituisce gli eventi assistant/tool di quel turn con una singola `CCI turn 尾卡`: righe-errore verbatim per prime (famiglie `linePool` + exit code non-zero), poi segmenti read/write/exec/assistant, poi una nota a piè di ridondanza. La pubblicazione riutilizza la transazione comprovata `compaction/prune` + `surfaceOp: replace` attraverso i nuovi `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise): i promemoria di protocollo progress-union storici vengono piegati come rumore nello stesso passo di pre-processing delle letture storiche (883 caratteri / ~347 tok ciascuno; una sessione ne teneva sette in una volta). La piegatura gira su OGNI `turn/end` indipendentemente dal gate 450k e da tutti e tre gli interruttori (spec B6), tiene il più recente e lascia gli originali recuperabili per seq. progress-union stesso è intatto.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; finestra sconosciuta fallisce chiuso; la crescita sull'ultimo atterraggio deve superare 50k. `INTENT_GATE_FLOOR_FRACTION` passa da 0.45 → 0.8 con lo stesso tetto 450k.
- feat(config): cinque nuove chiavi `sediment` (`tailRoundsKept` 0-3 default 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), parsate strettamente.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` restituisce le decisioni recenti (incluse le ragioni di skip), persistite su `turntail-<session>.jsonl`.
- change(tail-trim): `landOldestTailTrimGroup` ora gira solo quando tail-trim è la modalità SELEZIONATA, e `sedimentTurnEnd` non ritorna più anticipatamente su `sediment.enabled === false` — la piegatura rumore deve ancora girare.

## 0.15.8 - 2026-11-25

- fix(ci): il gate lint è di nuovo verde, quindi il workflow di rilascio può effettivamente girare. Dodici errori facevano fallire `pnpm lint` da 815b870 e bloccavano `.github/workflows/release.yml` al suo passo-gate: due in `client/settings-section.tsx` (un initializer morto `= false` e un `catch` vuoto), tre import inutilizzati in `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`), e cinque cast `no-explicit-any` in `tests/runtime/source-kind-audit.spec.ts`. Nessun comportamento cambiato: il flag `ok` è ora semplicemente dichiarato senza initializer (ogni percorso lo assegna), il `catch` vuoto porta la sua ragione come commento, e il test legge l'oggetto già tipizzato `message.source` invece di castarlo via.
- fix(runtime): `registerCutsRoute` e `cut-index.ts` si caricano tramite import statici invece di `require()`. Il commento che asseriva una dipendenza circolare era obsoleto — `cut-index.ts` importa solo `node:fs` e `node:path` — e `writeFileSync` ora cavalca la lista di import `node:fs` esistente invece di essere prelevato pigramente al momento della troncatura.
- feat(ci): aggiunto `scripts/release-notes.mjs` (lo stesso generatore a zero dipendenze spedito dai repository standard a pacchetto singolo). Il passo ⑧ del workflow di rilascio lo ha sempre chiamato, quindi senza questo file la prima pubblicazione pilotata da CI sarebbe fallita dopo la scrittura su registry. La priorità di sorgente è `RELEASE-NOTES-v<ver>.md` > sezione `CHANGELOG.md` > messaggio di commit del tag, e un body sotto 80 caratteri o che combacia con un marcatore stub viene rifiutato.
- fix(ci): il workflow di rilascio ora impacka e pubblica da `packages/selector`, non dalla radice del repository. Il manifest di radice porta lo stesso `name` — è la superficie git-install, il cui `dsh.bundle.patch` punta dentro `packages/selector` — ma non ha campo `files`, quindi `npm publish` alla radice avrebbe spedito 349 file / 18 MB inclusi `.agents/plans/` e `.github/`, e senza `dsh.plugin.json` a livello radice il plugin installato non si sarebbe caricato. La superficie di pubblicazione è `packages/selector` (38 file / 13,7 MB). La radice resta deliberatamente non-private così `dsh install https://github.com/...` continua a funzionare.

## 0.15.7 - 2026-11-25

- fix(bundle): `registerCutsRoute` ora porta la guardia-duplicato-rotta (issue #11). `cordis.patch.yml` monta questo pacchetto su due righe, quindi `apply()` gira due volte contro un singolo `webServer`; il secondo montaggio collideva su `/endpoint/dsh-context-compression-improved/cuts`, lanciava `webserver: duplicate exact route`, e il catch che rilancia di `apply()` trasformava quello in una riga fallita, un'installazione rollbackata e una carta-impostazioni sola-lettura. Le altre cinque famiglie di rotte portavano già `isDuplicateRouteError`; cuts era l'unica senza. La correzione rispecchia le sue sorelle: guardia di registrazione singola, doppio canale direct/inject, duplicato trattato come successo, disposal `ctx.effect`, e i fallimenti non-duplicato declassati a warn così una rotta smontabile non può più portare giù l'intera riga.

## 0.12.1 - 2026-11-25

- feat(guide): la guida aggiunge il 4º passo "compressione e fold su endpoint locale diretto" (zh + en) — il canale dello stimatore sceglie "endpoint diretto compatibile OpenAI" + indirizzo endpoint (/v1) + modello piccolo (quel blocco è fornito solo in "modalità euristica TokenPilot"); i due livelli di endpoint del fold a fine-turn (tier alta produttività ≤2K / tier stabilità 2~8K) passano da `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`; restando su "modello host" la compressione e la conversazione condividono provider/modello, e ogni taglio per-turn consuma token di conversazione. Il corpo dei primi 3 passi resta verbatim invariato.
- feat(guide): la voce "Rivedi la guida" si sposta dal fondo della pagina impostazioni a sotto titolo e descrizione, prima dei suggerimenti, e viene renderizzata costantemente (prima compariva solo dopo la chiusura). Il marcatore di salto e la semantica della shell in dieci lingue restano invariati (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide): guida al primo utilizzo (3 passi) — tutorial a tre passi in cima alla pagina impostazioni: tier di compressione (equilibrato / risparmio / PTC; skeleton di codice, sedimentazione fine-turn, riassunto intenzione a fine-turn sono interruttori ortogonali, solo la soglia Auto Compact si lega al tier), strategia di congelamento del primo giro (la sessione si congela appena osservata a runtime per la prima volta, "nessuna reazione nella sessione attuale ≠ salvataggio fallito"; la sedimentazione ritira i messaggi originali dalla vista conversazione, recuperabili tramite il numero-progressivo nella carta), letture del monitor (risparmio netto / lordo / negativo nel pannello fluttuante, hit-rate della cache e stima del costo; la voce "statistiche di risparmio (questo processo)" nella pagina impostazioni è vuota prima del primo taglio). Riaccesso costante in fondo.
- feat(guide): la shell della guida porta dieci lingue integrate (zh·en·ja·ko·fr·de·it·ru·es·pt), preleva i termini in base a `<html lang>`, ricade su en se non riconosciuta; il corpo dei passi è zh/en, le altre lingue ricadono su en senza lasciare vuoti. Sia Skip sia "Inizia a usare" scrivono `dsh.guide.context-compression.skipped` — dopo averla vista non riappare più automaticamente, dopo il salto la si può riaprire dal fondo.
- Il componente guida `packages/selector/src/client/guide.tsx` è una copia generata di `mine-dsh-plugins/_tools/guide-kit/guide.tsx` (in cima c'è un banner "non modificare a mano"); nove plugin propri condividono lo stesso set di interazioni, e sia l'iniezione di stili sia l'accesso allo storage passano interamente per capability-detection + try/catch.
- Totale: 899 test / 899 passati / 1 saltato.

## 0.11.4

- i18n: aggiunta la locale portoghese (pt-BR) — dizionario runtime (`Português (Brasil)` nella lista lingue del selector), metadati pacchetto `locale/*.json` per tutte e dieci le lingue, mirror README/CHANGELOG e link di navigazione bidirezionali.

## 0.11.3

- Corretto il rumore degli avvisi di registrazione multilingua: `addLanguage`/`register` quando colpiscono una registrazione duplicata ora saltano benignamente (come media-lens).
- Corretto un errore di tipo lato server: `candidates[0]` sotto `noUncheckedIndexedAccess` è `string | undefined`, cambiato a tupla `as const`.

## 0.11.2

- Superficie terminale (dsh-tui / pannello comandi Desktop stessa origine): superficie di sola-lettura delle impostazioni di compressione (status).

## 0.11.0 - 2026-11-07

- sediment: sedimentazione fine-turn (default SPENTA, gate `sediment.enabled`) — sostituzione atomica dell'intero turn con tre guardie (solo reason=completed / stratificazione per qualità del riassunto: closing ≥ floor → closing, altrimenti fold-model, altrimenti solo meccanico / round tail sempre mantenuto), pool di protezione a livello di riga (signals.ts, 0,4% di dimensione per recall 100% delle righe-errore), riga-maschera per le grandi letture e le scritture di file (manifest-prima, gutter-scheletro), guardia del costo di riscrittura (risparmiato ≥ riscrittura-tail × ratio; difesa community contro ri-pagamento 1:15), prova di accorciamento prima di ogni pubblicazione, e `publishSettledCard()` che riutilizza la superficie di rilascio tail-trim gated-by-generazione. Short-circuit di aging consapevole di PTC (runner omnibus registrato + nessuna famiglia di scrittura diretta osservata ⇒ aging superseded basato su regole disabilitato, solo mentre sediment è acceso) e un anello di feedback negativo K=5 che si stringe in modalità conservativa (guardia riscrittura ≥5x, tagli solo grandi freschi). Canale fold (fold-router.ts): endpoint LAN a strati ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K rifiutato, profondità coda 1, retry 0, max_tokens 400; riga di osservabilità `context-compression sediment fold (…): tier=… ok=… latencyMs=…` consumata da scripts/sediment-latency-report.mjs (p50/p95/p99). L'atterraggio è inchiodato contro la vera busta-eventi durevole (tests/runtime/sediment-real-shapes.spec.ts).
- shallow: primitive di coppia upgrade-discard — `type(path)` picker di campione di testa O(1) (≤2KB, classificazione a cinque forme), `skeleton` con checkpoint diviso (path/copertura/ref/impronta-di-struttura, mai scartabile) + body, `discard(ref)` con guardia di copertura ad asimmetria di direzione (fully-read ⊇ copertura-skeleton ⇒ rifiuta), piè-di-pagina sibling-pair sulle letture complete, retrieve-come-undo; gli scarti iniziati dal modello sono registrati a parte (`component: shallow-discard`) così l'anello di feedback non li conta mai male.
- ui: riga impostazioni (stessa sezione di codeSkeleton, nove locali), blocco sediment del monitor (tagli / motivo conservativo), testo di divulgazione del pannello per la rimozione visibile-in-superficie; template di patch preset didattico su docs/shallow-teaching-preset-template.md (a livello di preset, zero iniezione per i preset non-PTC).
- gates: engines/peers di radice migrati alla forma-a-range (`>=0.1.1-rc.2 <0.3.0`) con il check di forma-range di verify-release; la spec package-contract single-sourced da scripts/hosts.mjs; gli engines a range sono accettati dall'host 0.2.1-rc.5 in un'installazione live dove 15+ plugin a forma-enum vengono saltati.

## 0.10.2 - 2026-10-28

- fab: la persistenza della posizione della palla fluttuante del monitor passa a frazione-di-viewport ({fx,fy}, 4 decimali) — promessa di segui-l'angolo su riavvio/massimizzazione/cambio di risoluzione, sostituendo il modello a pixel-assoluto che solo *sembrava* a posto perché il clamp-del-resize lo teneva sullo schermo. Gli archivi legacy {x,y} si normalizzano al caricamento (zero migrazione). Il modulo puro di layout `src/client/fab-pos.ts` è byte-identico a quello di dsh-browser-cdp (disciplina di sincronia doppia-faccia); fissato da fab-pos.client.spec.ts (6) + spec riscritte sulla posizione monitor-fab (persistenza di frazione / normalizzazione legacy / ri-derivazione su resize).

## 0.10.0 - 2026-10-24

- hosts: addendum di enum a livello-dichiarazione per 0.2.1-rc.3 (18 rc; zero diff sul piano-contratto secondo l'analisi-sorgente dell'host) — spedito insieme alla feature statistiche qui sotto.

- stats: pannello per-sessione e persistenza — la statistica del risparmio a tre livelli di misura (cruscotto dello stock / cumulato integrato su N call / stima di risparmio ponderata per cache) finisce in SQLite (`~/.dsh/storages/dsh-context-compression/stats.sqlite`, doppia guida: better-sqlite3 opzionale → `node:sqlite`, degrado visibile in assenza); i claims si registrano idempotenti con chiave primaria composta (session_id, seq assoluto, kind, component, basis) (asserzione di difesa dalle doppie lezioni di BC #2671), il testo originale e il testo libero non entrano mai nella persistenza; correzione della contabilità di recall (offset converge sulla superficie sopravvissuta, il ripiegamento negativo a stessa basis calcola a−(b+R) con limite inferiore −b, la protezione-sfratto del buffer circolare difende le voci lunghe); riempimento retroattivo del comportamento dai jsonl delle vecchie sessioni (prima la superficie-servizio sessionQuery + ricaduta a decodifica-di-generazione sola-lettura, schedulazione a chunk, livello-idrico idempotente, mai una scrittura sui file-di-sessione); nuovo endpoint paginato del pannello `GET /savings/sessions` (i contratti /savings e /monitor restano congelati); comandi di controllo live del pannello `/ccip` (rows/mode/session/flush/backfill, l'iniezione opzionale di commands è sicura su sei linee); nuove chiavi-pannello in 9 lingue e sostituzione del testo "azzeramento al riavvio"; sanificazione dell'errorMessage dell'audit a prima-riga + troncamento (il testo libero non entra nella superficie di persistenza).

## 0.9.0 - 2026-10-08

### Aggiunto

- **Una versione per ogni linea Harness**: 0.9.0 è un'unica release che serve tutti i 15 rc
  da 0.1.0-rc.2 a 0.2.0-rc.2 (sei linee host). Lo schema di dist-tag per linea è ritirato —
  dopo la pubblicazione `latest`, `dsh-0.1.2`, `dsh-0.1.5`, `dsh-0.1.7` e `dsh-0.2.0`
  punteranno tutti a 0.9.0.
- **Vita delle impostazioni a tre generazioni**: all'avvio il plugin rileva quale faccia
  delle impostazioni espone l'host — il servizio legacy `settings.register` (0.1.0-0.1.5)
  oppure la config volatile gestita dal loader + `configForms` (0.1.7+/0.2.0) — e arma solo
  la superficie client corrispondente (`settings.section` vs `configForms`), più la card
  `plugins.bundle.config` su 0.1.7+.
- **Ponte delle impostazioni**: sulle linee legacy gli strumenti leggono e scrivono tramite
  un namespace di impostazioni scrivibile in lease (risultati degli strumenti incapsulati);
  sulle linee moderne leggono direttamente il documento configForms e le scritture del ponte
  rispondono 409 by design.
- La card `plugins.bundle.config` renderizza il componente impostazioni completo tramite un
  `useCompression` costruito per closure (la catena di dettaglio del pacchetto non ha
  hookContext, quindi l'iniezione di hook a livello di entry non è disponibile lì).

### Corretto

- La sonda di generazione non mette più in cache una risposta provvisoria al momento del
  wire: l'assenza del servizio impostazioni durante la composizione delle row (prima che
  esistano i servizi host) viene ri-risolto quando il servizio si inietta davvero — il
  braccio lease legacy era prima morto su 0.1.0.
- Il validatore tail-trim confronta il source kind della sostituzione con lo scrittore
  governato dalla generazione invece che con un id plugin hardcoded, e non rifiuta più il
  proprio output legacy incapsulato.
- Il braccio client configForms risolve il servizio dalla proprietà `.configForms` del
  Context proprietario iniettato; usare il Context nudo come handle faceva restituire
  `undefined` a `get()` e il confine di slot dell'host abdicava la sezione impostazioni in
  una cella morta su 0.1.7.

### Modificato

- Tutti i range peer `@deepseek-ai/dsh-*` e `engines.dsh` enumerano esplicitamente i 15 rc,
  così nessun cancello engine/peer blocca l'installazione su qualunque linea host.


## 0.8.0-beta.1 - 2026-09-30

### Modificato

- Linea di compatibilità Harness 0.2.0: tutti i 23 intervalli di peer `@deepseek-ai/dsh-*` sono
  passati a `>=0.2.0-rc.1 <0.2.1-0`, e `engines.dsh` segue in tutti e tre i manifesti (radice,
  pacchetto selettore, manifest del plugin). `publishConfig.tag` diventa `dsh-0.2.0`; la linea
  0.1.7 resta servita da `dsh-0.1.7` (ora `0.7.0-beta.1`), le linee 0.1.5/0.1.2 dai propri
  dist-tag.
- 39 dei 41 override bloccati e 46 delle 48 dev-dependencies passano a `0.2.0-rc.1`;
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) e `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`) conservano il loro blocco — nessuno dei due pacchetti ha una release sulla
  linea 0.2.0.
- Porte di rilascio riorientate: il pin harness dell'e2e con installazione pacchettizzata ora
  clona l'albero ufficiale `dsh-v0.2.0-rc.1` (`4878cdab`), e il test di contratto degli
  artefatti costruiti asserisce lo slot client `configForms` (rinominato da `settingsScope`
  sulla linea 0.1.7).

## 0.6.5 - 2026-09-29

### Corretto

- Allineamento delle dev-dependencies alla linea Harness 0.1.7: 46 delle 48 `@deepseek-ai/dsh-*`
  dev-dependencies passano dal pin preciso `0.1.5-rc.2` al pin preciso `0.1.7-rc.2`,
  e `pnpm-lock.yaml` è stato rigenerato da un albero pulito. Typecheck, build, test, lint e
  `verify:release` girano ora contro la vera baseline 0.1.7-rc.2 invece di validare le
  adattazioni 0.1.7 su input 0.1.5 (un verde falso). Due pacchetti non hanno alcuna release
  sulla linea 0.1.7 e conservano i valori bloccati all'installazione:
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) e `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`). `react-dom` ottiene una dev-dependency esplicita `^18.2.0` così che una
  risoluzione pulita non possa abbinare React-DOM 19 a React 18 nelle suite di test.
- La cucitura delle impostazioni dell'host di test è stata ricostruita contro il vero host
  0.1.7: `SettingsProvider` non esiste più in `@deepseek-ai/dsh-settings` (sostituito dai
  `SettingsForms` dichiarativi), mentre il plugin conserva la lettura legacy
  `ctx.settings.get(ns)` come fallback alla forma dell'host. Le spec montano ora una copia
  vendored del provider 0.1.5-rc.2 (`tests/helpers/legacy-settings/`) per esercitare esattamente
  quel fallback, e il registrar dei namespace legacy restringe il servizio alla cucitura. Il
  test live del harness DeepSeek registra il provider attraverso la cucitura dell'adattatore
  0.1.7 invece del plugin autonomo `llm-deepseek` rimosso.
- Adattamenti dei test emersi dalla vera baseline: le fixture del motore di compaction passano
  `headroomTokens: 0` (0.1.7-rc.2 imposta per default un headroom di compaction di 65536 token,
  che ingoia le finestre di sonda da 1k token delle fixture), e l'asserzione degli asset dei
  risultati strumento segue la forma di messaggio di primo livello `role: 'tool'` (nessun
  blocco di contenuto `tool-result` avvolgente).
- Porte di rilascio ribloccate sulla release ufficiale 0.1.7: `verify-release.mjs` e l'e2e
  pacchettizzato asseriscono ora peer del selettore `>=0.1.7-rc.1 <0.2.0-0`, e il clone
  ufficiale del harness dell'e2e pacchettizzato asserisce il tag `dsh-v0.1.7-rc.2`
  (commit `477b4f42`, albero `e3e63253`).
- `packages/selector/dsh.plugin.json` ora riporta la versione di rilascio (0.6.5; ogni 0.6.x
  precedente la spediva congelata a 0.1.0) e dichiara l'onesto intervallo del motore
  `>=0.1.7-rc.1 <0.2.0-0`.
- Il debito di lint dagli adattamenti manuali 0.6.3 è stato estinto: import/locali inutilizzati
  rimossi in `src/index.ts`, `src/client/index.ts`, `src/pruner.ts` e tre spec host; la
  scansione dei residui di staging della generazione in corso ora è limitata allo store della
  spec stessa, così che una spec che pubblica in parallelo non possa farla fallire.

## 0.6.4 - 2026-09-26

### Corretto

- Il binder di locale del client è eager: cambiare la locale dell'host ora ri-renderizza
  l'interfaccia delle impostazioni di compressione senza un remount.
- Rilasciata da uno stash e mai committata su alcun ramo (l'albero di lavoro che l'ha
  pubblicata è andato perso); compat/0.1.7 ha ripristinato il contenuto esatto in 0.6.5 e l'ha
  verificato byte per byte contro il tarball del registry prima di continuare.

## 0.5.4 - 2026-09-20

### Corretto

- La superficie di installazione dichiara `@deepseek-ai/schemastery` come dipendenza runtime. Il
  runtime pacchettizzato la importa incondizionatamente (`import z from '@deepseek-ai/schemastery'`
  in `packages/selector/lib/index.js`, `lib/pruner.js` e `lib/advisor-state.js`), ma 0.5.3 non la
  dichiarava da nessuna parte leggibile da un'installazione consumatrice: il manifest radice
  spedito elencava solo `@huggingface/tokenizers` e `js-yaml`, e
  `packages/selector/package.json` la dichiarava come peer, che nessun gestore di pacchetti
  consulta per un pacchetto annidato che installa. La risoluzione dipendeva quindi da un
  pacchetto installato non correlato che issasse `@deepseek-ai/schemastery` nel profilo. In
  un'installazione pulita l'import ricadeva nel fallback dei moduli condivisi dell'installazione
  Harness in `$DSH_HOME/profiles/node_modules`; quando quel fallback non conteneva alcun
  pacchetto costruito, ogni voce di plugin falliva il caricamento e l'host si avviava senza lo
  strato Bundle. Entrambi i manifesti ora bloccano `3.18.2`, la versione contro cui questa
  release è costruita e testata, e il pacchetto selettore non rivendica più un obbligo di peer
  che non ha.

### Aggiunto

- `verify:release` deriva le dipendenze della superficie di installazione dagli identificatori
  nudi importati dai file del runtime pacchettizzato, invece di nominare a mano
  `@huggingface/tokenizers` e `js-yaml`. Quali pacchetti viaggiano con il plugin e quali
  fornisce l'installazione Harness è una lista rivista, e un import il cui fornitore non è in
  alcun manifest fa fallire la porta con il nome mancante. La porta è stata aggiunta come
  controllo negativo contro i manifest non corretti, dove falliva su `@deepseek-ai/schemastery`.

## 0.5.3 - 2026-09-20

### Corretto

- La patch del Bundle non imposta più il flag della rotta di review ritirata. `reviewQueueRoute`
  era stata rimossa dallo schema Config del plugin quando la gate di review è stata ritirata,
  ma era rimasta in `packages/selector/cordis.patch.yml`, dove pubblicizzava una rotta che non
  può mai registrarsi. Gli host oggi tollerano la chiave sconosciuta (il plugin si carica e
  serve — verificato su un host live), quindi è un difetto di configurazione stantia piuttosto
  che una rottura, ma romperebbe su qualsiasi host che validi rigorosamente la configurazione
  dei plugin.
- Gli artefatti generati sono bloccati su LF (`packages/selector/lib/** text eol=lf`). Con
  `core.autocrlf=true` ogni checkout riscriveva i `lib/**` committati in CRLF, così che ogni
  cambio di ramo o merge lasciava l'intera directory degli artefatti segnalata come modificata
  con differenze di solo EOL. Nulla è mai stato committato da quello stato, ma rendeva ogni
  albero sporco all'apparenza e poteva nascondere una vera modifica a un artefatto.

### Aggiunto

- Un pin di contratto a controllo negativo sulla patch del Bundle: fallisce quando una chiave di
  configurazione ritirata è impostata nella patch (asserito sulle righe che impostano chiavi,
  così il commento esplicativo può ancora nominare la chiave), e richiede che il flag live
  `estimatorCatalogRoute` resti cablato.

### Test

- Il contratto del posto client blocca anche la degradazione su host più vecchi: un host che
  non dichiara il posto rifiuta la registrazione al confine dello slot, e `apply()` deve
  ingoiarla e avvisare invece di trascinare giù con sé ogni voce di impostazioni.

## 0.5.2 - 2026-09-20

### Modificato

- La pipeline di review con cancello umano (beta) è **ritirata**. La sua semantica è sostituita
  dal consiglio: il modello di beneficio prezza ancora ogni passata come UNA mutazione fusa,
  ma la banda che calcola (`profitable` / `high-impact` / `slow-payback` / `unpriceable` /
  `not-worth-it`) è ora pubblicata come record di audit `reduction-advice` e istantaneizzata
  sulla rotta del report dell'advisor — non trattiene, ritarda o riscrive mai una riduzione. La
  gate contraddiceva il requisito stesso della funzione (una riduzione non deve mai bloccare
  l'elaborazione automatica) e, con i default spediti (`reviewMode` attivo più una soglia
  high-impact di 4.000 token contro un trigger fresh di 8.192 token), dirottava il 100% di un
  lotto fresh verso la review umana, lasciando il percorso automatico di fatto spento per chi
  l'avesse attivata. Le soglie del consiglio sono ora costanti di modulo (α `0.1`, high-impact
  `4.000` token): nulla agisce su di esse, quindi non sono più impostazioni.
- Ritirati con la gate: la coda di review e il suo adattatore `storageDomain`, il registro a
  livello di processo, le rotte HTTP `review-queue` / `review-decide` e il flag di deployment
  `reviewQueueRoute`, il pannello client `shell.overlay`, le chiavi di impostazioni
  `reviewMode` / `reviewTimeoutTurns` / `cacheHitDiscountAlpha` / `reviewHighImpactTokens`
  e il tipo di audit `review-outcome`. Le quattro chiavi di impostazioni restano ACCETTATE e
  IGNORATE da entrambi i decodificatori — un documento esistente (quello live porta
  `reviewMode: false`) si carica ancora e rende ancora la sua scheda di impostazioni — e non
  raggiungono mai la policy risolta. La rotta di sola lettura `GET .../advisor-report` serve
  inoltre `lastAdvice`.

### Aggiunto

- Pin di regressione per il ritiro: una spec di integrazione host guida esattamente le
  impostazioni che dirottavano tutto (`reviewMode: true`, `reviewHighImpactTokens: 1`) e
  asserisce che il lotto fresh ATTERRA, descritto da un record di consiglio `high-impact`; una
  spec di contratto di deprecazione blocca accept-and-ignore per le chiavi ritirate sia sul
  parser runtime sia sul decodificatore browser.

### Rollback

- Reinstallare l'ultima release che spedisce ancora la gate: `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  poi `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Corretto

- La composizione concorrente dell'overlay di preset di una stessa identità non fallisce più
  su Windows. La pubblicazione ora è serializzata per percorso di destinazione, e quando la
  rinomina atomica perde comunque la gara si conferma che la destinazione porti già la chiave
  permanente `{mtimeMs, size}` del file di staging prima che la pubblicazione riporti successo.
  Windows `MoveFileEx` riporta la gara persa come `EPERM`/`EBUSY` dove il `rename` POSIX
  sostituisce semplicemente la destinazione, il che faceva lanciare `standingKeyFor()` durante
  l'avvio concorrente delle sessioni. Una destinazione che non corrisponde fallisce comunque
  rumorosamente, così una generazione riutilizzata in silenzio resta vietata.
- Riparazioni a porte di rilascio e test che nascondevano questo e altre porte rosse
  preesistenti: identificatori stanti e una ragione di audit ritirata negli smoke pacchettizzati,
  un'attesa di client-inject stantia e trappole di spawn solo-Windows (`git` e gli script
  `node -e` multilinea erano instradati attraverso `cmd.exe`, che riscriveva i loro argomenti).

## 0.5.0 - 2026-09-20

### Aggiunto

- Relevance advisor consultivo (solo statistiche e suggerimenti, spento per default): a ogni
  confine di turno una passata fire-and-forget riassume la semantica della tail-task della
  sessione dall'evento `todo/write` più recente (con fallback sul recente testo utente),
  assegna in modo incrementale punteggi di rilevanza contenuto-e-commenti ai candidati storici
  di risultati strumento rispetto all'attività corrente, e calcola una cifra di decadimento del
  prefisso (media di rilevanza pesata per pressione di caratteri). I vecchi segmenti a bassa
  rilevanza vengono marcati `recertified` come suggerimenti per future decisioni di
  aggressività della history — nulla li consuma in questo giro, e l'output dell'advisor non può
  mai sopprimere, ritardare o riscrivere alcuna riduzione destinata ad atterrare (bloccato da
  un test di invariante dedicato). Configurazione tramite le chiavi di impostazioni
  `presetOptions.advisor*` (`advisorMode` `''|'host'|'direct'`, default `''`; il canale direct
  riusa l'endpoint dell'estimatore; `SideChannel` ha ottenuto un parametro opzionale di
  override così che il trasporto dell'estimatore sia condiviso senza condividere la sua
  configurazione). Osservabilità: nuovi record di audit `advisor-outcome` (senza contenuto, uno
  per fase: summary / scoring / decay) e una rotta HTTP di sola lettura
  `GET .../advisor-report?sessionId=` (flag di deployment opzionale `advisorReportRoute`,
  sullo stampo delle rotte di review). L'interfaccia client è volutamente assente in questo giro.

## 0.4.0 - 2026-09-20

### Corretto

- Il plugin non dipende più dall'id del modello instradato: ogni gate di pianificazione decide
  ora sulla base dei caratteri (code point Unicode via `characterPressure` / `pressureCost`)
  invece dei conteggi esatti del tokenizer, così che una rotta senza tokenizer incluso (il
  `deepseek-flash` live) faccia atterrare di nuovo le riscritture invece di saltarle in
  silenzio. Le soglie di token conservano nomi e valori (convertiti con la convenzione
  documentata 4.0 chars/token, baseline del profilo congelata intatta); le cifre di token
  diventano telemetria, etichettate onestamente dal nuovo campo `measurementBasis` sui record
  di audit di riscrittura (`exact-tokenizer` vs `characters`, con
  `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'` quando derivato).
  Rollback: `git revert 7a1972a` ripristina le gate a tokenizer esatto come un'unica unità;
  confermare prima che nessuna modifica successiva abbia reintrodotto una spaccatura per id
  modello che dipenda da questo commit.

### Aggiunto

- Prezzatura del beneficio a livello di lotto (R1): una passata di review è prezzata come UNA
  mutazione fusa — la penalità di riempimento del KV-cache di coda si paga una volta per lotto
  invece che per candidato, così che lotti reali (5×50k con una coda da 64k) raggiungano la
  banda automatica invece di cadere tutti.
- Mappatura delle righe degli eventi originali (R9a): la normalizzazione terminale restituisce
  righe ripiegate che portano ciascuna il loro numero di riga dell'evento originale in base 1;
  `retrieve` legge gli eventi grezzi, quindi gli intervalli stampati si risolvono sulle righe giuste.
- Scheletro dei documenti e conservazione universale della prosa (R8/R8b): i documenti
  strutturati conservano titoli, prime/ultime righe di sezione, inizi di elenchi e intestazioni
  di tabelle; ogni altro testo non codice conserva testa E coda con un marcatore di intervallo
  di righe R9 (la prosa prima veniva troncata solo in testa).
- Ripiegamento della ricerca a due livelli (R10, corregge D8): un localizzatore L1 senza perdita
  per file più una quota di contenuto L2 a riempimento d'acqua.
- Ripiegamento di frequenza non adiacente (R11): le ripetizioni esatte separate (fino all'8,37%
  dei grandi risultati) si ripiegano sulla prima occorrenza più un marcatore conteggiato.
- Segnaposto per stringhe lunghe (R12): i blob base64/hex/UUID diventano riassunti di lunghezza
  con un prefisso di riconoscimento di 16 caratteri.
- Riduzione HTML in due stadi (R13, corregge D9): `html-slim` poi `html-skeleton`, allineati
  per riga così che i numeri di riga originali sopravvivano.
- Ancoraggi R9b: le maschere contigue citano gli intervalli di riga originali, le maschere
  sparse riportano `lines 1-N scanned, K kept`, e ogni suggerimento di retrieve porta un
  `{"ref":…,"start_line":N,"max_lines":80}` incollabile.
- Censimento dei documenti: i riassunti dei documenti omessi elencano i titoli di sezione
  invece di un costante istogramma `0 error, 0 warn, N info`.

## 0.3.1 - 2026-09-18

### Modificato

- Il pacchetto runtime è stato fuso nel pacchetto selettore: una sola installazione porta tutta
  la pila, la radice del repository è la superficie di installazione (`name`, `main`, `types`,
  `exports` con `./pruner` e `./invariant`, `dependencies`, `dsh`), e toolchain, script e CI
  sono stati trasferiti al pacchetto unico. La registrazione verificata del catalogo
  dell'estimatore (doppio prefisso, attivazione a due canali custodita, risoluzione del
  servizio per richiesta, righe di ciclo di vita visibili) è stata replicata su questa linea
  con una custodia lato host; lo schema delle impostazioni che `ab2175a` aveva degradato a
  `z.any()` è ripristinato, così che i default Custom quotidiani vengono di nuovo pubblicati.
- Adattamento al DeepSeek Harness ufficiale `v0.1.5-rc.2` su questo ramo. Tutte le
  dev dependencies `@deepseek-ai/dsh-*` e il set di host e2e bloccati passano da `0.1.1-rc.2` a
  `0.1.5-rc.2` (cordis `4.0.2`, schemastery `3.18.2`), compresi i nuovi pacchetti divisi
  (`dsh-session-projection`, `dsh-session-persistence`, `dsh-atomic-write`, `dsh-home-paths`,
  `dsh-sandbox` e correlati) e lo stack client `dsh-client-store`.
- Le operazioni di sostituzione di superficie ora usano la forma v3 `startSeq`/`endSeq` con
  valori `SessionSeq` brandizzati; i manifest `compaction/prune` conservano i campi durevoli
  `start`/`end`. Gli eventi vengono risolti dai nodi di superficie tramite lookup per seq
  invece che per indicizzazione dell'array.
- Il bundle client non importa più la rimossa `@deepseek-ai/dsh-client-runtime`: i tipi delle
  impostazioni ora provengono da `@deepseek-ai/dsh-client-ui-settings` e le fusioni degli hook
  di sessione da `@deepseek-ai/dsh-client-ui-session`. `engines.dsh >=0.1.5-alpha.1 <0.2.0-0`
  è dichiarato in entrambi i manifest dei pacchetti e in `dsh.plugin.json`.
- Harness 0.1.5 non espone più al browser l'`agentPreset` della sessione, quindi il client non
  può più rilevare le sessioni Minimal-only; il selettore resta selezionabile e il vecchio
  banner di indisponibilità è irraggiungibile.
- Batterie di test aggiornate alla semantica 0.1.5: gli avvii dei plugin cordis richiedono
  `.await()`, il Token Meter richiede un `SessionProjectionRegistry` montato, gli eventi
  assistant portano `stream: []`, e i namespace delle impostazioni sono semplici stringhe.

### Corretto

- La scheda dell'estimatore non richiede più una chiave API sul canale host del Harness.
  Scegliere il canale host mostra i menu a tendina live provider/modello, nomina la rotta che
  girerebbe davvero (override esplicito, altrimenti il default di sessione), e non rende né un
  campo chiave né un secondo input manuale del modello: URL di base, campo di testo del modello
  e la chiave in sola scrittura appartengono al solo canale dell'endpoint diretto.
- Le scritture di `presetOptions` sono indirizzate per percorso. Scrivere l'intera sezione la
  sostituiva, così che toccare un secondo campo dell'estimatore (un provider, un modello, un
  endpoint) cancellava `estimatorMode` e ogni override adiacente — spegnendo in silenzio
  l'estimatore mentre il pannello riportava un salvataggio riuscito. Ora ogni campo scrive solo
  sé stesso, `undefined` cancella esattamente il campo che nomina, e la lettura di conferma
  valida lo stesso insieme di campi invece del solo modo.
- Nuova copertura: `packages/selector/tests/preset-options-write.client.spec.ts` (scritture a
  portata di percorso, conservazione degli adiacenti, cancellazioni esplicite, patch no-op,
  segnalazione di scritture non committate) e
  `packages/selector/tests/estimator-channel.client.spec.tsx` (campi per canale, menu a tendina
  del catalogo, fallback manuale).


### Aggiunto

- Nuovo profilo `tokenpilot-inspired`: una matrice di capacità ispirata al paper TokenPilot
  sovrapposta alle soglie Balanced, selezionabile esplicitamente dall'interfaccia delle
  impostazioni; ogni profilo preesistente conserva una policy risolta identica byte per byte
  (imposta da un golden test con baseline catturata).
- Deduplicazione byte-identica dei risultati strumento ripetuti: un duplicato sovradimensionato
  è sostituito da un puntatore all'evento originale append-only della prima occorrenza
  (`dedupe-pointer`), con un indice SHA-256 per sessione (evizione per ordine di inserimento
  su 2.048 voci, solo metadati hash+seq).
- Guardia di nessun risparmio netto: le sostituzioni il cui testo non è più piccolo
  dell'originale vengono rifiutate anche quando il tokenizer esatto riporta un risparmio di token.
- Esenzione per il recupero: l'output dei tool di recupero è permanentemente esente da ogni
  passata di riduzione tramite un insieme unificato di esenzioni per sessione, impedendo
  l'oscillazione compressione-ripristino.
- Localizzatore del riassunto Auto Compact: dopo `compaction/end`, il checkpoint del riassunto
  atterrato ottiene un blocco Exact Sources (intervallo di seq in ombra, file di spill, file
  toccati) così che i dettagli riassunti restino recuperabili; saltato se non localizzerebbe
  nulla di concreto.
- Semantica dello stato di lettura: una lettura storica il cui file è stato poi mutato è
  `superseded` e prende il piccolo segnaposto dell'intero risultato; un clustering opzionale
  error/warn/info delle righe omesse viene aggiunto ai segnaposto storici.
- Estimatore opzionale di utilità residua (tre canali: off / modello host del Harness /
  endpoint diretto compatibile OpenAI) con backoff esponenziale per sessione, timeout rigoroso,
  verdetto consultivi consumati dalla successiva passata di pressione, e audit
  `estimator-outcome` solo numerici. La scheda dell'estimatore appare solo mentre il nuovo
  profilo è selezionato; la chiave API è in sola scrittura nelle impostazioni e non entra mai
  nella policy congelata, negli audit o nei log.
- Nuovi record di audit: `summary-locator` e `estimator-outcome`; il record di riscrittura
  copre la deduplicazione tramite il riduttore `dedupe-pointer`. Le allowlist dei campi di
  audit sono invariate.
- Testi in cinese semplificato e inglese per il nuovo profilo e la scheda dell'estimatore;
  copertura unitaria e golden sotto `packages/runtime/tests/tokenpilot/`.

- Gate ortogonale di compressione a scheletro di codice (`codeSkeleton.enabled`, spento per
  default): la prima esposizione di un risultato strumento di codice sorgente fresco e
  sovradimensionato può conservare uno scheletro di import e dichiarazioni con corpi elisi e
  righe di errore preservate, ricadendo sulla potatura della testa originale. La gate è
  indipendente da ogni profilo e vincolata alla misura con tokenizer esatto.
- Interruttore nell'interfaccia delle impostazioni per la gate, nella sezione delle impostazioni
  del selettore, con testi in cinese semplificato e inglese.
- Parità di decodifica browser/runtime per la nuova sezione, test di contratto di conferma in
  scrittura per `saveCodeSkeleton` e un'estensione della matrice di parità dell'intero documento.

### Modificato

- Aggiunta una baseline flat-config ESLint (`pnpm lint`, imposta in CI) e un ciclo TDD
  `pnpm test:watch`; rimossi import morti e induriti due percorsi di errore emersi dalla
  baseline di lint.
- Questo repository è ora mantenuto come fork migliorato di
  `WilliamShi666/dsh-context-compression-selector`; la documentazione viene spedita in inglese,
  cinese semplificato, giapponese e coreano.

## 0.1.0 - 2026-09-03

### Aggiunto

- Release stabile dell'integrazione del tokenizer DeepSeek V4 Flash Vision per
  `deepseek-v4-flash-vision-exp`, compresi il conteggio esatto del testo e stime limitate dei
  token delle immagini.
- Soglia Auto Compact configurabile dall'utente e guidata dal modello nella sezione delle
  impostazioni del selettore.
- Collegamento della soglia Auto Compact alle soglie water-mark History / micro-compact di ogni
  profilo standard e ai parametri di compressione correlati.

### Modificato

- L'editor della soglia ora usa un unico input numerico diretto; lo slider e i pulsanti fissi
  a valori rapidi sono stati rimossi.
- L'accesso agli eventi di sessione del runtime supporta sia l'accessor `events` consolidato
  del Harness sia la più recente API pubblica `snapshotEvents()`.

## 0.1.0-beta.4 - 2026-09-02

### Corretto

- Supporto della API pubblica ufficiale DeepSeek Harness `dsh-v0.1.2-alpha.5` conservando la
  compatibilità con il già esistente intervallo di peer `0.1.1-rc.2`. Il plugin possiede ora i
  due piccoli helper a valori immutabili che il Harness più recente non esporta più, e usa lo
  stesso letterale di namespace pubblico `context-compression` accettato da entrambe le
  implementazioni di Settings. Nessun codice del core del Harness viene modificato.

## 0.1.0-beta.3 - 2026-09-01

### Ambito

Questa è una release a stadi. Vengono consegnati il conteggio esatto di token di **classe
testo** per `deepseek-v4-flash-vision-exp`, le stime limitate del migliore sforzo per ** immagini
di classe vision**, e il lavoro su soglia/UI/audit dell'Auto Compact. La misura esatta delle
immagini resta **BLOCCATA UPSTREAM**: la attuale cucitura di misura non espone né le dimensioni
proiettate delle immagini della richiesta dell'adattatore né la posizione serializzata assoluta,
quindi le stime non possono essere promosse a `exact-tokenizer`.

### Aggiunto

- Supporto DeepSeek V4 Flash Vision per `deepseek-v4-flash-vision-exp` tramite un tokenizer
  ufficiale bundlato separatamente, bloccato alla revisione
  `6821d6ad3681a4b137b066b76094fa82ebd0a380` di `deepseek-ai/DeepSeek-V4-Flash-Vision-Exp`.
  Testo, reasoning, argomenti delle tool call e risultati strumento di puro testo vengono
  contati esattamente; i candidati risultati strumento con immagini restano fail-open.
- L'aritmetica dei token delle immagini vision è portata riga per riga dal
  `inference/image_processor.py` ufficiale (patch size 14, downsample 3, tetto di 384 token,
  min pixels 147456, clamp di aspetto 8:1 e padding di allineamento dipendente dalla posizione),
  validata contro fixture golden generate eseguendo l'implementazione Python ufficiale.
  Dimensioni intrinseche valide ora producono `tokenizer-estimate` al punto medio di tutti e
  quattro i residui di allineamento con un tetto di 384 token per immagine; le dimensioni
  malformate o non valutabili usano un fallback documentato di 256 token. Le superfici miste
  testo/immagine aggregano il testo esatto e le immagini stimate senza promuoverle a esatte.
- Impostazione `autoCompact.thresholdPercent` (default 80, intero 50–90, passo 1) con un unico
  contratto di validazione condiviso tra interfaccia delle impostazioni, schema persistito e
  resolver runtime. L'editor vive dentro la sezione di impostazioni del selettore
  context-compression.
- Collegamento History dei profili standard alla water-mark Auto Compact: `A = floor(C × a)`
  ridimensiona il trigger History, il recupero minimo e la coda di token recenti;
  `D = floor(A × 0.875)` sostituisce il fisso rapporto di pressione di capacità 0.7 come gate di
  ultima possibilità del micro-compact; un lotto deve giustificare la sua rottura di cache
  riportando la richiesta completa sotto la scadenza. I default all'80% riproducono esattamente
  i numeri precedenti.
- L'overlay dei preset scrive la soglia salvata nella composizione `compaction-basic` generata
  come `thresholdRatio` (con `retainRatio` bloccato a 0.16) e, dalla stessa lettura, nella
  configurazione di deployment del runtime del plugin come `autoCompactThresholdPercent`, così
  che una stessa generazione permanente non esegua mai Auto Compact e micro compact su due
  soglie diverse. Qualunque cambio di identità della generazione — soglia, sorgente o percorsi
  dei moduli, comprese quelle a pari lunghezza — produce una nuova generazione della
  composizione permanente. I timbri deterministici derivati dall'identità usano una finestra di
  un secondo intero a 8 cifre esadecimali; identità a prefisso uguale possono collidere in
  quella prima finestra su un filesystem grossolano, quindi l'overlay osserva la vera chiave
  `mtimeMs+size` del file di staging e scala a finestre di hash successive prima della rinomina
  atomica. Contenuto, permessi e timbro univoco finale sono completi prima della pubblicazione;
  le sessioni già in corso conservano la loro policy congelata.
- Gli audit `policy-resolved` registrano ora i fatti di coordinamento Auto Compact (percentuale
  di soglia, `A`, `D`, sorgente del parametro — inclusi `deployment-override`/`mixed` quando la
  configurazione di deployment sostituisce le water-mark History collegate), il provider/modello
  instradato e l'identità del tokenizer incluso.
- Le impostazioni persistite rifiutano le sezioni presenti-ma-non-valide (`profile: null`,
  `custom: null`, proprietà propria `undefined`) prima che un default dello schema possa
  assorbirle; un documento memorizzato malformato congela la sessione senza perdita
  (`profile: off`, audito come `settingsInvalidFallback: lossless-off`) invece di attivare in
  silenzio il default con perdita Balanced. Il decodificatore browser applica la stessa regola e
  canonizza i documenti legacy Custom v1/v2 allo stesso documento v3 che produce il resolver
  runtime.
- Il pianificatore History restituisce un esito discriminato, e gli audit `component-evaluation`
  distinguono la tassonomia completa dei salti: `below-profile-trigger`, `below-micro-deadline`,
  `exact-tokenizer-unavailable`, `no-safe-candidates` (solo output di tool di recupero o
  risultati già sgomberati), `protected-working-set` (tutto ciò che sta nella coda protetta),
  `insufficient-reclaim` e `cannot-reach-deadline-target` (con i numeri di token
  raggiunto/richiesto), `adaptive-cost-rejected`, e `recovery-tool-unavailable`.

### Limitazioni note

- Le immagini non rivendicano mai conteggi esatti. L'espansione ufficiale dipende dalla
  posizione assoluta nel prompt (prompt di sistema, incorniciatura del chat template, handle
  delle immagini dell'adattatore) e dalla proiezione finale delle immagini della richiesta
  dell'adattatore (inclusi gli override `imagePixelBudget`/`imageDetail` per rotta e la
  riproiezione del tetto di byte), nessuna delle quali è esposta dalla attuale cucitura di
  misura. Le stime intrinseche/default possono quindi differire materialmente dalla contabilità
  del fornitore. Le richieste di capacità upstream restano: dimensioni proiettate delle immagini
  della richiesta e posizione serializzata assoluta esposte alle estensioni di misura dei token.
- La History salta l'intero lotto appena un candidato risultato strumento manca di un conteggio
  esatto, compresi i candidati con immagini, benché i candidati testuali adiacenti siano
  individualmente esatti.
- Custom resta in modalità token manuale; i suoi parametri History non seguono la water-mark
  Auto Compact.
- Un'interfaccia di ripartizione dei token vision non viene spedita; le stime delle immagini e
  la diagnostica di allineamento intrinseco sono disponibili sulla vista dei token misurati,
  mentre le prove di riscrittura con perdita richiedono ancora conteggi esatti.

### Rinviato

- Campo `modality` degli audit e lo SHA-256 dell'artefatto tokenizer dentro i record di audit
  (gli audit portano già il provider/modello instradato e l'identità del tokenizer).
- Pubblicazione della (ormai completa) tassonomia delle ragioni di salto del runtime come
  tabella di documentazione rivolta all'utente.
- Visualizzazione delle water-mark A/D per il profilo Custom e un avviso oltre D; Custom resta
  completamente manuale.
- Interfaccia di ripartizione dei token vision e promozione delle stime delle immagini a misura
  esatta.

## 0.1.0-beta.2 - 2026-08-28

### Corretto

- Risolvere la rotta del tokenizer ufficiale DeepSeek V4 Flash così che Fresh e Aggregate
  possano valutare i risultati strumento per i modelli V4 supportati.
- Eseguire la Cache Strict History al vero confine di richiesta appena la sua condizione
  configurata di pressione di capacità è soddisfatta; innescare la condizione di capacità al
  70% di utilizzo del contesto instradato.
- Disattivare la potatura nativa testa/centro/coda dei risultati strumento del Harness appena
  un profilo del selettore è attivo, lasciando il selettore come unico compattatore dei
  risultati strumento.

### Modificato

- Proteggere le 10 tool call più recenti dell'agente e una finestra di coda dei risultati
  strumento di 64.000 token prima che History/microcompact riscriva risultati più vecchi.

## 0.1.0-beta.1 - 2026-08-27

### Aggiunto

- Product Bundle DeepSeek Harness a installazione unica appoggiato a un pacchetto runtime
  separato a versione esatta.
- Selettore di profilo web con impostazioni stabili per preset e un'eccezione Minimal
  integrata esplicita.
- Fresh, Aggregate, History consapevole di routine/capacità, potatura nativa dei risultati
  strumento e TailTrim Custom spento per default.
- Protocollo TailTrim su eventi standard usando `compaction/prune` più la sostituzione
  recuperabile di `user/message`.
- Tool di recupero `context_compression_retrieve` di proprietà del plugin.
- Record di audit strutturati e senza contenuto per policy, valutazione, riscrittura, fallimenti
  e auto-compact nativo.
- Asset tokenizer ufficiali DeepSeek V4 bloccati con validazione SHA-256 a runtime e licenza
  upstream.
- Test di regressione e2e a componenti su API pubblica, preset/Minimal e prefissi di cache
  parent/fork/spawn.

### Compatibilità

- Verificato contro i pacchetti pubblici DeepSeek Harness `dsh-v0.1.1-rc.2`.
- La mappatura esatta dei tokenizer è attualmente limitata a `deepseek-v4-flash` e
  `deepseek-v4-pro`.

### Limitazioni note

- La History adattiva ordinaria fallisce in chiusura quando le prove pubbliche di rotta/cache a
  livello di richiesta sono incomplete; la pressione di capacità resta una superata di sicurezza
  separata.
- I test sui prefissi di cache provano l'ereditarietà nativa del fork e prefissi serializzati
  identici, non un'allocazione di cache specifica del fornitore né un hit garantito sulla cache
  DeepSeek.
- Gli snapshot delle impostazioni e le decisioni di prima esposizione sono locali al processo
  del runtime montato.
