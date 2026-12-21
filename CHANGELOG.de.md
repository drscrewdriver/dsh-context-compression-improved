# Änderungsprotokoll

## [Unveröffentlicht]

> [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)

Alle nennenswerten Änderungen werden in dieser Datei festgehalten. Das Projekt folgt nach `0.1.0` der semantischen Versionierung.
## 0.27.2 — 2026-12-21

- Wurzel des verwaisten `compaction/prune`-Manifests behoben: Manifest und Ersatz werden vor jedem Append auf die Live-Surface aufgelöst (nicht-stetige Teilmengen werden zu vollen stetigen Segmenten erweitert; verlassene Endpunkte lehnen mit Null-Schreiben ab, `stale-span`). Keine vom Host abgelehnten verwaisten Manifeste mehr, die das Laden der gesamten Historie verhinderten.

## 0.27.1 — 2026-12-20

- Neue „vollständige Kompaktierungsübernahme" und „lean-Stufe": Übernahme des globalen Kompaktierungsauslösers (Standardbänder 350000 / 400000 / Rückhalt 20000, `compactTakeover=false` standardmäßig aus); die lean-Stufe kompaktiert früher bei Verhältnis 0.25, kürzt die Werkzeugfläche und nullt die Prompts (`leanSurface='auto'` nur im Sparprofil). Alle neuen Konfigurationen sind standardmäßig aus bzw. ändern das Verhalten nicht — **kein Breaking**.


## 0.21.0-rc.2 - 2026-12-04（Vorabversion）

> Release-Eintrag: npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc`; `latest` bleibt bewusst auf `0.20.0`) · git tag `v0.21.0-rc.2`. Reiner Fix-Release über `0.21.0-rc.1`; das finale `0.21.0` folgt, nachdem dieser rc 48 h in einer echten Langsitzung gelaufen ist.

**Die Turn-End-Sedimentierung ließ sich überhaupt nicht speichern, und `llm-first` wurde auf dem Host-Kanal als unkonfiguriert abgelehnt** (Melde: „LLM bevorzugt“ wählen, springt zurück auf „mechanisch“).

### Behoben

- **Beide Settings-Arme akzeptieren jetzt beliebige pfadadressierte Schreibvorgänge.** Der Legacy-Bridge-Scope und der configForms-Scope (0.1.7+) trugen je eine eigene Kopie von `mutate`, die nur den `presetOptions`-Kopf verstand und für alles andere `false` zurückgab. Weil die Sediment-Schalter pfadadressiert schreiben — damit das Speichern eines Knopfs seine Geschwister nicht löscht — wurden `['sediment','enabled']` und `['sediment','mode']` auf **jeder unterstützten Host-Generation** ins Leere geschrieben: die Revision blieb gleich, `writeAndConfirm` warf `Context compression settings were not saved.`, und das Steuerelement rollte zurück. Eine gemeinsame Implementierung (`client/path-ops.ts`) ersetzt beide Kopien: Pfade beliebiger Tiefe, Objekt für Objekt kopiert, und fail-closed statt eines halben Schreibens. Das Verhalten von `presetOptions` ist unverändert.
- **`llm-first` auf dem Host-Kanal gilt als konfigurierte Route.** `FoldRouter` lehnte jedes Tier ab, dessen Provider/Modell-Paar leer war, obwohl der gemeinsame Transport genau dann das aktuelle Host-Standardmodell auflöst (`SideChannel.resolveHostRoute`) — dasselbe „Host-Modell wiederverwenden“, das die Schätzer-Knöpfe längst bieten. Die Bereitschaft wird nun pro Modus beurteilt: `host` darf ohne Tier-Paar auskommen, `direct` braucht weiterhin Base-URL und Modell. Der Digest-Hilfskanal (`digest/scheduler.ts`) hatte dieselbe überstrenge Prüfung und ist angeglichen; ein leeres Host-Tier wird als `aux:host-default` vermerkt.
- **Eine LLM-Route pro Kompressionszusammenfassung.** Faltung, Digest und Denoise leihen sich den Schätzer-Kanal, wenn ein Profil keine eigene Faltungs-Route nennt (`runtime/fold-route.ts`): ein Host, der für den Schätzer schon `local-35 / Qwen3.6-35B-A3B` fährt, narriert bei `llm-first` tatsächlich, statt auf die mechanische Karte zurückzufallen, und die Routenzeile liest nicht mehr „nicht konfiguriert“. Die Leihe greift nur bei **ausdrücklichem** `mode: 'llm-first'` — niemals bei der abgeleiteten Voreinstellung —, ein Profil, das nur den Schätzer setzte, gibt weiterhin nichts aus; die aufgelöste Sicht wird nie zurückgeschrieben, der Schätzer bleibt der einzige Knopf. Festgemacht durch `tests/runtime/fold-route.spec.ts` (inkl. Source-Formwächter über den Pruner-Zweigen) und `tests/settings-routing-labels.client.spec.ts`.
- **Regressionstests genau dort, wo der Fehler saß**: `tests/sediment-mode-write.client.spec.ts` fährt beide Arme durch den echten Speicherpfad (Modus, Schalter, Erhalt der Geschwister, Meldung eines vom Host abgelehnten Commits) samt dem gemeinsamen Pfad-Schreiber; `tests/runtime/digest-ask-route.spec.ts` und zwei neue Fälle in `fold-router.spec.ts` festigen die Regel pro Modus. Vier davon waren gegen `0.21.0-rc.1` rot.

### Bekannt und unverändert

- **Keine neue Einstellungsfläche.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` bleiben Deployment-Konfiguration und die Routing-Gruppe bleibt schreibgeschützt — für einen *dedizierten* Faltungs-Endpunkt gibt es weiterhin kein Bedienelement. Was sich ändert: ein dedizierter Endpunkt ist nicht mehr nötig, damit `llm-first` läuft — der Schätzer-Route bedient sie. Ein per Hand gesetztes `sediment.foldMode` übersteuert die Leihe weiterhin.

## 0.21.0-rc.1 - 2026-12-04（Vorabversion）

> Veröffentlichungsnachweis: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` bleibt bewusst auf `0.20.0`) · git tag `v0.21.0-rc.1`. Das endgültige `0.21.0` folgt separat, nachdem der rc 48 h in einer echten langen Sitzung gelaufen ist.

**Die Komprimierung liest jetzt die anstehenden Aufgaben als Referenz, plus ein Qualitäts-Spurlog der Sedimentierung** (Plan cci-forward-task-reference). Mit installiertem `dsh-progress-union`-Live-Board sieht die Komprimierung erstmals, «was als Nächstes passieren soll», statt nur «was bereits passiert ist».

### Hinzugefügt

- **Vorwärts-Leser** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)` liest den `progressAnchor`-Dienst synchron (schreibgeschützt, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)` liefert `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (eine ≤280-Zeichen-Zeile, an Elementgrenzen beschnitten) / `cardLines` (≤4, dedupliziert). `sanitizePath` deckt die 12 Injektionszeichen und vier in echten Archiven beobachtete Nicht-Datei-Formen ab (der Plan nannte 10; das Glob-Paar `*` `?` kam hinzu, weil ein echtes Archiv einen Wildcard-Pfad enthält).
- **Neuer Kartenabschnitt** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), einsortiert nach dem Fehlerblock und vor dem Semantikblock, gezählt in `retainedTokens`; `cardSectionsOf()` exportiert die tatsächlich gelandete Abschnittsreihenfolge.
- **Prompt-Slot**: `SegmentDenoiser` erhält die Option `upcoming(turn)`, die über den Abschnitt `Expected next (progress board, do not summarize):` in `buildDenoisePrompt` in den User-Body gelangt; das Pruner-Memo ist jetzt das einzeln testbare `createForwardPromptMemo`, keyed `sessionId:turn`, sodass alle Segmente eines Turns sich einen Dienst-Lesevorgang und einen identischen Block teilen — ein Keying auf der Revision hätte den Lesevorgang nie überspringen können (die Revision kennt man erst danach) und hätte den gemeinsamen Prompt-Präfix mitten im Turn wechseln lassen. `DENOISE_SYSTEM` und `DENOISE_PROMPT_VERSION` (weiterhin 2) bleiben unberührt.
- **Echo-Gate** `echoesForeign(text, foreign, minShingle = 24)`: Nach der Leerraum-Faltung markiert ein 24-Zeichen-Shingle-Treffer das Segment als `foreign-echo` und degradiert es sofort auf die mechanische Zeile, ohne Wiederholungsversuch.
- **Segment-weise Spur** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (Kapazität 4000 Zeilen) schreibt pro Endzustand eine Zeile (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`), ausschließlich mit Zählern und Längen.
- **Qualitäts-Leser** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })` verbindet beide Logs zu `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **Neue Felder in der Entscheidungszeile**: `turntail-<sid>.jsonl` bekommt `forward` (Herkunft und Zähler) und `cardSections`, beide optional, damit jede bestehende Zeile weiter parsebar bleibt.

### Kompatibilität und Rückfall

- Ohne `dsh-progress-union`, bei einem nicht-v1 `progressAnchor` oder ausgeschaltetem Board: Karte und Prompt sind byte-identisch zu 0.20.0, und die einzige zusätzliche Beobachtung ist ein `forward.skipped`-Enum.
- **`handoff.objective` wird bewusst nicht genutzt**: gemessen auf einem rev-172-Archiv verfällt es auf den Titel des ersten *done*-Elements, wenn kein Ziel gesetzt ist, und genau das als Erwartung zu injizieren erzeugt den Ausfall «Zukunft als Vergangenheit geschrieben», den dieses Feature beseitigen soll.
- `prompt.ts` brauchte in diesem Plan keine Änderung (der `upcoming`-Slot wurde von cci-segment-denoise vorgearbeitet); `git diff --name-only` belegt es.

### Tests

- Neu `tests/runtime/forward/forward-plan.spec.ts` (29, die Schmutzwert-Formen wörtlich aus zwei echten Archiven übernommen, wobei Maschinenwurzel, Plugin-Namen und Session-ids gemäß CONTRIBUTING-Regel 5 durch fiktive ersetzt wurden), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Gemessenes Spur-Volumen für eine Sitzung mit 100 Turns × 4 Segmenten: 136 KiB / 400 Segmentzeilen und 49 KiB / 100 Turn-Zeilen; der worst case bei den Kapazitäten ist ≈1,36 MiB, jetzt im README angegeben.
- Volle Gates: `pnpm typecheck`, `pnpm test` (127 Dateien, 1219 Tests), `pnpm lint` und `pnpm verify:release` grün; die bestehenden turn-tail- und validate-Snapshots sind unverändert.

## 0.20.0 - 2026-12-03

> Veröffentlichungsnachweis: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, von `0.19.0` hochgestuft) · git tag `v0.20.0` · der GitHub Release trägt die **Latest**-Markierung.

**Neuordnung der Einstellungen (IA) + Hell/Dunkel-Token + Außerdienststellung der Absichts-Zusammenfassung + zwei Sedimentierungs-Modi** (Plan settings-ia-consolidation). Der Inhalt ist der abgenommene `0.20.0-rc.2`-Build **ohne Code-Delta** — reine Hochstufung.

### Höhepunkte

- **Einstellungen-IA**: Statuskopf + Abschnitte A (4/3/3) / B ein Schwellen-Regler (600 ms Debounce, Rücknahme bei Ablehnung) / C Acht-Zeilen-Fähigkeitsmatrix / D Routing und Kosten / E Fortgeschritten, mit einem einmaligen Außerdienststellungshinweis (`cci.intent-summary-retired.v1`).
- **Sedimentierungs-Modi**: `sediment.mode` = `mechanical` (Standard, null LLM-Aufrufe) oder `llm-first` (jeden Turn die Fold-Route fragen, bei Fehler zurückfallen). D2-Auflösung: ein expliziter Wert gewinnt, sonst `foldMode` gesetzt → `llm-first`, sonst `mechanical`. Der Sicherungsgeber `runtime/sediment-fold-breaker.ts`: drei Fehler in Folge öffnen ihn für zehn Minuten, danach eine Half-Open-Sonde.
- **Kanal der Absichts-Zusammenfassung außer Dienst**: der Schlüssel `intentSummary`, `/ctx-summary`, der `intent`-Block der Überwachung, der Fold-Durchlauf des Pruners und die vier Module `runtime/tokenpilot/intent-*.ts` sind in allen zehn Sprachen entfallen. Alte Dokumente decodieren weiter — `intentSummary.enabled === true` wird beim Lesen auf `sediment{enabled:true, mode:'llm-first'}` abgebildet, abgeleitet und nie zurückgeschrieben, idempotent. Ohne Fold-Route verfällt `llm-first` ehrlich auf mechanisch, und die Seite sagt das.
- **Hell/Dunkel**: die gesamte Fläche unter `client/` ist tokenisiert und wird von `tests/theme-tokens.client.spec.ts` bewacht.
- **Verhaltenskorrekturen**: ein leeres Fold-Ergebnis landet nicht mehr als `tier=fold` ohne Erzählung (D3); `sediment.enabled` / `sediment.mode` werden pfadgerichtet geschrieben, sodass das Speichern eines Feldes nicht mehr `foldMode` und die Endpunkte löscht (C1).
- **Veröffentlichungskanal**: die `dsh-*`-Linientage pro Wirt werden vom CI nicht mehr hochgezogen — `engines.dsh` ist ein einzelnes Intervall (`>=0.1.0-rc.2 <0.3.0-0`), eine Veröffentlichung deckt also Wirte von 0.1.x bis 0.2.x ab.

### Tests

- `tests/runtime/sediment-mode.spec.ts` (D2-Decodierung + Fünf-Zellen-Matrix + mechanischer Null-Aufruf), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; drei intent-Specs wurden gelöscht und ihre Assertions in den neuen Vertrag überführt.

### Ersetzt

- `0.20.0-rc.2` (gleicher Tarball-Inhalt) und `0.20.0-rc.1` (veröffentlicht, bevor zwei Lint-Korrekturen an der Veröffentlichungsgate landeten). Beide rc-Abschnitte bleiben weiter unten für die Geschichte erhalten.

## 0.20.0-rc.2 - 2026-12-03（Vorabversion）

> Veröffentlichungsnachweis: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` bleibt bewusst auf `0.19.0`) · git tag `v0.20.0-rc.2`. Ersetzt `0.20.0-rc.1`, das aus derselben Quelle veröffentlicht wurde, bevor die zwei Lint-Korrekturen an der Veröffentlichungsgate landeten — der rc.2-Tarball ist bytegenau mit dem markierten Commit abgeglichen. Das endgültige `0.20.0` folgt separat nach der Abnahme **(erledigt: ersetzt durch den 0.20.0-Abschnitt oben)**. Wer diesen Abschnitt aus einem zwischengespeicherten rc-Zeit-Dokument liest: die Aussagen über `latest` beschreiben den Stand vor der Hochstufung.

**Neugestaltung der Einstellungen (Plan A) + Hell/Dunkel-Token + Außerdienststellung der Absichts-Zusammenfassung + zwei Sedimentierungs-Modi** (Plan settings-ia-consolidation).

### Brechende Änderungen

- **Der gesamte turn-tail-Kanal der Absichts-Zusammenfassung entfällt**: der Einstellungs-Schlüssel `intentSummary`, seine Steuerelemente, `/ctx-summary` (kein Alias), der `intent`-Block der Überwachung, `postflightIntentFoldPass` / `applyPendingIntentFold` des Pruners und seine fünf WeakMaps, die vier Module `runtime/tokenpilot/intent-*.ts`, der Prüfsatz `intent-summary-outcome` und jeder `intentSummary.*`-Locale-Schlüssel in allen zehn Sprachen.
- **Automatische Migration**: ein Dokument, das weiterhin `intentSummary.enabled === true` sagt, decodiert als `sediment{enabled:true, mode:'llm-first'}`; Dokumente, die `sediment.enabled` / `sediment.mode` ausdrücklich nennen, werden nicht migriert. Abgeleitet, nie zurückgeschrieben, idempotent; `intentSummary` wird toleriert und ignoriert, damit alte Dokumente decodierbar bleiben.
- **Die Migration kopiert keine Endpunkte**: die Zusammenfassung nutzte `estimatorMode`, die Sedimentierungs-Erzählung nutzt `foldMode`; ohne Fold-Route verfällt `llm-first` ehrlich auf mechanisch (null Aufrufe) und die Seite zeigt «llm-first · route pending → group D».

### Hinzugefügt

- **`sediment.mode`**: `mechanical` (Standard, keine LLM) / `llm-first` (jeden Turn erst das LLM fragen, bei Fehler zurückfallen). D2-Standard: ein expliziter Wert gewinnt, sonst `foldMode` gesetzt → `llm-first`, sonst `mechanical`.
- **Sicherungsgeber** `runtime/sediment-fold-breaker.ts`: drei Fehler in Folge öffnen ihn für zehn Minuten, danach eine Half-Open-Sonde.
- **Neue `onSkip`-Gründe**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **Einstellungen-IA**: Statuskopf + A (4/3/3) + B ein Regler (600 ms Debounce, Rücknahme) + C Acht-Zeilen-Matrix + D Routing und Kosten + E Fortgeschritten; einmaliger Außerdienststellungshinweis (localStorage `cci.intent-summary-retired.v1`).
- **Hell/Dunkel**: die gesamte Fläche unter `client/` ist tokenisiert und wird von `tests/theme-tokens.client.spec.ts` bewacht.

### Behoben

- **D3**: ein leeres Fold-Ergebnis landet nicht mehr als `tier=fold` ohne Erzählung — nur ein nicht-leeres `foldText` betritt die Fold-Stufe.
- **C1**: `sediment.enabled` / `sediment.mode` werden pfadgerichtet geschrieben (`['sediment','enabled']` / `['sediment','mode']`) statt des gesamten Abschnitts, wodurch foldMode/Endpunkte nicht mehr gelöscht werden.

### Entfernt

- Tote Module `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Tests

- Neu `tests/runtime/sediment-mode.spec.ts` (D2-Decodierung + Fünf-Zellen-Matrix + mechanischer Null-Aufruf), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; drei intent-Specs wurden gelöscht und ihre Assertions in den neuen Vertrag überführt.

## 0.19.0 - 2026-12-02

**Die turn-tail-Sedimentierung läuft nur für einen natürlich beendeten Turn** (Plan `cci-sediment-natural-turn-gate`).

### Behoben

- **Unfertige Turns wurden sedimentiert.** `sedimentTurnEnd()` scannte rückwärts nach dem letzten `turn/end`, nahm `data.turn` und ließ `data.reason` fallen; ein von Hand angehaltener, von dsh-input-traffic / session-guard zwangsbeendeter (beide protokollieren `aborted(user)`) oder durch `error` / `max-tokens` / `interrupted` / `forked` / `blocked` geschlossener Turn wurde zu einer Turn-Karte zusammengefasst und sein cross-turn-Rauschen gefaltet — und komprimierte damit Kontext weg, den der nächste Schritt noch brauchte. Gemessen über die 14 jüngsten Sitzungen: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — etwa jeder sechste Turn wurde sedimentiert, ohne fertig zu sein.

### Geändert

- **Einstiegs-Gate**: wenn `turn/end.reason.kind !== 'completed'`, kehrt `sedimentTurnEnd()` VOR `activePolicy`, Messung, Projektierung und Rausch-Scan zurück — beide Executoren (A Turn-Karte und B cross-turn-Rauschfalt) überspringen gemeinsam, mit null Oberflächen-Schreibvorgängen und unangetastem Schwanztext, und der Turn wird auch nicht für das turn-weise Digest eingereiht. Die Entscheidung ist das reine Prädikat `isNaturallyEndedTurnEnd()`; ein fehlender oder unbekannter Grund zählt als unnatürlich (fail-closed: eine falsche Sedimentierung kostet mehr als eine verpasste).
- **Beobachtbar**: jeder Übersprung hängt weiterhin eine Entscheidungsindex-Zeile mit `reason='non-completed-turn'` und optionalem `turnEndReason` (`aborted(user)` / `aborted(disposed)` / `error` / …) an, damit Panel und die `/turn-tail`-Route «warum ist dieser Turn nichts passiert» beantworten können.
- **Kein Drift**: der `completed`-Pfad ist byte-identisch zu vorher; mit `sediment.enabled=false` tut die Naht weiterhin keine Komprimierungsarbeit (eine zusätzliche Beobachtungszeile, dieselbe Größenordnung wie der bestehende mode-off-Datensatz).

### Tests

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — die Grundmatrix (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + fehlender/unbekannter Grund), eine Naht-Assertion mit echter Session auf null Oberflächen-Schreibvorgänge und eine No-Drift-Assertion für einen completed-Turn.
- Gates: `pnpm test -- --project runtime` 120 Dateien / 1188 bestanden; `pnpm typecheck` grün; eslint sauber auf den berührten Dateien.

## 0.18.3 - 2026-12-02

Erste stabile Veröffentlichung mit der turn-tail-Statistik-Korrektur (Plan `cci-turn-tail-stats-fix`). Veröffentlicht aus `packages/selector`, der echten Veröffentlichungsfläche.

- `0.18.0` auf npm wurde aus dem rc.1-Zustand geschnitten — die Denoise-Arbeit OHNE diese Korrektur und ist deshalb mit `npm deprecate` markiert.
- `0.18.1` wurde versehentlich aus der Repository-WURZEL veröffentlicht: 412 Dateien / 6,2 MB und ohne `dsh.plugin.json` auf Wurzelebene, also lädt eine Installation dieser Version nicht. Sie ist zugunsten von 0.18.3 mit `npm deprecate` markiert.
- Das Registry stellt eine Veröffentlichung jetzt asynchron fertig (`PUT` → `202`, „being processed", einige Minuten). Während `0.18.2` noch ausstand, wurde ein zweiter Publish auf dieselbe Version abgewiesen (`E409 … previously staged version`), also wurde die Veröffentlichung mit identischem Inhalt als `0.18.3` neu geschnitten; `0.18.2` kam Minuten später doch noch an und ist zugunsten von `0.18.3` mit `npm deprecate` markiert.

Turn-tail-Statistik-Korrektur (Plan `cci-turn-tail-stats-fix`): der seq-Resolver, das Buchhaltungs-Gate und der Panel-Zähler. Kein Kartentext, kein Komprimierungsverhältnis und kein Denoise-Verhalten ändern sich.

### Behoben

- **`eventBySeq()` hat über den Array-Index aufgelöst, nicht über den seq.** Die Deklaration sagt „immer über seq auflösen", der Rumpf gab aber `events[Number(seq)]` zurück. Echte Snapshots legen einen seq-losen Sitzungskopf bei Index 0 ab, also war jede Suche um eins verschoben (verifiziert auf einer Sitzung mit 1.793 Ereignissen: seq 19 → `events[19]` = `session/title-llm-request` statt `assistant/message`). Er hält nun den Array-Index-Schnellpfad, wenn `events[seq].seq === seq` (dichte Form, unverändert), fällt auf eine Binärsuche über den seq-Schlüssel zurück (verschobene Form) und endet in einem linearen Scan. Jeder Aufrufer — die 4 bestehenden plus die 4 nackten `events[seq]`-Stellen in `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 in der Datei vor der Korrektur) — löst jetzt korrekt auf.
- **Sedimentierungs-Einsparungen wurden nie gebucht.** `onLanded` hatte `recordSaving()` in `if (originalText !== '')` gehüllt, aber `originalText` ist in `savings.ts` ein optionales Rückhol-Paarungsschlüssel, keine Voraussetzung. Zusammen mit der Off-by-one-Suche (die meist auf `request/header` / `session/*`-Ereignisse ohne Text fiel) war das Gate dauerhaft falsch: **85 Landungen / 1.336.390 tok blieben außerhalb von `stats.sqlite`** (`component='sediment'` hatte 0 Zeilen). Beide Landungs-Pfade (turn-tail grosser Schnitt und der Erzähl-Orchestrator) buchen jetzt bedingungslos über eine einzige Naht, `runtime/sediment-ledger.ts`; der Paarungs-Hash wird weiterhin registriert, wann immer der Text sich auflöst. Die Geschichte wird bewusst nicht nachgetragen — die cuts-Dateien bleiben die wahre Quelle.
- **Der Zähler «沉降刀数» im Panel setzte bei jedem Wirts-Neustart zurück.** `sedimentCuts` war ein prozesslokales `Map`, das aus nichts gespeist wurde. Er wird jetzt beim ersten Lesen mit `countSedimentCuts()` (der Zeilenzähler der Sedimentierungs-Zeilen in `cuts-<sid>.jsonl`) vorbesetzt und pro Landung weiter erhöht, damit das Panel mit der Platte übereinstimmt (nach einem Neustart zeigte es 1 gegen 2 auf Platte).

### Entfernt

- `~/.dsh/storages/dsh-context-compression/_cards.json` — nirgends in `packages/` oder `scripts/` ein Schreiber oder Leser. Dahinter liegt eine zeitgestemperte Sicherung.

### Tests

- `tests/runtime/session-events.spec.ts` — die echte verschobene Form (seq-loser Kopf), die dichte Form, number/bigint/`{ valueOf }`-Eingaben und fehlende/negative/NaN-Fehltreffer.
- `tests/runtime/sediment-ledger.spec.ts` — leerer oder fehlender Originaltext bucht weiterhin; ein aufgelöster Text registriert weiterhin die Rückhol-Paarung; zwei Landungen akkumulieren.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` zählt nur Sedimentierung, gibt 0 bei fehlender Datei und überspringt fehlgebildete Zeilen.

### Nachtrag zur Versionsgeschichte

- `v0.18.1` / `v0.18.2` wurden damals per Hand auf npm veröffentlicht, ohne git tag. Tag und GitHub-Release werden jetzt nachgereicht (auf den jeweiligen Schnitt-Commit `8abcff8` für 0.18.1 bzw. `821b493` für 0.18.2); die Deprecation-Texte aller drei historischen Versionen (0.18.0 / 0.18.1 / 0.18.2) auf npm zeigen einheitlich auf **0.18.3**. Es werden nur Versions-spuren ergänzt, nichts neu veröffentlicht und kein Paketinhalt geändert.

## 0.18.0-rc.2 - 2026-12-02（Vorabversion）

Semantisches Denoise auf der mechanischen Turn-Karte (Plan `cci-segment-denoise`), opt-in und standardmäßig aus.

### Behoben

- **Das PTC-Ausschluss-Gate hing am falschen Schalter.** `ptcAgingBlocked()` gab zuerst zurück, wenn nicht `sediment.enabled === true`, aber `sedimentTurnEnd` gateet nicht mehr nach diesem Schalter — die Moduswahl zog in `resolveTurnTailMode` um. Mit `sediment.enabled=false` + `tailTrim.enabled=true` lief ein Executor, während die Blindheits-Sonde inaktiv blieb, schnitten Alters-Entscheidungen PTC-Sitzungen im Blindflug. Das Gate ist jetzt `turnTailExecutorActive()` (eine reine Funktion in `turn-tail/decide.ts`), derselbe Ausdruck, den auch der Druck-Durchlauf benutzt.
- **Das PTC-Urteil-Memo hing nur an der Ereigniszahl.** Einen Schalter zu kippen oder das Profil innerhalb einer laufenden Sitzung zu wechseln ließ weiterhin das alte Urteil lesen. Der Schlüssel trägt jetzt `{events, mode, readState}`.
- **`run_code` / `code_run`-Karten druckten ein Skript-Präambel statt einer Beschriftung.** `argumentField(argsJson, ['command','cmd','script','code'])` fand für einen Omnibus-Runner stets nur `code`, also zeigte jede Karte `const fs = await import('node:fs');` (gemessen 67/67, 61/61, 68/68, 54/54, 69/69 über 5-sample-Karten), während die `description` des Aufrufs selbst — bei 867/867 Aufrufen vorhanden und innerhalb jeder Karte eindeutig — nie gelesen wurde. Die Beschriftung löst jetzt `description` → `command`/`cmd` → `script` → eine nicht-standardisierte Zeile aus `code` auf, und ein Rumpf aus nur Präambel lässt die Zeile ganz weg.
- **`EXEC_TOOLS` war von der Omnibus-Liste abgedriftet** (`run_code` vorhanden, `code_run` fehlend). Beide lesen jetzt `CODE_MODE_OMNIBUS_TOOL_NAMES` aus `tool-names.ts`, sodass exec-Klassifikator, PTC-Detektor und Abruf-Anleitung bei einer Wirts-Umbenennung nicht auseinanderfallen können.

### Hinzugefügt

- **Semantik-Abschnitt auf der Turn-Karte** (`语义要点（LLM）:`), rein additiv: Fehler bleiben zuerst und wörtlich, und mit abgeschalteter Stufe ist der Kartentext byte-identisch zum mechanischen.
- `runtime/denoise/segment.ts` — zerlegt einen Turn an Grenzen atomarer Einheiten (ein Tool-Aufruf wird nie von seinen Ergebnissen getrennt), teilt übergroße Einheiten NACH ZEILEN bei Klammer-/Einrückungs-Tiefe (kein Überlappungsfenster, nie innerhalb eines JSON-Objekts oder eines Stack), und trennt wörtlich zu haltende `literal`-Token (Pfade, Befehle, Fehlerzeilen, Exit-Codes, seq-Zeiger) vom `body`, der ans Modell geht.
- `runtime/denoise/prompt.ts` — der Zwei-Abschnitt-Vertrag v2 (`【事实】` ≤8 wörtliche Zeilen, `【结论】` ≤3 Zeilen, `- （无）` erlaubt). Die Literal-Liste ist PRO SEGMENT, nie die des ganzen Turns.
- `runtime/denoise/validate.ts` — deterministische Prüfung: beide Abschnitte vorhanden UND jedes Literal-Token wörtlich. Ein Fehltreffer degradiert genau DIESES eine Segment auf seine mechanische Regelsonel; die Karte verliert nie einen Pfad oder einen Fehlerstring.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: Dispatch auf jedem langlebigen `tool/result`, begrenzte Nebenläufigkeit, Dedupe über den Segment-Schlüssel, unveränderlicher Segment-Cache, `awaitTurn(turn, budgetMs)`, das nur auf die RESTSEGMENTE wartet, und Abbruch beim Sitzungs-Dispose.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — die `session/event`-Naht und die Knopf-Bündelung (Clamp + „aktiviert verlangt auch einen konfigurierten Fold-Endpunkt").
- `DigestStore.putImmutable()` — append-only-Speicher: derselbe Schlüssel wird übersprungen und gezählt, nie umgeschrieben (kein Summary-of-summary, die Merge-Kosten bleiben linear in der Geschichtslänge).
- `planTurnTail()` / `landTurnTail()` — die Aufteilung Plan/Landung; `planAndPublishTurnTail()` bleibt als synchroner Umschlag, sodass der Aus-Schalter-Pfad und jeder bestehende Test unverändert sind.
- Entscheidungsdatensätze erhalten optionale `semanticMs` / `waitedMs` / `failedSegments` (ältere Zeilen bleiben parsebar).
- `scripts/denoise-latency.mjs` — trennt Prefill (TTFT, `max_tokens=1`) und Decode-Sonden, p50/p95 nach JSON, und das abgeleitete `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` erhält `--with-semantics` (Mock-ask, prüft dass die Karte weiter schrumpft, Fehler wörtlich bleiben und `waitedMs ≤ tailWaitMs + 150`) und `--assert-immutable` (der Modelleingabe eines Turns enthält nie den Text eines früheren Turns).

### Konfiguration (`sediment`-Namespace, alle aus/neutral als Standard)

| Schlüssel | Standard | Bedeutung |
| --- | --- | --- |
| `denoiseEnabled` | `false` | Hauptschalter; verlangt zusätzlich, dass `foldMode` einen Endpunkt nennt |
| `denoiseTailWaitMs` | `2500` | Budget, das `turn/end` auf RESTSEGMENTE wartet (0–5000) |
| `denoiseConcurrency` | `2` | Obergrenze fliegender Aufrufe (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | Dispatch-Obergrenze pro Turn (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = der Fold-Endpunkt, `main` = das Sitzungsmodell |
| `denoiseChunkTokens` | `8000` | Materialbudget pro Segment (1000–16000) |
| `denoiseMaxChunks` | `4` | Chunk-Obergrenze pro Turn (1–8) |
| `denoiseReasoningTokens` | `2000` | im Material behaltenes Denk-Budget (0–8000) |

## 0.18.0-rc.1 - 2026-12-01（Vorabversion）

### In dieser Vorabversion behoben

- **turn-tail-Karten landeten auf Harness 0.2.x nie.** `Session.append()` verweigert einen re-entranten Append aus einem `session/event`-Beobachter (`session append cannot reenter while another append is being published`), und der Sedimentierungs-/turn-tail-Executor veröffentlichte sein Manifest + Ersetzung synchron aus dem `turn/end`-Beobachter. Eine echte Sitzung protokollierte `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` zweimal und verwarf dabei je eine Karte von 57.075 → 3.234 Tokens (95%).
- Die Korrektur ist Reihenfolge, nicht Politik: `src/runtime/append-defer.ts` stellt die Veröffentlichung in den nächsten Microtask (nachdem der Wirt sein `appending`-Flag geräumt hat, weiterhin vor dem nächsten Schritt, der die Historie ableitet). Beide Beobachter-Schreibnähte sind abgedeckt — `turn/end` (Rauschfalt + Turn-Karte) und `compaction/end` (Neuschreiben des Summary-Locator). Eine zurückgestellte Aufgabe pro Sitzung, Fehler laufen in den bestehenden fail-open-Sink.
- Abgedeckt von `tests/runtime/append-defer.spec.ts`: es reproduziert zuerst den Wirts-Schutz und fixiert dann die Landungsreihenfolge, die Pro-Schlüssel-Regel und den Fehler-Sink.

Turn-weise Digest → zusammengesetzte Komprimierung (Plan `turntail-compaction-takeover`), opt-in und standardmäßig aus.

### Hinzugefügt

- Neuer Engine-Eintrag `dsh-context-compression-improved/compaction`: überschreibt NUR `summarize`, erbt replay/durable-marker/locking/pricing/shrink von `@deepseek-ai/dsh-compaction-basic`. Der `name` der Overlay-Zeile wechselt nur darauf, solange `digestEnabled` true ist; die deaktivierte Zeile bleibt byte-identisch.
- Hintergrund-Digest pro Turn: Aufnahme → Denoise (Rauschen maskiert, Fehler wörtlich) → paarsicheres Chunking → begrenfte Hilfs-Aufrufe → langlebiger JSONL-Cache, keyed über die `Message.id`-Menge. Ausgelöst nach `turn/end`, Tiefe-1-Warteschlange, Abbruch beim Sitzungs-Dispose.
- Zusammenbau zur Komprimierungszeit mit einem Abdeckungs-Gate (`digestCoverageMin`), wörtliche Durchreichung eines bestehenden Komprimierungs-Checkpoint, wörtlicher Fehler-Schwanz und ein Shrinkschutz, der auf den Host-Referenz-Summarizer zurückfällt, statt eine größere Zusammenfassung einzureichen.
- Befehle `/ctx-compact [dry|now|auto|status]` und `/ctx-digest [status|run [n]|pause|resume|clear]` (auf Wirten ohne `commands`-Registry stillschweigend abwesend).
- Sechs persistierte `sediment`-Schlüssel, alle neutral als Standard: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Hinweise

- Eine zurückgegebene zusammengebaute Zusammenfassung ist bewusst UNMARKIERT (`llmStreamCall` fehlt): der Zusammenbau kann null oder mehrere Modellaufrufe gemacht haben.
- `/ctx-compact dry` schreibt null; `/ctx-compact now` umgeht den Cache, kopiert einen bestehenden Checkpoint aber weiterhin wörtlich.

## 0.17.1 - 2026-12-01

- **Verpackungskorrektur**: 0.17.0 hatte `lib/**/*.css` in die `files`-Whitelist aufgenommen, was die Invariante „selector darf nicht auf separat ausgelieferte CSS-Assets bauen" von `scripts/verify-release.mjs` verletzte (CI fiel genau an diesem Gate) und ein ungenutztes Stylesheet auslieferte (die Stile sind bereits in `lib/client.js` inline). Die Whitelist wurde zurückgenommen — die Veröffentlichungsfläche ist wieder bei 38 Dateien / 13,7 MB.
- 0.17.0 bleibt auf npm (gleiches Verhalten, ein harmloses `style.css`); es ist zugunsten von 0.17.1 mit `npm deprecate` markiert.

## 0.17.0 - 2026-12-01

Härtung des turn-tail direkt nachdem 0.16.0 ausgeliefert war: ein Replay mit echtem Korpus (`scripts/turntail-replay.mjs`) fand vier Defekte, und das Trigger-Gate wird aus dem Standardpfad genommen — 450k gehören zur globalen Komprimierung des WIRTES, nicht zur turn-weisen Schwanz-Komprimierung.

### Korrekturen (gefunden durch Replay mit echtem Korpus)

- **Keine Karte auf einem Reasoning-Modell**: `hasRichSurfaceBlocks` behandelte `reasoning`/`thinking`-Blöcke als reichen Inhalt (Bildklasse), weshalb jede Karte offen mit `rich-blocks` fehlschlug. 521 von 577 assistant-Nachrichten in einer echten lokalen Sitzung tragen einen reasoning-Block — das Feature hätte dort nie eine einzige Karte landen lassen. Reasoning ist jetzt ein NEUTRALER Block (weder reich noch Teil der assistant-Zeile der Karte).
- **Der Wirt löst Ersetzungsbereiche positionell auf**: die Bereiche von `surfaceOp.replace` werden über `indexOf(start)..indexOf(end)` aufgelöst, und `sourceEventSeqs` müssen JEDES Knoten in diesem positionellen Ausschnitt nennen. Ein Ersetzungs-Marker erbt die Position dessen, was er ersetzte, daher ist die Knotenliste nicht numerisch aufsteigend; die alte numerische Bereichsspanne verpasste injizierte user/messages und bestehende Marker, und der Wirt wies die Karte ab. Der Executor pflegt jetzt die Post-Falt-Oberflächenpositionstabelle und veröffentlicht sowohl die Karte als auch jeden Rausch-Stumpf als positionellen Ausschnitt.
- **A1b vergiftete sich selbst**: `isMidTurnForcedCompaction` zählte Ereignisse OHNE turn-Markierung als „Ereignisse dieses Turns", sodass das vom vorherigen Schnitt geschriebene `compaction/prune`-Manifest vom Marker des nächsten Turns getroffen wurde; jeder folgende Turn gab daraufhin nach und das Rauschen hörte auf zu falten. Es zählen jetzt nur noch Ereignisse mit `data.turn === turn`.

### Geändert

- **Ohne Gate als Standard**: die turn-tail-Komprimierung läuft bei JEDEM `turn/end`, unabhängig von Turn-Index und Kontextfenstergröße (Semantik am 2026-12-01 vom Nutzer korrigiert; spec A4 aktualisiert). `floorFraction`/`floorCapTokens` werden zur OPTIONALEN Bremse (Standard 0 = aus); die Verschiebung des `intent-gate` von 0.45 → 0.8 bleibt und regelt die Kosten des Erzählkanals.
- **Die Trigger-Untergrenze war toter Konfigurationsstatus**: beide Schlüssel wurden geparsed, schema-geprüft und dokumentiert, aber der Executor reichte sie nie ans Gate weiter. Ein Resolver (`resolveTurnTailFloor`) speist jetzt Gate und Entscheidungsdatensatz.

### Hinzugefügt

- `scripts/turntail-replay.mjs`: offline Replay echter Sitzungsprotokolle (Multi-Frame zstd-Dekodierung + das `foldSurface` des Wirts selbst, um die Oberfläche Turn für Turn zu verifizieren) mit drei Invarianten (der Span verlässt tatsächlich die Oberfläche / Obergrenze der Rauschbehaltung / Fehlerzeilen wörtlich); jeder Verstoß beendet mit 1, und `--freeze` snapshots den Korpus mit einem sha256-Manifest. Gemessen auf einer echten Sitzung mit 22 Turns: 20 Karten, 234,0k Tokens gespart.
- Entscheidungsdatensätze tragen jetzt `floor` / `liveTokens` / `contextWindow`, sodass eine `below-floor`-Zeile die Zahl nennt, die sie blockierte.

## 0.16.0 - 2026-12-01

- feat(turn-tail): turn-tail-Komprimierung landet (Plan turntail-fix). Neues `runtime/turn-tail/` (Delta-Extraktion mit den drei Redundanz-Regeln, cross-turn-Rausch-Vorverarbeitung, Segment-Komprimierung, Karten-Montage, Gate-/Modus-Entscheidungen, ein Executor `planAndPublishTurnTail`) plus `runtime/turntail-index.ts`. Jeder `turn/end` ersetzt die assistant/tool-Ereignisse dieses Turns durch eine `CCI turn 尾卡`: wörtliche Fehlerzeilen zuerst (`linePool`-Familien + Exit-Codes ungleich null), dann read/write/exec/assistant-Segmente, dann eine Redundanz-Fußnote. Die Veröffentlichung nutzt denselben bewährten `compaction/prune` + `surfaceOp: replace`-Transaktionszug über die neuen `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise): historische progress-union-Protokoll-Erinnerungen werden in demselben Vorverarbeitungsschritt als Rauschen gefaltet wie historische reads (883 Zeichen / ~347 tok je; eine Sitzung hielt gleichzeitig sieben). Das Falten läuft bei JEDEM `turn/end`, unabhängig vom 450k-Gate und von allen drei Schaltern (spec B6), behält die neueste und lässt die Originale über seq abrufbar. progress-union selbst bleibt unberührt.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; ein unbekanntes Fenster fällt geschlossen; das Wachstum seit der letzten Landung muss 50k überschreiten. `INTENT_GATE_FLOOR_FRACTION` wandert 0.45 → 0.8 mit derselben 450k-Obergrenze.
- feat(config): fünf neue `sediment`-Schlüssel (`tailRoundsKept` 0-3 Standard 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), streng geparsed.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` liefert die jüngsten Entscheidungen (einschließlich Übersprungsgründen), persistiert in `turntail-<session>.jsonl`.
- change(tail-trim): `landOldestTailTrimGroup` läuft jetzt nur, wenn tail-trim der AUSGEWÄHLTE Modus ist, und `sedimentTurnEnd` kehrt bei `sediment.enabled === false` nicht mehr früh zurück — das Rauschfalten muss weiterhin laufen.

## 0.15.8 - 2026-11-25

- fix(ci): das Lint-Gate ist wieder grün, damit der Veröffentlichungs-Workflow überhaupt laufen kann. Zwölf Fehler ließen `pnpm lint` seit 815b870 scheitern und blockierten `.github/workflows/release.yml` an seinem Gate-Schritt: zwei in `client/settings-section.tsx` (ein toter `= false`-Initialisierer und ein leeres `catch`), drei ungenutzte Imports in `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`) und fünf `no-explicit-any`-Casts in `tests/runtime/source-kind-audit.spec.ts`. Kein Verhalten änderte sich: der `ok`-Schlüssel wird nun einfach ohne Initialisierer deklariert (jeder Pfad weist ihn zu), das leere `catch` trägt seinen Grund als Kommentar, und der Test liest das bereits typisierte `message.source`, statt es weg zu casten.
- fix(runtime): `registerCutsRoute` und `cut-index.ts` laden über statische Imports statt `require()`. Der Kommentar, der einen zirkulären Abhängigkeitsstreit behauptete, war veraltet — `cut-index.ts` importiert nur `node:fs` und `node:path` — und `writeFileSync` reitet jetzt auf der bestehenden `node:fs`-Importliste, statt beim Truncieren lazy gezogen zu werden.
- feat(ci): `scripts/release-notes.mjs` hinzugefügt (derselbe null-Abhängigkeiten-Generator, den die Standard-Ein-Paket-Repos ausliefern). Schritt ⑧ des Veröffentlichungs-Workflows hat ihn schon immer aufgerufen, ohne diese Datei wäre also die erste CI-getriebene Veröffentlichung nach dem Registry-Schreibvorgang gescheitert. Quellen-Priorität ist `RELEASE-NOTES-v<ver>.md` > `CHANGELOG.md`-Abschnitt > tag-Commit-Nachricht, und ein Rumpf unter 80 Zeichen oder mit einem Stub-Marker wird abgewiesen.
- fix(ci): der Veröffentlichungs-Workflow verpackt und veröffentlicht jetzt aus `packages/selector`, nicht aus der Repository-Wurzel. Das Wurzel-Manifest trägt denselben `name` — es ist die git-Installationsfläche, dessen `dsh.bundle.patch` nach `packages/selector` zeigt — aber es hat kein `files`-Feld, weshalb `npm publish` an der Wurzel 349 Dateien / 18 MB einschließlich `.agents/plans/` und `.github/` ausgeliefert hätte, und ohne `dsh.plugin.json` auf Wurzelebene hätte die installierte Datei nicht geladen. Die Veröffentlichungsfläche ist `packages/selector` (38 Dateien / 13,7 MB). Die Wurzel bleibt bewusst non-private, damit `dsh install https://github.com/...` weiter funktioniert.

## 0.15.7 - 2026-11-25

- fix(bundle): `registerCutsRoute` trägt jetzt den Doppelrouten-Schutz (issue #11). `cordis.patch.yml` hängt dieses Paket an zwei Zeilen, also läuft `apply()` zweimal gegen denselben `webServer`; die zweite Montage kollidierte auf `/endpoint/dsh-context-compression-improved/cuts`, warf `webserver: duplicate exact route`, und der neu werfende catch von `apply()` machte daraus eine fehlgeschlagene Zeile, eine zurückgerollte Installation und eine schreibgeschützte Einstellungs-Karte. Die anderen fünf Routenfamilien trugen `isDuplicateRouteError` bereits; cuts war die einzige ohne. Die Korrektur spiegelt ihre Geschwister: einzelner Registrierungs-Schutz, direct/inject Doppelkanal, Duplikat als Erfolg behandelt, `ctx.effect`-Entsorgung, und Nicht-Duplikats-Fehler werden herabgestuft, damit eine einzelne unmontierbare Route nicht die ganze Zeile mitreißt.

## 0.12.1 - 2026-11-25

- feat(guide): Die Einführung erhält Schritt 4 «Komprimierung und Folding über lokale Direkt-Endpunkte» (zh + en) — im Schätzerkanal «direkter OpenAI-kompatibler Endpunkt» + Endpunkt-Adresse (/v1) + kleines Modell (dieser Block wird nur im «TokenPilot-Heuristik-Modus» angeboten); die zweistufigen Endpunkte des turn-tail-Foldings (Durchsatz-Stufe ≤2K / Stabil-Stufe 2~8K) laufen über `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`. Bleibt man beim «Wirtsmodell», teilen sich Komprimierung und Unterhaltung denselben provider/model, und jeder Schnitt pro Turn zehrt an den Dialog-Tokens. Die ersten drei Schritte blieben wortwörtlich unverändert.
- feat(guide): Der Einstieg «Erneut ansehen» wanderte vom Fuß der Einstellungsseite unter Titel und Beschreibung vor die Tipps und wird jetzt konstant gerendert (zuvor erschien er nur eingeklappt). Übersprungsmarkierung und die Hülle in zehn Sprachen bleiben unverändert (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide): Einführung bei erster Nutzung (3 Schritte) — dreistufige Anleitung oben auf der Einstellungsseite: Komprimierungs-Stufe (ausgewogen / sparend / PTC; Codeskelett, turn-tail-Sedimentierung und turn-weise Absichts-Zusammenfassung sind orthogonale Schalter, nur der Auto-Compact-Wasserstand hängt an der Stufe), Einfrier-Strategie der ersten Runde (eine Sitzung wird beim ersten beobachteten Lauf eingefroren, «aktuelle Sitzung reagiert nicht» heißt nicht «Speichern fehlgeschlagen»; die Sedimentierung zieht Originalnachrichten aus der Dialogansicht, zurückholbar über die laufende Nummer der Karte) und Überwachungs-Werte (Netto-/Brutto-/Negativ-Ersparnis, Cache-Trefferquote und Kostenschätzung im Schwebepanel; «Ersparnis (dieser Prozess)» auf der Einstellungsseite ist vor dem ersten Schnitt leer). Konstanter Wiedereinstieg am Fuß.
- feat(guide): Die Hülle der Einführung bringt zehn Sprachen mit (zh·en·ja·ko·fr·de·it·ru·es·pt), wählt die Wörter über `<html lang>` und fällt bei Unkenntlichkeit auf en; der Schritttext ist zh/en, übrige Sprachen fallen auf en zurück und lassen keine Lücke. Sowohl Skip als auch «Erste Schritte» schreiben `dsh.guide.context-compression.skipped` — nach dem Ansehen kommt sie nicht automatisch wieder, danach ist sie am Fuß erneut öffenbar.
- Die Einführung `packages/selector/src/client/guide.tsx` ist eine generierte Kopie von `mine-dsh-plugins/_tools/guide-kit/guide.tsx` (oben mit Banner «nicht von Hand ändern»); neun eigene Plugins teilen dieselbe Interaktion, und Stil-Injektion wie Speicherzugriff laufen vollständig über Fähigkeitsprüfung + try/catch.
- Gesamtstand: 899 Tests / 899 bestanden / 1 übersprungen.

## 0.11.4

- i18n: Portuguese (pt-BR) ergänzt — Laufzeit-Wörterbuch (`Português (Brasil)` in der Sprachliste des selectors), `locale/*.json`-Paketmetadaten für alle zehn Sprachen, README-/CHANGELOG-Spiegel und bidirektionale Navigationslinks.

## 0.11.3

- Warnrauschen der Mehrsprachigkeits-Registrierung behoben: `addLanguage`/`register` überspringen eine doppelte Registrierung jetzt wohlwollend (wie media-lens).
- Typfehler auf der Serverseite behoben: `candidates[0]` ist unter `noUncheckedIndexedAccess` `string | undefined`, jetzt ein `as const`-Tupel.

## 0.11.2

- Terminalfläche (dsh-tui / Desktop-Befehlspalette selben Ursprungs): schreibgeschützte Ansicht der Komprimierungs-Einstellungen (status).

## 0.11.0 - 2026-11-07

- sediment: turn-tail-Sedimentierung (Standard AUS, `sediment.enabled`-Gate) — atomarer Ganz-Turn-Ersatz mit drei Schutzschaltern (nur reason=completed / Qualitätsstufung des Schlusses: closing ≥ floor → closing, sonst fold-modell, sonst nur mechanisch / Schwanzrunde bleibt immer erhalten), zeilenweiser Schutzpool (signals.ts, 0.4 % Größe für 100 % Fehlerzeilen-Rückruf), Maskenzeile für große reads und Datei-Schreibvorgänge (manifest zuerst, Skelett-Rand), Umschreibkosten-Schutz (gespart ≥ Schwanz-Umschreib × ratio; Gemeinde-Verteidigung gegen 1:15 Nachzahlen), Verkürzungsnachweis vor jeder Veröffentlichung und `publishSettledCard()`, das die generation-gate-entkoppelten tail-trim-Veröffentlichungsfläche weiter nutzt. PTC-bewusste Alters-Kurzschlussregel (Omnibus-Runner registriert + keine direkte Schreibfamilie beobachtet ⇒ regelbasierte superseded-Alterung aus, nur solange sediment an) und ein K=5-Negativ-Rückkopplungskreis, der auf konservativen Modus verengt (Umschreibschutz ≥5x, nur frische große Schnitte). Fold-Kanal (fold-router.ts): gestufte LAN-Endpunkte ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K abgewiesen, Warteschlangentiefe 1, Wiederholungen 0, max_tokens 400; Beobachtungszeile `context-compression sediment fold (…): tier=… ok=… latencyMs=…`, gelesen von scripts/sediment-latency-report.mjs (p50/p95/p99). Die Landung ist gegen den echten langlebigen Ereignis-Umschlag festgenagelt (tests/runtime/sediment-real-shapes.spec.ts).
- shallow: Paar-Primitive für Upgrade-Verwurf — `type(path)` O(1)-Kopfprobenwahl (≤2KB, Fünf-Formen-Klassifikation), `skeleton` mit aufgeteiltem Checkpoint (pfad/abdeckung/ref/Struktur-Fingerabdruck, nie verwerfbar) + Rumpf, `discard(ref)` mit richtungs asymmetrischem Abdeckungsschutz (voll gelesen ⊇ skeleton-Abdeckung ⇒ verweigern), Geschwisterpaar-Fußzeile bei vollständigen reads, retrieve-als-undo; vom Modell ausgelöste Verwürfe werden getrennt gebucht (`component: shallow-discard`), damit der Rückkopplungskreis sie nie falsch zählt.
- ui: Einstellungszeile (derselbe Abschnitt wie codeSkeleton, neun Sprachen), Überwachungs-Sedimentierungsblock (Schnitte / konservativer Grund), Panel-Offenlegungstext für die oberflächen sichtbare Entfernung; Lehr-Stufen-Vorlage auf docs/shallow-teaching-preset-template.md (Stufe des Presets, null Injektion für Nicht-PTC-Presets).
- gates: Wurzel- engines/peers auf Range-Form migriert (`>=0.1.1-rc.2 <0.3.0`) mit Range-Form-Prüfung in verify-release; package-contract-Spec single-gequellt aus scripts/hosts.mjs; die Range- engines werden von Wirt 0.2.1-rc.5 bei einer echten Installation akzeptiert, wo 15+ enum-förmige Plugins übersprungen werden.

## 0.10.2 - 2026-10-28

- fab: Die Lagespeicherung des schwebenden Balls der Überwachung wechselt auf Viewport-Anteile ({fx,fy}, 4 Nachkommastellen) — Eckfolge-Versprechen bei Neustart/Maximierung/Auflösungswechsel, als Ersatz des absoluten Pixelmodells, das nur *gut aussah*, weil der Resize-Clamp es auf Bildschirm hielt. Alte {x,y}-Archive normalisieren beim Laden (null Migration). Das reine Layout-Modul `src/client/fab-pos.ts` ist byte-identisch mit dem von dsh-browser-cdp (Disziplin der zweiseitigen Synchronisation); festgenagelt von fab-pos.client.spec.ts (6) + neu geschriebenen monitor-fab-Lagespecs (Anteil persistiert / alte Werte normalisieren / Resize leitet neu ab).

## 0.10.0 - 2026-10-24

- hosts: Deklarationsseitiger Enum-Nachtrag für 0.2.1-rc.3 (18 rc; Vertragsebene null Diff laut Quellenanalyse des Wirts) — zusammen mit der unten genannten Statistik-Funktion ausgeliefert.

- stats: sitzungsweises Panel und Persistenz — drei Messtiefen der Ersparnis (Bestandsmesser / kumuliert über N call integriert / Cache-berechtigte Kostenschätzung) in SQLite (`~/.dsh/storages/dsh-context-compression/stats.sqlite`, zwei Treiber: better-sqlite3 optional → `node:sqlite`, sichtbarer Rückfall bei Fehlen); claims gehen über den zusammengesetzten Primärschlüssel (session_id, absoluter seq, kind, component, basis) idempotent ein (Verteidigungs-Assertion gegen die zwei Lehren aus BC #2671), Originaltext und Freitext gehen nie in die Persistenz; Buchhaltung des Rückrufs korrigiert (offset grenzt an die überlebende Fläche, gleiches basis das negativ kippt faltet a−(b+R) mit Untergrenze −b, Verdrängungsschutz des Ringpuffers schützt die langen Einträge); Verhaltensrücktrag alter Sitzungen-jsonl (sessionQuery-Dienstfläche zuerst + schreibgeschützter Generations-Decodierungs-Rückfall, chunkweise Einreihung, Wasserstand idempotent, nie ein Sitzungsdatei-Schreibvorgang); neuer paginierter Panel-Endpunkt `GET /savings/sessions` (/savings- und /monitor-Vertrag bleiben eingefroren); Echtzeit-Panel-Befehle `/ccip` (rows/mode/session/flush/backfill, optionale commands-Injektion sechs Linien sicher); neue Panel-Schlüssel in 9 Sprachen und Ersetzung des Textes «Nach Neustart null» ; errorMessage der Prüfung auf erste Zeile + gekürzte Säuberung (Freitext bleibt außerhalb der Persistenzfläche).

## 0.9.0 - 2026-10-08

### Hinzugefügt

- **Eine Version für jede Harness-Linie**: 0.9.0 ist eine einzelne Veröffentlichung, die
  alle 15 rc von 0.1.0-rc.2 bis 0.2.0-rc.2 (sechs Host-Linien) bedient. Das
  linienweise dist-tag-Schema wird eingestellt — nach der Veröffentlichung zeigen
  `latest`, `dsh-0.1.2`, `dsh-0.1.5`, `dsh-0.1.7` und `dsh-0.2.0` alle auf 0.9.0.
- **Drei-Generationen-Einstellungs-Taille**: Beim Start erkennt das Plugin, welche
  Einstellungsfläche der Host bereitstellt — den Legacy-Dienst `settings.register`
  (0.1.0-0.1.5) oder loader-verwaltete volatile Konfiguration + `configForms`
  (0.1.7+/0.2.0) — und aktiviert nur die passende Client-Fläche (`settings.section` vs.
  `configForms`), auf 0.1.7+ zusätzlich die Karte `plugins.bundle.config`.
- **Einstellungsbrücke**: Auf Legacy-Linien lesen und schreiben Tools über einen
  leaseschreibbaren Einstellungs-Namespace (umhüllte Tool-Ergebnisse); auf modernen
  Linien lesen sie das configForms-Dokument direkt, und Bridge-Schreibvorgänge liefern
  by design 409.
- Die Karte `plugins.bundle.config` rendert die vollständige Einstellungskomponente über
  ein closure-erzeugtes `useCompression` (die Paketdetail-Kette hat kein hookContext,
  daher ist entry-level Hook-Injection dort nicht verfügbar).

### Behoben

- Der Generierungs-Probe cached keine vorläufige Antwort mehr zur Wire-Zeit: Das Fehlen
  des settings-Dienstes während der Row-Komposition (vor Existenz der Host-Dienste) wird
  bei der tatsächlichen Injection neu entschieden — der Legacy-Lease-Arm war zuvor auf
  0.1.0 tot.
- Der Tail-Trim-Validator vergleicht die source kind des Ersatzes mit dem
  generationsgesteuerten Schreiber statt mit einer hartcodierten Plugin-id und verwirft
  seine eigene Legacy-Umhüllungs-Ausgabe nicht mehr.
- Der configForms-Client-Arm löst den Dienst über die `.configForms`-Eigenschaft des
  injizierten Owner-Context auf; der rohe Context als Handle ließ `get()` `undefined`
  zurückgeben, und die Host-Slot-Grenze stufte die Einstellungssektion auf 0.1.7 in eine
  tote Zelle ab.

### Geändert

- Alle `@deepseek-ai/dsh-*`-Peer-Bereiche und `engines.dsh` zählen die 15 rc explizit auf,
  sodass kein Engine-/Peer-Gate die Installation auf einer Host-Linie blockiert.


## 0.8.0-beta.1 - 2026-09-30

### Geändert

- Harness-0.2.0-Kompatibilitätslinie: alle 23 `@deepseek-ai/dsh-*`-Peer-Bereiche auf
  `>=0.2.0-rc.1 <0.2.1-0` angehoben, und `engines.dsh` zieht in allen drei Manifesten nach
  (Root, Selektor-Paket, Plugin-Manifest). `publishConfig.tag` wird zu `dsh-0.2.0`; die
  0.1.7-Linie wird weiterhin über `dsh-0.1.7` (nun `0.7.0-beta.1`) beliefert, die
  0.1.5/0.1.2-Linien über ihre eigenen Dist-Tags.
- 39 der 41 fixierten Overrides und 46 der 48 Dev-Dependencies auf `0.2.0-rc.1` gehoben;
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) und `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`) behalten ihre Fixierung — keines der beiden Pakete hat eine
  0.2.0-Linien-Veröffentlichung.
- Release-Gates neu ausgerichtet: das Harness-Pin des E2E mit gepackter Installation checkt nun
  den offiziellen `dsh-v0.2.0-rc.1`-Baum aus (`4878cdab`), und der Vertragstest der gebauten
  Artefakte prüft den Client-Slot `configForms` (umbenannt von `settingsScope` auf der
  0.1.7-Linie).

## 0.6.5 - 2026-09-29

### Behoben

- Ausrichtung der Dev-Dependencies auf die Harness-0.1.7-Linie: 46 der 48 `@deepseek-ai/dsh-*`
  Dev-Dependencies wechseln von der präzisen `0.1.5-rc.2`-Fixierung zur präzisen
  `0.1.7-rc.2`-Fixierung, und `pnpm-lock.yaml` wurde aus einem sauberen Baum regeneriert.
  Typecheck, Build, Test, Lint und `verify:release` laufen nun gegen die echte
  0.1.7-rc.2-Basis, statt die 0.1.7-Anpassungen gegen 0.1.5-Eingaben zu validieren (ein falsches
  Grün). Zwei Pakete haben überhaupt keine 0.1.7-Linien-Veröffentlichung und behalten ihre
  installierzeitigen Fixierungen: `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) und
  `@deepseek-ai/dsh-code-runtime` (`0.1.5-rc.3`). `react-dom` erhält eine explizite
  `^18.2.0`-Dev-Dependency, damit eine frische Auflösung React-DOM 19 nicht mit React 18 unter
  den Testsuiten paaren kann.
- Die Settings-Naht des Test-Hosts wurde gegen den echten 0.1.7-Host neu gebaut:
  `SettingsProvider` existiert in `@deepseek-ai/dsh-settings` nicht mehr (ersetzt durch die
  deklarativen `SettingsForms`), während das Plugin den Legacy-Lesezugriff `ctx.settings.get(ns)`
  als Host-Form-Fallback behält. Die Specs mounten nun eine vendored Kopie des
  0.1.5-rc.2-Providers (`tests/helpers/legacy-settings/`), um genau diesen Fallback zu
  üben, und der Legacy-Namespace-Registrar verengt den Dienst an der Naht. Der Live-Test des
  DeepSeek-Harness registriert den Provider über die 0.1.7-Adapter-Naht statt über das
  entfernte in sich geschlossene `llm-deepseek`-Plugin.
- Durch die echte Basis aufgedeckte Test-Anpassungen: die Compaction-Engine-Fixtures übergeben
  `headroomTokens: 0` (0.1.7-rc.2 setzt standardmäßig einen Compaction-Headroom von 65536
  Tokens, der die 1k-Token-Sondenfenster der Fixtures verschluckt), und die
  Tool-Result-Asset-Assertion folgt der erstklassigen `role: 'tool'`-Nachrichtenform (kein
  umhüllender `tool-result`-Inhaltsblock mehr).
- Release-Gates erneut auf die offizielle 0.1.7-Veröffentlichung fixiert: `verify-release.mjs`
  und das gepackte E2E prüfen nun Selektor-Peers `>=0.1.7-rc.1 <0.2.0-0`, und der
  offizielle-Harness-Klon des gepackten E2E prüft den Tag `dsh-v0.1.7-rc.2` (Commit `477b4f42`,
  Baum `e3e63253`).
- `packages/selector/dsh.plugin.json` trägt nun die Release-Version (0.6.5; jedes frühere
  0.6.x lieferte sie fixiert auf 0.1.0) und deklariert den ehrlichen Engine-Bereich
  `>=0.1.7-rc.1 <0.2.0-0`.
- Lint-Schulden aus den manuellen 0.6.3-Anpassungen getilgt: ungenutzte Imports/Lokale in
  `src/index.ts`, `src/client/index.ts`, `src/pruner.ts` und drei Host-Specs entfernt; der
  Scan der Staging-Reste der laufenden Generation wird nun auf den eigenen Store der Spec
  beschränkt, damit eine nebenläufig publizierende Spec ihn nicht zum Scheitern bringen kann.

## 0.6.4 - 2026-09-26

### Behoben

- Der Locale-Binder des Clients ist eager: ein Wechsel der Host-Locale rendert die
  Kompressions-Einstellungs-UI nun ohne Remount neu.
- Aus einem Stash veröffentlicht und nie in einen Zweig committet (der Arbeitsbaum, der sie
  veröffentlichte, ging verloren); compat/0.1.7 stellte den exakten Inhalt in 0.6.5 wieder her
  und verifizierte ihn byteweise gegen den Registry-Tarball, bevor es weiterging.

## 0.5.4 - 2026-09-20

### Behoben

- Die Installationsfläche deklariert `@deepseek-ai/schemastery` als Laufzeit-Abhängigkeit. Die
  gepackte Runtime importiert sie bedingungslos (`import z from '@deepseek-ai/schemastery'` in
  `packages/selector/lib/index.js`, `lib/pruner.js` und `lib/advisor-state.js`), aber 0.5.3
  deklarierte sie nirgends, wo eine konsumierende Installation sie liest: das ausgelieferte
  Root-Manifest listete nur `@huggingface/tokenizers` und `js-yaml`, und
  `packages/selector/package.json` führte sie als Peer, was kein Paketmanager für ein
  verschachteltes Paket konsultiert, das er installiert. Die Auflösung hing daher von einem
  unrelated installierten Paket ab, das `@deepseek-ai/schemastery` ins Profil hob. Bei einer
  sauberen Installation fiel der Import auf den Shared-Module-Fallback der
  Harness-Installation unter `$DSH_HOME/profiles/node_modules` zurück; enthielt dieser Fallback
  kein gebautes Paket, scheiterte jeder Plugin-Einstieg am Laden und der Host startete ohne die
  Bundle-Schicht. Beide Manifeste fixieren nun `3.18.2`, die Version, gegen die diese
  Veröffentlichung gebaut und getestet ist, und das Selektor-Paket behauptet keine
  Peer-Verpflichtung mehr, die es nicht hat.

### Hinzugefügt

- `verify:release` leitet die Abhängigkeiten der Installationsfläche aus den nackten
  Spezifizierern ab, die die gepackten Runtime-Dateien importieren, statt
  `@huggingface/tokenizers` und `js-yaml` von Hand zu nennen. Welche Pakete mit dem Plugin
  ausgeliefert werden und welche die Harness-Installation bereitstellt, ist eine geprüfte
  Liste, und ein Import, dessen Anbieter in keinem der Manifeste steht, lässt das Gate mit dem
  fehlenden Namen scheitern. Das Gate wurde als Negativkontrolle gegen die unfixierten
  Manifeste hinzugefügt, bei denen es an `@deepseek-ai/schemastery` scheiterte.

## 0.5.3 - 2026-09-20

### Behoben

- Der Bundle-Patch setzt das eingestellte Review-Route-Flag nicht mehr. `reviewQueueRoute` war
  aus dem Config-Schema des Plugins entfernt worden, als das Review-Gate eingestellt wurde,
  blieb aber in `packages/selector/cordis.patch.yml` stehen, wo es eine Route bewarb, die sich
  nie registrieren kann. Hosts tolerieren den unbekannten Schlüssel heute (das Plugin lädt und
  dient — auf einem Live-Host verifiziert), dies ist also ein veralteter Konfigurationsdefekt
  statt eines Bruchs, würde aber auf jedem Host brechen, der die Plugin-Konfiguration streng
  validiert.
- Generierte Artefakte sind auf LF fixiert (`packages/selector/lib/** text eol=lf`). Mit
  `core.autocrlf=true` schrieb jeder Checkout die committeten `lib/**` auf CRLF um, sodass
  jeder Zweigwechsel oder Merge das gesamte Artefaktverzeichnis als modifiziert meldete, allein
  wegen EOL-Unterschieden. Aus diesem Zustand wurde nie etwas committet, aber jeder Baum sah
  schmutzig aus, und ein echter Artefaktwechsel hätte sich dahinter verbergen können.

### Hinzugefügt

- Eine Negativkontroll-Vertragsfixierung auf den Bundle-Patch: er scheitert, wenn ein
  eingestellter Config-Schlüssel im Patch gesetzt ist (geprüft auf schlüsselsetzenden Zeilen,
  der erklärende Kommentar darf den Schlüssel weiterhin nennen), und verlangt, dass das
  Live-Flag `estimatorCatalogRoute` verdrahtet bleibt.

### Tests

- Der Client-Sitz-Vertrag fixiert auch die Verschlechterung auf älteren Hosts: ein Host, der den
  Sitz nicht deklariert, weist die Registrierung an der Slot-Grenze zurück, und `apply()` muss
  sie schlucken und warnen, statt jeden Einstellungseintrag mit in den Abgrund zu reißen.

## 0.5.2 - 2026-09-20

### Geändert

- Die Review-Pipeline mit menschlichem Gate (Beta) wird **eingestellt**. Ihre Semantik wird
  durch Rat ersetzt: das Nutzenmodell preist jede Runde weiterhin als EINE zusammengeführte
  Mutation, aber das von ihm berechnete Band (`profitable` / `high-impact` / `slow-payback` /
  `unpriceable` / `not-worth-it`) wird nun als `reduction-advice`-Audit-Eintrag veröffentlicht
  und auf der Advisor-Report-Route als Snapshot abgelegt — es hält, verzögert oder schreibt
  nie eine Reduktion zurück. Das Gate widersprach der eigenen Anforderung der Funktion (eine
  Reduktion darf die automatische Verarbeitung nie blockieren) und leitete mit den
  ausgelieferten Defaults (`reviewMode` an plus ein High-Impact-Schwellwert von 4.000 Tokens
  gegen einen Fresh-Trigger von 8.192 Tokens) 100 % eines Fresh-Batches in die menschliche
  Review um, sodass der automatische Pfad für jeden, der sich eingeschaltet hatte, faktisch
  aus war. Die Ratsschwellen sind nun Modulkonstanten (α `0.1`, High-Impact `4.000` Tokens):
  nichts wirkt auf sie, sie sind also keine Einstellungen mehr.
- Mit dem Gate entfernt: die Review-Queue und ihr `storageDomain`-Adapter, die prozessweite
  Registrierung, die HTTP-Routen `review-queue` / `review-decide` und das
  Deployment-Flag `reviewQueueRoute`, das Client-Panel `shell.overlay`, die
  Einstellungsschlüssel `reviewMode` / `reviewTimeoutTurns` / `cacheHitDiscountAlpha` /
  `reviewHighImpactTokens` und die Audit-Art `review-outcome`. Die vier
  Einstellungsschlüssel werden von beiden Dekodern weiterhin AKZEPTIERT und IGNORIERT — ein
  bestehendes Dokument (das Live-Dokument trägt `reviewMode: false`) lädt weiter und rendert
  weiter seine Einstellungskarte — und erreichen nie die aufgelöste Richtlinie. Die
  schreibgeschützte Route `GET .../advisor-report` liefert zusätzlich `lastAdvice`.

### Hinzugefügt

- Regressionsfixierungen für die Einstellung: eine Host-Integrations-Spec fährt genau die
  Einstellungen, die früher alles umlenkten (`reviewMode: true`, `reviewHighImpactTokens: 1`),
  und bestätigt, dass der Fresh-Batch LANDET, beschrieben durch einen
  `high-impact`-Ratseintrag; eine Deprecation-Vertrags-Spec fixiert accept-and-ignore für die
  eingestellten Schlüssel sowohl im Runtime-Parser als auch im Browser-Dekoder.

### Rollback

- Installieren Sie die letzte Veröffentlichung erneut, die das Gate noch ausliefert:
  `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  dann `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Behoben

- Die nebenläufige Preset-Overlay-Komposition einer Identität scheitert unter Windows nicht
  mehr. Die Veröffentlichung ist nun pro Zielpfad serialisiert, und wenn das atomare Umbenennen
  das Rennen dennoch verliert, wird bestätigt, dass das Ziel bereits den
  `{mtimeMs, size}`-Standingschlüssel dieser Staging-Datei trägt, bevor die Veröffentlichung
  Erfolg meldet. Windows `MoveFileEx` meldet das verlorene Rennen als `EPERM`/`EBUSY`, wo
  POSIX `rename` das Ziel einfach ersetzt, wodurch `standingKeyFor()` beim nebenläufigen
  Sitzungsstart warf. Ein nicht passendes Ziel scheitert weiterhin laut, sodass eine still
  wiederverwendete Generation verboten bleibt.
- Release-Gate- und Testreparaturen, die dies und andere vorbestehende rote Gates versteckt
  hatten: veraltete Bezeichner und ein eingestellter Audit-Grund in den gepackten Smokes, eine
  veraltete Client-Inject-Erwartung und Windows-spezifische Spawn-Fallen (`git` und mehrzeilige
  `node -e`-Skripte wurden über `cmd.exe` geroutet, das ihre Argumente umschrieb).

## 0.5.0 - 2026-09-20

### Hinzugefügt

- Beratender Relevanz-Advisor (nur Statistiken und Vorschläge, standardmäßig aus): an jeder
  Turn-Grenze fasst eine Fire-and-forget-Runde die Tail-Task-Semantik der Sitzung aus dem
  letzten `todo/write`-Ereignis zusammen (mit Fallback auf kürzlichen Benutzertext), bewertet
  historische Tool-Result-Kandidaten inkrementell auf Inhalts- und Kommentar-Relevanz gegen
  die aktuelle Aufgabe und berechnet eine Prefix-Decay-Kennzahl (zeichendruckgewichtetes
  Relevanzmittel). Relevanzarme alte Segmente werden als `recertified` markiert — Vorschläge
  für spätere Entscheidungen zur History-Aggressivität; nichts verbraucht sie in dieser Runde,
  und die Advisor-Ausgabe kann nie eine Reduktion unterdrücken, verzögern oder umschreiben,
  die ansonsten landen würde (durch einen dedizierten Invariantentest fixiert). Konfiguration
  über die Einstellungsschlüssel `presetOptions.advisor*` (`advisorMode` `''|'host'|'direct'`,
  Standard `''`; der direkte Kanal verwendet den Estimator-Endpoint erneut; `SideChannel`
  erhielt einen optionalen Overrides-Parameter, sodass der Estimator-Transport geteilt wird,
  ohne seine Konfiguration zu teilen). Observierbarkeit: neue `advisor-outcome`-Audit-Einträge
  (inhaltsfrei, einer pro Phase: summary / scoring / decay) und eine schreibgeschützte
  HTTP-Route `GET .../advisor-report?sessionId=` (Opt-in-Deployment-Flag `advisorReportRoute`,
  Spiegelbild der Review-Routen). Client-UI bleibt in dieser Runde bewusst aus.

## 0.4.0 - 2026-09-20

### Behoben

- Das Plugin hängt nicht mehr von der gerouteten Modell-ID ab: jedes Planungs-Gate entscheidet
  nun auf Zeichenbasis (Unicode-Codepunkte über `characterPressure` / `pressureCost`) statt
  über exakte Tokenizer-Zählungen, sodass eine Route ohne gebündelten Tokenizer (das Live-
  `deepseek-flash`) Rewrites wieder landen lässt, statt sie still zu überspringen.
  Token-Schwellwerte behalten Namen und Werte (umgerechnet nach der dokumentierten
  4.0-chars/token-Konvention, fixierte Profilbasis unangetastet); Token-Zahlen werden zu
  Telemetrie, ehrlich gekennzeichnet durch das neue Feld `measurementBasis` in den
  Rewrite-Audit-Einträgen (`exact-tokenizer` vs. `characters`, mit
  `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'` bei Ableitung).
  Rollback: `git revert 7a1972a` stellt die exakten Tokenizer-Gates als eine Einheit wieder
  her; zuvor bestätigen, dass keine spätere Änderung eine davon abhängige Modell-ID-Spaltung
  wieder eingeführt hat.

### Hinzugefügt

- Batchweite Nutzenpreisbildung (R1): eine Review-Runde wird als EINE zusammengeführte Mutation
  preisgegeben — die Strafe für das Nachfüllen des Tail-KV-Cache wird einmal pro Batch statt
  pro Kandidat gezahlt, sodass echte Batches (5×50k mit einem 64k-Tail) das automatische Band
  erreichen statt alle zu verwerfen.
- Zeilenzuordnung zu Ursprungsereignissen (R9a): die terminale Normalisierung gibt gefaltete
  Zeilen zurück, die jeweils ihre 1-basierte Ursprungsereignis-Zeilennummer tragen; `retrieve`
  liest rohe Ereignisse, sodass gedruckte Bereiche sich zu den richtigen Zeilen auflösen.
- Dokument-Skelett und universeller Prosaerhalt (R8/R8b): strukturierte Dokumente behalten
  Überschriften, erste/letzte Zeilen von Abschnitten, Listenanfänge und Tabellenköpfe; jeder
  andere Nicht-Code-Text behauptet Kopf UND Ende mit einem R9-Zeilenbereichsmarker (Prosa wurde
  zuvor nur am Kopf abgeschnitten).
- Zweistufiges Suchfalten (R10, behebt D8): ein verlustfreier L1-Lokator pro Datei plus ein
  wassergefülltes L2-Inhaltskontingent.
- Nicht-adjazentes Häufigkeitsfalten (R11): getrennte exakte Wiederholungen (bis zu 8,37 %
  großer Resultate) falten zum ersten Auftreten plus einem gezählten Marker.
- Lange-String-Platzhalter (R12): base64/hex/UUID-Blobs werden zu Längenzusammenfassungen mit
  einem 16-Zeichen-Erkennungspräfix.
- Zweistufige HTML-Reduktion (R13, behebt D9): `html-slim`, dann `html-skeleton`, zeilenbündig,
  sodass ursprüngliche Zeilennummern überleben.
- R9b-Anker: zusammenhängende Masken zitieren ursprüngliche Zeilenbereiche, Streumasken melden
  `lines 1-N scanned, K kept`, und jeder Retrieve-Hinweis trägt ein einfügbares
  `{"ref":…,"start_line":N,"max_lines":80}`.
- Dokumentenzensus: Zusammenfassungen ausgelassener Dokumente listen Abschnittsüberschriften
  auf statt eines konstanten `0 error, 0 warn, N info`-Histogramms.

## 0.3.1 - 2026-09-18

### Geändert

- Das Runtime-Paket ist im Selektor-Paket aufgegangen: eine Installation bringt den gesamten
  Stapel mit, der Repository-Root ist die Installationsfläche (`name`, `main`, `types`,
  `exports` mit `./pruner` und `./invariant`, `dependencies`, `dsh`), und Toolchain, Skripte
  und CI wurden auf das einzelne Paket umgezogen. Die verifizierte
  Estimator-Katalog-Registrierung (doppeltes Präfix, bewachte Zwei-Kanal-Aktivierung,
  Anfragebezogene Dienstauflösung, sichtbare Lebenszykluszeilen) wurde mit einer hostseitigen
  Wache auf diese Linie wiederaufgespielt; das Settings-Schema, das `ab2175a` auf `z.any()`
  heruntergestuft hatte, ist wiederhergestellt, sodass die alltäglichen Custom-Defaults wieder
  veröffentlicht werden.
- Anpassung an den offiziellen DeepSeek Harness `v0.1.5-rc.2` auf diesem Zweig. Alle
  `@deepseek-ai/dsh-*`-Dev-Dependencies und der fixierte E2E-Host-Satz wechseln von
  `0.1.1-rc.2` zu `0.1.5-rc.2` (cordis `4.0.2`, schemastery `3.18.2`), einschließlich der neuen
  aufgeteilten Pakete (`dsh-session-projection`, `dsh-session-persistence`, `dsh-atomic-write`,
  `dsh-home-paths`, `dsh-sandbox` und verwandte) und des `dsh-client-store`-Client-Stacks.
- Surface-Replace-Operationen verwenden nun die v3-Form `startSeq`/`endSeq` mit gebrandeten
  `SessionSeq`-Werten; `compaction/prune`-Manifeste behalten die dauerhaften
  `start`/`end`-Felder. Ereignisse werden über Seq-Lookup von Surface-Knoten aufgelöst statt
  über Array-Indizierung.
- Das Client-Bundle importiert die entfernte `@deepseek-ai/dsh-client-runtime` nicht mehr:
  Settings-Typen kommen nun aus `@deepseek-ai/dsh-client-ui-settings`, und die
  Session-Hooks-Merges aus `@deepseek-ai/dsh-client-ui-session`. `engines.dsh
  >=0.1.5-alpha.1 <0.2.0-0` ist in beiden Paketmanifesten und in `dsh.plugin.json` deklariert.
- Harness 0.1.5 exponiert den Sitzungs-`agentPreset` nicht mehr an den Browser, sodass der
  Client Minimal-only-Sitzungen nicht mehr erkennen kann; der Selektor bleibt wählbar, und das
  alte Unavailable-Banner ist unerreichbar.
- Testsuiten für die 0.1.5-Semantik aktualisiert: cordis-Plugin-Starts verlangen `.await()`,
  der Token Meter verlangt ein gemountetes `SessionProjectionRegistry`, Assistant-Ereignisse
  tragen `stream: []`, und Settings-Namespaces sind einfache Strings.

### Behoben

- Die Estimator-Karte verlangt keinen API-Schlüssel mehr auf dem Harness-Host-Kanal. Die Wahl
  des Host-Kanals zeigt die Live-Provider/Model-Dropdowns, benennt die Route, die tatsächlich
  laufen würde (explizite Überschreibung, sonst der Sitzungsstandard), und rendert weder ein
  Schlüsselfeld noch eine zweite manuelle Modelleingabe: Basis-URL, Modell-Textfeld und der
  nur-schreibbare Schlüssel gehören allein zum direkten Endpoint-Kanal.
- `presetOptions`-Schreibvorgänge sind pfadadressiert. Das Schreiben der ganzen Sektion hat sie
  ersetzt, sodass das Anfassen eines zweiten Estimator-Felds (ein Provider, ein Modell, ein
  Endpoint) `estimatorMode` und jeden Nachbar-Override löschte — der Estimator wurde still
  abgeschaltet, während das Panel weiterhin einen erfolgreichen Speichervorgang meldete. Jedes
  Feld schreibt nun nur sich selbst, `undefined` löscht genau das Feld, das es nennt, und die
  Bestätigungslesung validiert denselben Feldsatz statt nur des Modus.
- Neue Abdeckung: `packages/selector/tests/preset-options-write.client.spec.ts`
  (pfadbegrenzte Schreibvorgänge, Nachbarerhaltung, explizite Löschungen, No-op-Patches,
  Meldung uncommitteter Schreibvorgänge) und
  `packages/selector/tests/estimator-channel.client.spec.tsx` (Felder pro Kanal,
  Katalog-Dropdowns, manueller Fallback).


### Hinzugefügt

- Neues Profil `tokenpilot-inspired`: eine vom TokenPilot-Paper inspirierte
  Fähigkeitenmatrix, geschichtet über die Balanced-Schwellwerte, explizit aus der
  Einstellungs-UI wählbar; jedes bestehende Profil behält eine byteidentische aufgelöste
  Richtlinie (erzwungen durch einen Golden-Test mit erfasster Basislinie).
- Byteidentische Deduplizierung wiederholter Tool-Resultate: ein übermäßiges Duplikat wird
  durch einen Zeiger auf das append-only-Ursprungsereignis des ersten Auftretens ersetzt
  (`dedupe-pointer`), mit einem SHA-256-Index pro Sitzung (2048 Einträge, Eviction nach
  Einfügereihenfolge, nur Hash+Seq-Metadaten).
- Guard gegen keinen Nettogewinn: Ersetzungen, deren Text nicht kleiner als das Original ist,
  werden abgelehnt, selbst wenn der exakte Tokenizer eine Token-Ersparnis meldet.
- Recovery-Freistellung: die Ausgabe von Recovery-Tools ist über einen vereinheitlichten
  Freistellungssatz pro Sitzung dauerhaft von jeder Reduktionsrunde ausgenommen und verhindert
  so eine Kompressions-Restauierungs-Oszillation.
- Auto-Compact-Zusammenfassungslokator: nach `compaction/end` erhält den gelandeten
  Zusammenfassungs-Checkpoint einen Exact-Sources-Block (verschatteter Seq-Bereich,
  Spill-Dateien, berührte Dateien), sodass weg-zusammengefasste Details wieder auffindbar
  bleiben; übersprungen, wenn er nichts Konkretes lokalisieren würde.
- Read-State-Semantik: ein historischer Lesevorgang, dessen Datei später mutiert wurde, ist
  `superseded` und nimmt den kleinen Platzhalter des ganzen Resultats; optionales
  error/warn/info-Clustering ausgelassener Zeilen wird an historische Platzhalter angehängt.
- Optionaler Residual-Utility-Estimator (drei Kanäle: off / Harness-Host-Modell / direkter
  OpenAI-kompatibler Endpoint) mit exponentiellem Backoff pro Sitzung, strengem Timeout,
  rein beratenden Urteilen, die die nächste Druckrunde verbraucht, und numerisch-einzelnen
  `estimator-outcome`-Audits. Die Estimator-Karte erscheint nur, solange das neue Profil
  gewählt ist; der API-Schlüssel ist in den Einstellungen nur-schreibbar und gelangt nie in
  die fixierte Richtlinie, Audits oder Protokolle.
- Neue Audit-Einträge: `summary-locator` und `estimator-outcome`; der Rewrite-Eintrag deckt
  die Deduplizierung über den `dedupe-pointer`-Reducer ab. Die Audit-Feld-Allowlists sind
  unverändert.
- Vereinfachte chinesische und englische Texte für das neue Profil und die Estimator-Karte;
  Unit- und Golden-Abdeckung unter `packages/runtime/tests/tokenpilot/`.

- Orthogonales Gate zur Komprimierung von Code-Skeletten (`codeSkeleton.enabled`,
  standardmäßig aus): die erste Exposition eines übermäßigen frischen Quellcode-Tool-Resultats
  kann ein Imports-und-Deklarationen-Skelett mit ausgelassenen Körpern und bewahrten
  Fehlerzeilen behalten und fällt auf die ursprüngliche Kopf-Kürzung zurück. Das Gate ist von
  jedem Profil unabhängig und an die exakte Tokenizer-Messung gebunden.
- Einstellungs-UI-Schalter für das Gate im Selektor-Einstellungsbereich, mit vereinfachten
  chinesischen und englischen Texten.
- Browser/Runtime-Dekode-Parität für die neue Sektion, Confirm-on-write-Vertragstests für
  `saveCodeSkeleton` und eine Erweiterung der Ganzdokument-Paritätsmatrix.

### Geändert

- Eine ESLint-Flat-Config-Baseline hinzugefügt (`pnpm lint`, in CI erzwungen) und eine
  `pnpm test:watch`-TDD-Schleife; tote Imports entfernt und zwei durch die Lint-Baseline
  aufgedeckte Fehlerpfade gehärtet.
- Dieses Repository wird nun als verbesserter Fork von
  `WilliamShi666/dsh-context-compression-selector` gepflegt; die Dokumentation erscheint auf
  Englisch, vereinfachtem Chinesisch, Japanisch und Koreanisch.

## 0.1.0 - 2026-09-03

### Hinzugefügt

- Stabile Veröffentlichung der DeepSeek V4 Flash Vision Tokenizer-Integration für
  `deepseek-v4-flash-vision-exp`, einschließlich exakter Textzählung und begrenzter
  Bild-Token-Schätzungen.
- Benutzerkonfigurierbarer modellgetriebener Auto-Compact-Schwellwert im
  Selektor-Einstellungsbereich.
- Auto-Compact-Schwellwertkopplung an die History-/micro-compact-Wasserzeichen jedes
  Standardprofils und die zugehörigen Kompressionsparameter.

### Geändert

- Der Schwellwert-Editor verwendet nun eine einzige direkte numerische Eingabe; der Slider und
  die fixierten Schnellwert-Buttons wurden entfernt.
- Der Runtime-Zugriff auf Sitzungsereignisse unterstützt sowohl den etablierten
  Harness-`events`-Accessor als auch die neuere öffentliche API `snapshotEvents()`.

## 0.1.0-beta.4 - 2026-09-02

### Behoben

- Unterstützung der offiziellen DeepSeek Harness `dsh-v0.1.2-alpha.5`-öffentlichen API bei
  gleichzeitiger Beibehaltung der Kompatibilität mit dem bestehenden `0.1.1-rc.2`-Peer-Bereich.
  Das Plugin besitzt nun die beiden kleinen unveränderlichen Wert-Helfer, die der neuere
  Harness nicht mehr exportiert, und verwendet dasselbe öffentliche
  `context-compression`-Namespace-Literal, das beide Settings-Implementierungen akzeptieren.
  Kein Harness-Kerncode wird verändert.

## 0.1.0-beta.3 - 2026-09-01

### Umfang

Dies ist eine gestaffelte Veröffentlichung. Exakte **Textklasse**-Token-Zählung für
`deepseek-v4-flash-vision-exp`, nach Bestem bemühte begrenzte **Vision-Klasse-Bild**-Schätzungen
und die Auto-Compact-Schwellwert/UI/Audit-Arbeit werden geliefert. Exakte Bildmessung bleibt
**UPSTREAM BLOCKIERT**: die aktuelle Messungsnaht exponiert weder die projizierten
Request-Bilddimensionen des Adapters noch die absolute serialisierte Position, sodass
Schätzungen nicht zu `exact-tokenizer` befördert werden können.

### Hinzugefügt

- DeepSeek V4 Flash Vision Unterstützung für `deepseek-v4-flash-vision-exp` über einen separat
  gebündelten offiziellen Tokenizer, fixiert auf die Revision
  `6821d6ad3681a4b137b066b76094fa82ebd0a380` von `deepseek-ai/DeepSeek-V4-Flash-Vision-Exp`.
  Text, Reasoning, Tool-Call-Argumente und reine Text-Tool-Resultate werden exakt gezählt;
  bildtragende Tool-Result-Kandidaten bleiben fail-open.
- Die Vision-Bild-Token-Arithmetik wurde Zeile für Zeile aus dem offiziellen
  `inference/image_processor.py` portiert (Patchgröße 14, Downsample 3, 384-Token-Obergrenze,
  min pixels 147456, 8:1-Aspect-Klemme und positionsabhängiges Alignment-Padding), validiert
  gegen Golden-Fixtures, die durch Ausführen der offiziellen Python-Implementierung erzeugt
  wurden. Gültige intrinsische Dimensionen erzeugen nun `tokenizer-estimate` am Mittelpunkt
  aller vier Alignment-Residuen mit einer Obergrenze von 384 Tokens pro Bild;
  fehlerhafte oder nicht auswertbare Dimensionen verwenden einen dokumentierten
  256-Token-Fallback. Gemischte Text/Bild-Flächen aggregieren exakten Text und geschätzte
  Bilder, ohne sie zu exakt zu befördern.
- Einstellung `autoCompact.thresholdPercent` (Standard 80, Ganzzahl 50–90, Schritt 1) mit einem
  gemeinsamen Validierungsvertrag über die Einstellungs-UI, das persistierte Schema und den
  Runtime-Resolver. Der Editor lebt innerhalb des
  context-compression-Selektor-Einstellungsbereichs.
- History-Kopplung der Standardprofile an das Auto-Compact-Wasserzeichen: `A = floor(C × a)`
  skaliert den History-Trigger, die Mindestzurückgewinnung und den Recent-Token-Tail um;
  `D = floor(A × 0.875)` ersetzt das fixe Kapazitätsdruckverhältnis 0.7 als
  Letzte-Chance-Gate des Micro-Compacts; ein Batch muss seine Cache-Unterbrechung rechtfertigen,
  indem er die vollständige Anfrage unter die Frist zurückzieht. Defaults bei 80 % reproduzieren
  die bisherigen Zahlen exakt.
- Das Preset-Overlay schreibt den gespeicherten Schwellwert in die generierte
  `compaction-basic`-Komposition als `thresholdRatio` (mit `retainRatio` fixiert auf 0.16) und,
  aus derselben Lesung, in die Deployment-Konfiguration der Plugin-Runtime als
  `autoCompactThresholdPercent`, sodass eine laufende Generation nie Auto Compact und
  Micro Compact auf zwei verschiedenen Schwellwerten betreibt. Jede
  Generationsidentitätsänderung — Schwellwert, Quelle oder Modulpfade, auch bei gleicher Länge —
  erzeugt eine neue Standing-Composition-Generation. Deterministische identitätsabgeleitete
  Stempel nutzen ein 8-hex-Ganzsekundenfenster; gleichpräfixige Identitäten können in diesem
  ersten Fenster auf einem groben Dateisystem kollidieren, sodass das Overlay den echten
  `mtimeMs+size`-Schlüssel der Staging-Datei beobachtet und vor dem atomaren Umbenennen zu
  späteren Hash-Fenstern eskaliert. Inhalt, Berechtigungen und der endgültige eindeutige Stempel
  sind vor der Veröffentlichung vollständig; bereits laufende Sitzungen behalten ihre fixierte
  Richtlinie.
- `policy-resolved`-Audits zeichnen nun die Auto-Compact-Koordinationsfakten auf
  (Schwellwertprozent, `A`, `D`, Parameterquelle — einschließlich
  `deployment-override`/`mixed`, wenn die Deployment-Konfiguration die gekoppelten
  History-Wasserzeichen ersetzt), den gerouteten Provider/das geroutete Modell und die
  Identität des gebündelten Tokenizers.
- Persistierte Einstellungen weisen vorhandene-aber-ungültige Sektionen zurück
  (`profile: null`, `custom: null`, eigenes-Property `undefined`), bevor ein Schema-Default sie
  absorbieren kann; ein fehlerhaftes gespeichertes Dokument friert die Sitzung verlustfrei ein
  (`profile: off`, auditiert als `settingsInvalidFallback: lossless-off`), statt still den
  verlustbehafteten Balanced-Default zu aktivieren. Der Browser-Dekoder wendet dieselbe Regel
  an und kanonisiert Legacy-Custom-v1/v2-Dokumente zu demselben v3-Dokument, das der
  Runtime-Resolver erzeugt.
- Der History-Planer gibt ein diskriminiertes Ergebnis zurück, und
  `component-evaluation`-Audits unterscheiden die vollständige Überspringungstaxonomie:
  `below-profile-trigger`, `below-micro-deadline`, `exact-tokenizer-unavailable`,
  `no-safe-candidates` (nur Recovery-Tool-Ausgabe oder bereits geräumte Resultate),
  `protected-working-set` (alles innerhalb des geschützten Tails), `insufficient-reclaim` und
  `cannot-reach-deadline-target` (mit den erreicht/erforderlich-Token-Zahlen),
  `adaptive-cost-rejected` und `recovery-tool-unavailable`.

### Bekannte Einschränkungen

- Bilder beanspruchen nie exakte Zählungen. Die offizielle Expansion hängt von der absoluten
  Prompt-Position ab (Systemprompt, Chat-Template-Rahmung, Adapter-Bild-Handles) und von der
  finalen Request-Bild-Projektion des Adapters (einschließlich
  `imagePixelBudget`/`imageDetail`-Overrides pro Route und der Byte-Cap-Reprojektion); nichts
  davon wird über die aktuelle Messungsnaht exponiert. Intrinsische/Default-Schätzungen können
  sich daher wesentlich von der Abrechnung des Anbieters unterscheiden. Upstream-Fähigkeitswünsche
  bleiben projizierte Request-Bilddimensionen und die absolute serialisierte Position, exponiert
  an Token-Meter-Erweiterungen.
- History überspringt den ganzen Batch, sobald ein Tool-Result-Kandidat eine exakte Zählung
  fehlt, einschließlich bildtragender Kandidaten, obwohl benachbarte Textkandidaten
  einzeln exakt sind.
- Custom bleibt manueller Token-Modus; seine History-Parameter folgen dem
  Auto-Compact-Wasserzeichen nicht.
- Eine Vision-Token-Aufschlüsselungs-UI wird nicht ausgeliefert; Bildschätzungen und die
  intrinsische Alignment-Diagnose sind auf der gemessenen Token-Ansicht verfügbar, während
  verlustbehaftete Rewrite-Nachweise weiterhin exakte Zählungen erfordern.

### Zurückgestellt

- Audit-Feld `modality` und der Tokenizer-Artefakt-SHA-256 in Audit-Einträgen (die Audits
  tragen bereits den gerouteten Provider/das geroutete Modell und die Tokenizer-Identität).
- Veröffentlichung der (nun vollständigen) Runtime-Taxonomie der Überspringungsgründe als
  benutzerseitige Dokumentationstabelle.
- Anzeige der A/D-Wasserzeichen für das Custom-Profil und einer Warnung oberhalb von D; Custom
  bleibt vollständig manuell.
- Vision-Token-Aufschlüsselungs-UI und Beförderung von Bildschätzungen zu exakter Messung.

## 0.1.0-beta.2 - 2026-08-28

### Behoben

- Die offizielle DeepSeek V4 Flash Tokenizer-Route auflösen, damit Fresh und Aggregate
  Tool-Resultate für die unterstützten V4-Modelle bewerten können.
- Cache Strict History an der echten Anfragegrenze ausführen, sobald seine konfigurierte
  Kapazitätsdruckbedingung erfüllt ist; die Kapazitätsbedingung bei 70 %
  gerouteter-Kontext-Auslastung auslösen.
- Das Harness-native Kopf/Mitte/Tail-Pruning von Tool-Resultaten deaktivieren, sobald ein
  Selektor-Profil aktiv ist, und den Selektor als einzigen Tool-Result-Kompaktor belassen.

### Geändert

- Die neuesten 10 Agent-Tool-Aufrufe und ein 64.000-Token-Tool-Result-Tailfenster schützen,
  bevor History/microcompact ältere Resultate umschreibt.

## 0.1.0-beta.1 - 2026-08-27

### Hinzugefügt

- Einmalinstallations-DeepSeek-Harness-Produktbundle, gestützt auf ein separates
  Runtime-Paket in exakter Version.
- Web-Profil-Selektor mit preset-stabilen Einstellungen und einer expliziten eingebauten
  Minimal-Ausnahme.
- Fresh, Aggregate, routinen-/kapazitätsbewusste History, natives Tool-Result-Pruning und
  standardmäßig ausgeschaltetes Custom TailTrim.
- Standard-Ereignis-TailTrim-Protokoll mit `compaction/prune` plus wiederherstellbarem
  `user/message`-Ersatz.
- Plugin-eigenes Recovery-Tool `context_compression_retrieve`.
- Strukturierte, inhaltsfreie Audit-Einträge für Richtlinie, Bewertung, Rewrite, Fehler und
  nativen Auto-Compact.
- Fixierte offizielle DeepSeek-V4-Tokenizer-Assets mit Laufzeit-SHA-256-Validierung und
  Upstream-Lizenz.
- Public-API-Komponenten-E2E-, Preset/Minimal- und Parent/Fork/Spawn-Cache-Präfix-Regressionstests.

### Kompatibilität

- Verifiziert gegen die öffentlichen DeepSeek-Harness-Pakete `dsh-v0.1.1-rc.2`.
- Exaktes Tokenizer-Mapping ist derzeit auf `deepseek-v4-flash` und `deepseek-v4-pro` beschränkt.

### Bekannte Einschränkungen

- Adaptive gewöhnliche History fällt geschlossen aus, wenn öffentliche Anfrageebenen-Route/
  Cache-Beweise unvollständig sind; Kapazitätsdruck bleibt eine separate Sicherheitsübersteuerung.
- Cache-Präfix-Tests beweisen native Fork-Vererbung und identische serialisierte Präfixe,
  keine anbieterspezifische Cache-Zuteilung und keinen garantierten DeepSeek-Cache-Treffer.
- Settings-Snapshots und First-Exposure-Entscheidungen sind prozesslokal zum gemounteten
  Runtime.
