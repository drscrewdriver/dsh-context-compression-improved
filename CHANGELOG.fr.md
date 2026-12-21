# Journal des modifications

## [Non publié]

> [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)

Tous les changements notables sont consignés dans ce fichier. Le projet suit le versionnement sémantique après `0.1.0`.
## 0.27.2 — 2026-12-21

- Correction de la cause racine du manifeste orphelin `compaction/prune` : le manifeste et le remplacement sont résolus contre la surface vivante avant tout append (les sous-ensembles non continus s'élargissent aux segments continus complets ; extrémités abandonnées = refus sans écriture, `stale-span`). Plus de manifests orphelins rejetés par le Host empêchant le chargement de l'historique complète.

## 0.27.1 — 2026-12-20

- Nouvelles fonctions « reprise de la compaction globale » et « niveau lean » : reprise du déclencheur global de compaction (bandes par défaut 350000 / 400000 / rétention 20000, `compactTakeover=false` désactivé par défaut) ; le niveau lean compacte plus tôt au ratio 0.25, rogne la surface d'outils et met les prompts à zéro (`leanSurface='auto'` seulement en profil économie). Toute nouvelle configuration est désactivée par défaut ou ne change pas le comportement — **sans breaking**.


## 0.21.0-rc.2 - 2026-12-04 (Préversion)

> Mention de publication : npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc` ; `latest` reste volontairement à `0.20.0`) · étiquette git `v0.21.0-rc.2`. Version purement corrective par-dessus `0.21.0-rc.1` ; la version finale `0.21.0` suivra après 48 h de session réelle.

**La sédimentation de fin de tour ne s'enregistrait pas du tout, et `llm-first` était refusé sur le canal hôte** (signalement : choisir « LLM d'abord » puis retomber sur « mécanique »).

### Corrigé

- **Les deux bras de réglages acceptent désormais toute écriture adressée par chemin.** La portée « pont » héritée et la portée configForms (0.1.7+) portaient chacune leur propre copie de `mutate`, qui ne comprenait que l'en-tête `presetOptions` et renvoyait `false` pour tout le reste. Comme les interrupteurs de sédimentation écrivent par chemin — pour qu'enregistrer un bouton n'efface pas ses voisins — `['sediment','enabled']` et `['sediment','mode']` partaient dans le vide sur **toutes les générations d'hôtes prises en charge** : la révision ne bougeait pas, `writeAndConfirm` levait `Context compression settings were not saved.`, et la commande revenait à la valeur stockée. Une implémentation commune (`client/path-ops.ts`) remplace les deux copies : chemins de n'importe quelle profondeur, copie objet par objet, et rejet franc plutôt qu'écriture partielle. Le comportement de `presetOptions` est inchangé.
- **`llm-first` sur le canal hôte compte maintenant comme route configurée.** `FoldRouter` refusait tout palier dont la paire fournisseur/modèle était vide, alors que le transport partagé résout précisément dans ce cas le modèle par défaut courant de l'hôte (`SideChannel.resolveHostRoute`) — c'est le « modèle hôte partagé » que les commandes de l'estimateur offrent déjà. La préparation s'apprécie désormais par mode : `host` peut se passer de paire, `direct` exige toujours une URL de base et un modèle. Le canal auxiliaire de digest (`digest/scheduler.ts`) héritait de la même vérification trop stricte et est aligné ; un palier hôte vide est consigné comme `aux:host-default`.
- **Une route LLM par résumé de compression.** Les canaux de pliage, de digest et de débruitage empruntent désormais la route de l'estimateur quand le profil ne déclare aucune route propre (`runtime/fold-route.ts`) : un hôte qui fait déjà tourner `local-35 / Qwen3.6-35B-A3B` pour l'estimateur narre vraiment en `llm-first` au lieu de retomber sur la carte mécanique, et la ligne de routage n'affiche plus « non configurée ». L'emprunt ne se déclenche que sur un `mode: 'llm-first'` **explicite** — jamais sur la valeur dérivée —, un profil qui n'a configuré que l'estimateur ne dépense donc rien ; la vue résolue n'est jamais réécrite, l'estimateur reste le seul réglage. Épinglé par `tests/runtime/fold-route.spec.ts` (avec une garde de forme sur les branches du pruner) et `tests/settings-routing-labels.client.spec.ts`.
- **Couverture de régression exactement là où était le défaut** : `tests/sediment-mode-write.client.spec.ts` pilote les deux bras par le vrai chemin d'enregistrement (mode, interrupteur, préservation des voisins, signalement d'un commit refusé par l'hôte) ainsi que le rédacteur de chemins partagé ; `tests/runtime/digest-ask-route.spec.ts` et deux cas ajoutés dans `fold-router.spec.ts` fixent la règle par mode. Quatre d'entre eux étaient rouges contre `0.21.0-rc.1`.

### Connu et inchangé

- **Aucune nouvelle surface de réglage.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` restent de la configuration de déploiement et le groupe de routage reste en lecture seule : aucun contrôle n'existe pour un endpoint de pliage *dédié*. Ce qui change, c'est qu'un endpoint dédié n'est plus requis pour qu'`llm-first` fonctionne : la route de l'estimateur y pourvoit, et écrire `sediment.foldMode` à la main garde la priorité.

## 0.21.0-rc.1 - 2026-12-04 (Préversion)

> Enregistrement de publication : npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` reste volontairement à `0.20.0`) · git tag `v0.21.0-rc.1`. La version définitive `0.21.0` suivra séparément, après 48 h de rc dans une vraie session longue.

**La compression lit désormais les tâches à venir comme référence, plus un journal de trace qualité de la sédimentation** (plan cci-forward-task-reference). Avec le tableau live `dsh-progress-union` installé, la compression voit pour la première fois « ce qui va se passer » au lieu de seulement « ce qui s'est déjà passé ».

### Ajouté

- **Lecteur vers l'avant** `runtime/forward/forward-plan.ts` : `readForwardPlan(ctx, sid)` lit le service `progressAnchor` de façon synchrone (lecture seule, `version === 1`, `board.enabled === true`) ; `buildForwardPlan(anchor, handoff)` produit `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (une ligne ≤280 caractères, tronquée aux limites d'élément) / `cardLines` (≤4, dédupliquées). `sanitizePath` couvre les 12 caractères d'injection et quatre formes non-fichiers observées dans des archives réelles (le plan en listait 10 ; la paire de glob `*` `?` a été ajoutée car une archive réelle porte un chemin à joker).
- **Nouvelle section de carte** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), placée après le bloc d'erreurs et avant le bloc sémantique, comptée dans `retainedTokens` ; `cardSectionsOf()` exporte l'ordre de sections réellement posé.
- **Emplacement de prompt** : `SegmentDenoiser` reçoit l'option `upcoming(turn)` qui atteint le corps utilisateur via la section `Expected next (progress board, do not summarize):` de `buildDenoisePrompt` ; le mémo du pruner est désormais le module testable unitairement `createForwardPromptMemo`, indexé `sessionId:turn`, de sorte que tous les segments d'un tour partagent une seule lecture de service et un seul bloc identique — indexer sur la révision n'aurait jamais pu sauter la lecture (la révision n'est connue qu'après) et aurait fait vaciller le préfixe de prompt partagé en plein tour. `DENOISE_SYSTEM` et `DENOISE_PROMPT_VERSION` (toujours 2) restent intacts.
- **Porte d'écho** `echoesForeign(text, foreign, minShingle = 24)` : après pliage des espaces, une coïncidence de shingle de 24 caractères marque le segment `foreign-echo` et le dégrade immédiatement à la ligne mécanique, sans nouvelle tentative.
- **Trace par segment** `runtime/denoise/segment-trace.ts` : `segments-<sid>.jsonl` (plafond 4000 lignes) écrit une ligne par état terminal (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`) ne transportant que compteurs et longueurs.
- **Lecteur de qualité** `runtime/sediment-quality.ts` : `summarizeQuality(sid, { turns })` joint les deux journaux en `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **Nouveaux champs de la ligne de décision** : `turntail-<sid>.jsonl` reçoit `forward` (origine et compteurs) et `cardSections`, tous deux optionnels, afin que toute ligne préexistante continue de se parser.

### Compatibilité et dégradation

- Sans `dsh-progress-union`, avec un `progressAnchor` non-v1, ou avec le tableau désactivé : la carte et le prompt sont identiques octet pour octet à 0.20.0 et la seule observation supplémentaire est un enum `forward.skipped`.
- **`handoff.objective` est délibérément inutilisé** : mesuré sur une archive rev-172, il se dégrade vers le titre du premier élément *done* lorsqu'aucun objectif n'est posé, et injecter cela comme attente fabrique précisément la panne « futur écrit comme passé » que cette fonctionnalité existe pour éliminer.
- `prompt.ts` n'a eu besoin d'aucune édition dans ce plan (l'emplacement `upcoming` avait été pré-construit par cci-segment-denoise) ; `git diff --name-only` le prouve.

### Tests

- Nouveaux `tests/runtime/forward/forward-plan.spec.ts` (29, formes de valeurs sales reprises mot pour mot de deux archives réelles, avec la racine machine, les noms de plugin et les identifiants de session remplacés par des fictifs conformément à la règle 5 de CONTRIBUTING), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Volume de trace mesuré pour une session de 100 tours × 4 segments : 136 KiB / 400 lignes de segment et 49 KiB / 100 lignes de tour ; le pire cas aux plafonds est ≈1,36 MiB, désormais indiqué dans le README.
- Portes complètes : `pnpm typecheck`, `pnpm test` (127 fichiers, 1219 tests), `pnpm lint` et `pnpm verify:release` tous verts ; les snapshots turn-tail et validate existants sont inchangés.

## 0.20.0 - 2026-12-03

> Enregistrement de publication : npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, promu depuis `0.19.0`) · git tag `v0.20.0` · le GitHub Release porte le badge **Latest**.

**Refonte IA des réglages + jetons clair/sombre + mise à la retraite du canal intent-summary + deux modes de sédimentation** (plan settings-ia-consolidation). Le contenu est le build `0.20.0-rc.2` accepté, **sans aucun delta de code** — simple promotion.

### Points saillants

- **IA des réglages** : en-tête d'état + sections A (4/3/3) / B un curseur de seuil (debounce 600 ms, retour en arrière en cas de refus) / C matrice de capacités à huit lignes / D routage et coût / E avancé, avec un avis de mise à la retraite à usage unique (`cci.intent-summary-retired.v1`).
- **Modes de sédimentation** : `sediment.mode` = `mechanical` (par défaut, zéro appel LLM) ou `llm-first` (interroger la route fold à chaque tour, retomber en cas d'échec). Résolution D2 : la valeur explicite l'emporte, sinon `foldMode` défini → `llm-first`, sinon `mechanical`. Disjoncteur `runtime/sediment-fold-breaker.ts` : trois échecs consécutifs l'ouvrent pour dix minutes, puis une sonde half-open.
- **Canal intent-summary mis à la retraite** : la clé `intentSummary`, `/ctx-summary`, le bloc `intent` du moniteur, la passe de fold du pruner et les quatre modules `runtime/tokenpilot/intent-*.ts` ont disparu dans les dix langues. Les anciens documents continuent de se décoder — `intentSummary.enabled === true` se mappe sur `sediment{enabled:true, mode:'llm-first'}` à la lecture, dérivé et jamais réécrit, idempotent. Sans route fold, `llm-first` se dégrade honnêtement en mécanique et la page le dit.
- **Clair/sombre** : toute la surface `client/` est tokenisée et gardée par `tests/theme-tokens.client.spec.ts`.
- **Correctifs de comportement** : un résultat de fold vide ne se pose plus comme `tier=fold` sans narration (D3) ; `sediment.enabled` / `sediment.mode` sont écrits par adresse de chemin, enregistrer un champ n'efface plus `foldMode` ni les endpoints (C1).
- **Canal de publication** : les tags de ligne `dsh-*` par hôte ne sont plus poussés par CI — `engines.dsh` est un intervalle unique (`>=0.1.0-rc.2 <0.3.0-0`), une publication couvre donc les hôtes 0.1.x à 0.2.x.

### Tests

- `tests/runtime/sediment-mode.spec.ts` (décodage D2 + matrice cinq cellules + zéro appel mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts` ; trois specs intent supprimées et leurs assertions déplacées vers le nouveau contrat.

### Remplace

- `0.20.0-rc.2` (même contenu de tarball) et `0.20.0-rc.1` (publié avant que deux correctifs de lint de la porte de publication n'arrivent). Les deux sections rc sont conservées plus bas pour l'historique.

## 0.20.0-rc.2 - 2026-12-03 (Préversion)

> Enregistrement de publication : npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` reste volontairement à `0.19.0`) · git tag `v0.20.0-rc.2`. Remplace `0.20.0-rc.1`, publié depuis la même source avant que les deux correctifs de lint de la porte de publication n'arrivent — le tarball rc.2 est aligné octet pour octet avec le commit taggé. La version définitive `0.20.0` suivra séparément après acceptation **(fait : remplacé par la section 0.20.0 ci-dessus)**. Si vous lisez cette section depuis un document d'ère-rc en cache, notez que les affirmations sur `latest` décrivent l'état pré-promotion.

**Refonte des réglages (plan A) + jetons clair/sombre + retraite intent-summary + deux modes de sédimentation** (plan settings-ia-consolidation).

### Changements cassants

- **Tout le canal turn-tail intent-summary disparaît** : la clé de réglage `intentSummary`, ses contrôles, `/ctx-summary` (aucun alias), le bloc `intent` du moniteur, `postflightIntentFoldPass` / `applyPendingIntentFold` du pruner et ses cinq WeakMaps, les quatre modules `runtime/tokenpilot/intent-*.ts`, l'enregistrement d'audit `intent-summary-outcome` et chaque clé locale `intentSummary.*` dans les dix langues.
- **Migration automatique** : un document qui indique encore `intentSummary.enabled === true` se décode comme `sediment{enabled:true, mode:'llm-first'}` ; les documents qui énoncent explicitement `sediment.enabled` / `sediment.mode` ne sont pas migrés. Dérivé, jamais réécrit, idempotent ; `intentSummary` est toléré et ignoré pour que les anciens documents continuent de se décoder.
- **La migration ne copie pas les endpoints** : le résumé utilisait `estimatorMode`, la narration de sédimentation utilise `foldMode` ; sans route fold, `llm-first` se dégrade honnêtement en mécanique (zéro appel) et la page affiche « llm-first · route pending → group D ».

### Ajouté

- **`sediment.mode`** : `mechanical` (par défaut, pas de LLM) / `llm-first` (interroger d'abord le LLM à chaque tour, retomber en cas d'échec). Défaut D2 : la valeur explicite l'emporte, sinon `foldMode` défini → `llm-first`, sinon `mechanical`.
- **Disjoncteur** `runtime/sediment-fold-breaker.ts` : trois échecs consécutifs l'ouvrent pour dix minutes, puis une sonde half-open.
- **Nouvelles raisons `onSkip`** : `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **IA des réglages** : en-tête d'état + A (4/3/3) + B un curseur (debounce 600 ms, retour) + C matrice huit lignes + D routage et coût + E avancé ; avis de retraite à usage unique (localStorage `cci.intent-summary-retired.v1`).
- **Clair/sombre** : toute la surface `client/` est tokenisée et gardée par `tests/theme-tokens.client.spec.ts`.

### Corrigé

- **D3** : un résultat de fold vide ne se pose plus comme `tier=fold` sans narration — seul un `foldText` non vide entre dans le palier fold.
- **C1** : `sediment.enabled` / `sediment.mode` sont écrits par adresse de chemin (`['sediment','enabled']` / `['sediment','mode']`) au lieu de remplacer la section et d'effacer foldMode/endpoints.

### Retiré

- Modules morts `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Tests

- Nouveaux `tests/runtime/sediment-mode.spec.ts` (décodage D2 + matrice cinq cellules + zéro appel mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts` ; trois specs intent supprimées et leurs assertions déplacées vers le nouveau contrat.

## 0.19.0 - 2026-12-02

**La sédimentation turn-tail ne tourne que pour un tour naturellement terminé** (plan `cci-sediment-natural-turn-gate`).

### Corrigé

- **Des tours inachevés étaient sédimentés.** `sedimentTurnEnd()` scannait en arrière jusqu'au dernier `turn/end`, prenait `data.turn` et laissait tomber `data.reason`, si bien qu'un tour arrêté à la main, stoppé de force par dsh-input-traffic / session-guard (les deux journalisent `aborted(user)`), ou fermé par `error` / `max-tokens` / `interrupted` / `forked` / `blocked` était résumé dans une carte de tour et son bruit inter-tour plié — compressant hors du contexte encore nécessaire à l'étape suivante. Mesuré sur les 14 sessions les plus récentes : `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — environ un tour sur six était sédimenté sans s'achever.

### Modifié

- **Porte d'entrée** : quand `turn/end.reason.kind !== 'completed'`, `sedimentTurnEnd()` revient AVANT `activePolicy`, la mesure, la projection ou le scan de bruit — les deux exécuteurs (A carte de tour et B pliage de bruit inter-tour) sautent ensemble, avec zéro écriture de surface et le texte de queue intact, et le tour n'est pas non plus mis en file pour le digest par tour. La décision est le prédicat pur `isNaturallyEndedTurnEnd()` ; une raison absente ou inconnue compte comme non-naturelle (fail-closed : une mauvaise sédimentation coûte plus cher qu'une manquante).
- **Observabilité** : chaque saut ajoute quand même une ligne d'index de décision avec `reason='non-completed-turn'` et un `turnEndReason` optionnel (`aborted(user)` / `aborted(disposed)` / `error` / …), pour que le panneau et la route `/turn-tail` puissent répondre « pourquoi il ne s'est rien passé ce tour-ci ».
- **Zéro dérive** : le chemin `completed` est identique octet pour octet à avant ; avec `sediment.enabled=false` la couture ne fait toujours aucun travail de compression (une ligne d'observation en plus, du même ordre de grandeur que l'enregistrement mode-off existant).

### Tests

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — la matrice de raisons (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + raison absente/inconnue), une assertion de couture sur vraie Session attestant zéro écriture de surface, et une assertion zéro-derive pour un tour completed.
- Portes : `pnpm test -- --project runtime` 120 fichiers / 1188 passés ; `pnpm typecheck` vert ; eslint propre sur les fichiers touchés.

## 0.18.3 - 2026-12-02

Première version stable qui porte la correction des statistiques turn-tail (plan `cci-turn-tail-stats-fix`). Publié depuis `packages/selector`, la véritable surface de publication.

- `0.18.0` sur npm a été découpé depuis l'état rc.1 — le travail denoise SANS cette correction, et il est marqué `npm deprecate` pour cette raison.
- `0.18.1` a été publié par erreur depuis la RACINE du dépôt : 412 fichiers / 6,2 MB, et sans `dsh.plugin.json` à la racine, donc une installation de cette version ne se charge pas. Il est marqué `npm deprecate` en faveur de 0.18.3.
- Le registry finalise désormais une publication de façon asynchrone (`PUT` → `202`, « being processed », plusieurs minutes). Pendant que `0.18.2` était encore en attente, une seconde publication vers la même version a été refusée (`E409 … previously staged version`), si bien que la sortie a été redécoupée en `0.18.3` avec un contenu identique ; `0.18.2` a fini par arriver quelques minutes plus tard et est marqué `npm deprecate` en faveur de `0.18.3`.

Correction des statistiques turn-tail (plan `cci-turn-tail-stats-fix`) : le résolveur de seq, la porte du grand-livre et le compteur du panneau. Aucun changement de texte de carte, de ratio de compression ni de comportement denoise.

### Corrigé

- **`eventBySeq()` résolvait par index de tableau, pas par seq.** La déclaration dit « toujours résoudre par seq » mais le corps renvoyait `events[Number(seq)]`. Les instantanés réels posent un en-tête de session sans seq à l'index 0, si bien que chaque recherche était décalée d'un (vérifié sur une session de 1 793 événements : seq 19 → `events[19]` = `session/title-llm-request` au lieu de `assistant/message`). Il conserve maintenant le chemin rapide d'index tableau quand `events[seq].seq === seq` (forme dense, inchangée), retombe sur une recherche binaire par clé seq (forme décalée), et finit par un scan linéaire. Chaque appelant — les 4 préexistants plus les 4 sites `events[seq]` nus dans `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 dans le fichier pré-correction) — résout désormais correctement.
- **Les gains de sédimentation n'étaient jamais comptabilisés.** `onLanded` enveloppait `recordSaving()` dans `if (originalText !== '')`, mais `originalText` est une clé de couplage de rappel optionnelle dans `savings.ts`, pas une précondition. Combiné au décalage d'index (qui tombait surtout sur des événements `request/header` / `session/*` sans texte), la porte était durablement fausse : **85 posés / 1 336 390 tok sont restés hors de `stats.sqlite`** (`component='sediment'` avait 0 ligne). Les deux chemins de pose (gros couteau turn-tail et orchestrateur de narration) comptabilisent maintenant inconditionnellement via une seule couture, `runtime/sediment-ledger.ts` ; le hash de couplage continue d'être enregistré dès que le texte se résout. L'historique n'est délibérément pas complété a posteriori — les fichiers cuts restent la source de vérité.
- **Le compteur « 沉降刀数 » du panneau se réinitialisait à chaque redémarrage de l'hôte.** `sedimentCuts` était une `Map` locale au processus, alimentée depuis rien. Elle est désormais pré-alimentée à la première lecture par `countSedimentCuts()` (nombre de lignes sediment dans `cuts-<sid>.jsonl`) et toujours incrémentée à chaque pose, pour que le panneau corresponde au disque (il affichait 1 contre 2 sur disque après un redémarrage).

### Retiré

- `~/.dsh/storages/dsh-context-compression/_cards.json` — aucun écriveur ni lecteur nulle part dans `packages/` ou `scripts/`. Une sauvegarde horodatée est conservée juste à côté.

### Tests

- `tests/runtime/session-events.spec.ts` — la forme décalée réelle (en-tête sans seq), la forme dense, les entrées number/bigint/`{ valueOf }`, et les non-touches absentes/négatives/NaN.
- `tests/runtime/sediment-ledger.spec.ts` — un texte original vide ou absent comptabilise quand même ; un texte résolu enregistre quand même le couplage de rappel ; deux poses s'accumulent.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` ne compte que le sediment, renvoie 0 sur un fichier manquant, saute les lignes malformées.

### Addenda à l'historique des versions

- `v0.18.1` / `v0.18.2` avaient été publiés sur npm à la main, sans tag git. Les tags et les GitHub release sont ajoutés maintenant (pointant respectivement vers le commit de découpe 0.18.1 `8abcff8` et celui 0.18.2 `821b493`) ; les trois textes de dépréciation npm des versions historiques (0.18.0 / 0.18.1 / 0.18.2) pointent uniformément vers **0.18.3**. Ajout de traces de version uniquement, pas de re-publication, pas de modification du contenu du paquet.

## 0.18.0-rc.2 - 2026-12-02 (Préversion)

Denoise sémantique par-dessus la carte de tour mécanique (plan `cci-segment-denoise`), en opt-in et désactivé par défaut.

### Corrigé

- **La porte d'exclusion PTC était indexée sur le mauvais interrupteur.** `ptcAgingBlocked()` retournait true en premier sauf si `sediment.enabled === true`, mais `sedimentTurnEnd` ne gate plus sur cet interrupteur — le choix de mode a déménagé dans `resolveTurnTailMode`. Avec `sediment.enabled=false` + `tailTrim.enabled=true`, un exécuteur tournait tandis que la sonde de cécité restait inerte, donc les décisions d'aging coupaient les sessions PTC à l'aveugle. La porte est maintenant `turnTailExecutorActive()` (une fonction pure dans `turn-tail/decide.ts`), la MÊME expression qu'utilise la passe de pression.
- **Le mémo de verdict PTC n'était indexé que sur le nombre d'événements.** Basculer un interrupteur ou changer de profil dans une session active faisait encore lire l'ancien verdict. La clé porte maintenant `{events, mode, readState}`.
- **Les cartes `run_code` / `code_run` imprimaient un préambule de script au lieu d'une étiquette.** `argumentField(argsJson, ['command','cmd','script','code'])` ne trouvait que `code` pour un runner omnibus, donc chaque carte affichait `const fs = await import('node:fs');` (mesuré 67/67, 61/61, 68/68, 54/54, 69/69 sur 5 cartes échantillonnées) tandis que la `description` propre à l'appel — présente dans 867/867 appels et unique au sein de chaque carte — n'était jamais lue. L'étiquette résout maintenant `description` → `command`/`cmd` → `script` → une ligne non-bâton de `code`, et un corps fait uniquement de préambule omet totalement la ligne.
- **`EXEC_TOOLS` avait dérivé par rapport à la liste omnibus** (`run_code` présent, `code_run` manquant). Les deux lisent désormais `CODE_MODE_OMNIBUS_TOOL_NAMES` depuis `tool-names.ts`, pour que le classifieur exec, le détecteur PTC et le guidance de rappel ne puissent plus se désynchroniser lors d'un renommage d'hôte.

### Ajouté

- **Section sémantique sur la carte de tour** (`语义要点（LLM）:`), purement additive : les erreurs restent en tête et verbatim, et avec le palier désactivé le texte de carte est identique octet pour octet au mécanique.
- `runtime/denoise/segment.ts` — découpe un tour sur des frontières d'unités atomiques (un appel d'outil n'est jamais séparé de ses résultats), divise les unités surdimensionnées PAR LIGNE à la profondeur de parenthèse/retrait (aucune fenêtre de recouvrement, jamais à l'intérieur d'un objet JSON ni d'une pile), et sépare les jetons `literal` à garder verbatim (chemins, commandes, lignes d'erreur, codes de sortie, pointeurs seq) du `body` envoyé au modèle.
- `runtime/denoise/prompt.ts` — le contrat v2 en deux sections (`【事实】` ≤8 lignes verbatim, `【结论】` ≤3 lignes, `- （无）` autorisé). La liste des littéraux est PAR SEGMENT, jamais celle du tour entier.
- `runtime/denoise/validate.ts` — vérification déterministe : les deux sections présentes ET chaque jeton littéral verbatim. Un manquement dégrade CE SEUL segment vers sa ligne de règle mécanique ; la carte ne perd jamais un chemin ni une chaîne d'erreur.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser` : dispatch à chaque `tool/result` durable, concurrence bornée, dédup par clé de segment, cache par segment immuable, `awaitTurn(turn, budgetMs)` qui n'attend que les segments RESIDUELS, et abandon à la fermeture de session.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — la couture `session/event` et le pliage des boutons (clamp + « activé exige aussi un endpoint fold configuré »).
- `DigestStore.putImmutable()` — stockage append-only : la même clé est sautée et comptée, jamais réécrite (pas de résumé-de-résumé, le coût de fusion reste linéaire dans la longueur de l'historique).
- `planTurnTail()` / `landTurnTail()` — la séparation plan/pose ; `planAndPublishTurnTail()` reste comme enveloppe synchrone pour que le chemin interrupteur-off et chaque test existant restent inchangés.
- Les enregistrements de décision gagnent `semanticMs` / `waitedMs` / `failedSegments` optionnels (les lignes plus anciennes restent parsables).
- `scripts/denoise-latency.mjs` — sépare les sondes de préfill (TTFT, `max_tokens=1`) et de décodage, p50/p95 en sortie JSON, et le dérivé `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` gagne `--with-semantics` (ask simulé, affirme que la carte continue de rétrécir, que les erreurs restent verbatim et que `waitedMs ≤ tailWaitMs + 150`) et `--assert-immutable` (l'entrée modèle d'un tour ne contient jamais le texte d'un tour antérieur).

### Configuration (espace de noms `sediment`, tous désactivés/neutres par défaut)

| clé | défaut | signification |
| --- | --- | --- |
| `denoiseEnabled` | `false` | interrupteur principal ; exige aussi que `foldMode` nomme un endpoint |
| `denoiseTailWaitMs` | `2500` | budget que `turn/end` attend pour les segments RESIDUELS (0–5000) |
| `denoiseConcurrency` | `2` | plafond d'appels en vol (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | plafond de dispatch par tour (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = l'endpoint fold, `main` = le modèle de session |
| `denoiseChunkTokens` | `8000` | budget matériel par segment (1000–16000) |
| `denoiseMaxChunks` | `4` | plafond de chunks par tour (1–8) |
| `denoiseReasoningTokens` | `2000` | budget de raisonnement conservé dans le matériel (0–8000) |

## 0.18.0-rc.1 - 2026-12-01 (Préversion)

### Corrigé dans cette préversion

- **Les cartes turn-tail n'ont jamais atterri sur Harness 0.2.x.** `Session.append()` refuse un append ré-entrant depuis un observateur `session/event` (`session append cannot reenter while another append is being published`), et l'exécuteur sediment/turn-tail publiait son manifeste + remplacement de façon synchrone depuis l'observateur `turn/end`. Une session réelle a journalisé `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` deux fois, abandonnant à chaque fois une carte 57 075 → 3 234 tokens (95%).
- La correction porte sur l'ordre, pas sur la politique : `src/runtime/append-defer.ts` remet la publication à la microtâche suivante (après que l'hôte a effacé son drapeau `appending`, toujours avant le pas suivant qui dérive l'historique). Les deux coutures d'écriture côté observateur sont couvertes — `turn/end` (pli de bruit + carte de tour) et `compaction/end` (réécriture du localisateur de résumé). Une tâche différée par session, les erreurs vont vers le sink fail-open existant.
- Couvert par `tests/runtime/append-defer.spec.ts` : il reproduit d'abord la garde de l'hôte, puis verrouille l'ordre de pose, la règle une-par-clé, et le sink d'erreur.

Digest par tour → compaction assemblée (plan `turntail-compaction-takeover`), en opt-in et désactivé par défaut.

### Ajouté

- Nouvelle entrée de moteur `dsh-context-compression-improved/compaction` : ne surcharge QUE `summarize`, hérite replay/durable-marker/locking/pricing/shrink de `@deepseek-ai/dsh-compaction-basic`. Le `name` de la ligne overlay ne bascule vers elle que lorsque `digestEnabled` est vrai ; la ligne désactivée reste identique octet pour octet.
- Digest par tour en arrière-plan : ingestion → denoise (bruit masqué, erreurs verbatim) → découpage pair-sûr → appels auxiliaires bornés → cache JSONL durable indexé par l'ensemble `Message.id`. Déclenché après `turn/end`, file de profondeur 1, abandonné à la disposition de session.
- Assemblage au moment de la compaction, avec porte de couverture (`digestCoverageMin`), passage verbatim d'un checkpoint de compaction existant, queue d'erreurs verbatim, et garde de rétrécissement qui retombe sur le résumeur de l'hôte au lieu de soumettre un résumé plus gros.
- Commandes `/ctx-compact [dry|now|auto|status]` et `/ctx-digest [status|run [n]|pause|resume|clear]` (silencieusement absentes sur les hôtes sans registre `commands`).
- Six clés `sediment` persistées, toutes neutres par défaut : `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Notes

- Un résumé assemblé retourné est délibérément NON MARQUÉ (`llmStreamCall` absent) : l'assemblage a pu faire zéro ou plusieurs appels au modèle.
- `/ctx-compact dry` fait zéro écriture ; `/ctx-compact now` contourne le cache mais copie toujours verbatim un checkpoint existant.

## 0.17.1 - 2026-12-01

- **Correction d'empaquetage** : 0.17.0 avait ajouté `lib/**/*.css` à la whitelist `files`, violant l'invariant de `scripts/verify-release.mjs` « le selector ne doit pas s'appuyer sur des assets CSS servis séparément » (CI échouait précisément sur cette porte) et livrant une feuille de style inutilisée (les styles sont déjà inlinés dans `lib/client.js`). La whitelist est revertée — la surface de publication revient à 38 fichiers / 13,7 MB.
- 0.17.0 reste sur npm (même comportement, un `style.css` inoffensif) ; il est marqué `npm deprecate` en faveur de 0.17.1.

## 0.17.0 - 2026-12-01

Durcissement du turn-tail juste après la sortie de 0.16.0 : un rejeu sur corpus réel (`scripts/turntail-replay.mjs`) a trouvé quatre défauts, et la porte de déclenchement est retirée du chemin par défaut — 450k relèvent de la compaction globale de l'HÔTE, pas de la compression de queue par tour.

### Corrections (trouvées par rejeu sur corpus réel)

- **Pas de carte sur un modèle à raisonnement** : `hasRichSurfaceBlocks` traitait les blocs `reasoning`/`thinking` comme du contenu riche (classe image), donc chaque carte échouait ouverte avec `rich-blocks`. 521 sur 577 messages assistant dans une session locale réelle portent un bloc reasoning — la fonctionnalité n'y aurait jamais posé une seule carte. Le raisonnement est désormais un bloc NEUTRE (ni riche, ni partie de la ligne assistant de la carte).
- **L'hôte résout les plages de remplacement positionnellement** : les plages `surfaceOp.replace` sont résolues par `indexOf(start)..indexOf(end)`, et `sourceEventSeqs` doit citer CHAQUE nœud de cette tranche positionnelle. Un marqueur de remplacement hérite de la position de ce qu'il remplace, donc la liste de nœuds n'est pas croissante numériquement ; l'ancienne plage numérique ratait les user/messages injectés et les marqueurs existants, et l'hôte rejetait la carte. L'exécuteur maintient maintenant la table de position de surface post-pli et publie à la fois la carte et chaque moignon de bruit comme tranche positionnelle.
- **A1b s'auto-empoisonnait** : `isMidTurnForcedCompaction` comptait les événements SANS étiquette de tour comme « événements de ce tour », donc le manifeste `compaction/prune` écrit par la coupe précédente était attrapé par le marqueur du tour suivant ; chaque tour suivant cédait alors et le bruit cessait de plier. Seuls les événements avec `data.turn === turn` comptent désormais.

### Modifié

- **Sans porte par défaut** : la compression turn-tail tourne à CHAQUE `turn/end`, quel que soit l'index du tour ou la taille de la fenêtre de contexte (sémantique corrigée par l'utilisateur le 2026-12-01 ; spec A4 mise à jour). `floorFraction`/`floorCapTokens` deviennent un FREIN OPTIONNEL (défaut 0 = off) ; le déplacement `intent-gate` 0.45 → 0.8 reste, il grève le coût du canal narratif.
- **Le plancher de déclenchement était une configuration morte** : les deux clés étaient parsées, validées par schéma et documentées, mais l'exécuteur ne les transmettait jamais à la porte. Un seul résolveur (`resolveTurnTailFloor`) alimente maintenant à la fois la porte et l'enregistrement de décision.

### Ajouté

- `scripts/turntail-replay.mjs` : rejeu hors ligne de journaux de session réels (décodage zstd multi-images + le `foldSurface` de l'hôte lui-même pour vérifier la surface tour par tour) avec trois invariants (la plage quitte réellement la surface / borne de rétention du bruit / lignes d'erreur verbatim) ; toute violation sort en 1, et `--freeze` snapshotte le corpus avec un manifeste sha256. Mesuré sur une session réelle de 22 tours : 20 cartes, 234,0k tokens économisés.
- Les enregistrements de décision portent maintenant `floor` / `liveTokens` / `contextWindow`, pour qu'une ligne `below-floor` nomme le nombre qui l'a bloquée.

## 0.16.0 - 2026-12-01

- feat(turn-tail) : la compression turn-tail atterrit (plan turntail-fix). Nouveau `runtime/turn-tail/` (extraction de delta avec les trois règles de redondance, pré-traitement du bruit inter-tour, compression par segment, assemblage de carte, décisions porte/mode, un exécuteur `planAndPublishTurnTail`) plus `runtime/turntail-index.ts`. Chaque `turn/end` remplace les événements assistant/tool de ce tour par une seule `CCI turn 尾卡` : lignes d'erreur verbatim d'abord (familles `linePool` + codes de sortie non nuls), puis segments read/write/exec/assistant, puis un renvoi de redondance. La publication réutilise la transaction `compaction/prune` + `surfaceOp: replace` éprouvée via les nouveaux `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise) : les rappels de protocole progress-union historiques sont pliés comme bruit dans la même étape de pré-traitement que les lectures historiques (883 caractères / ~347 tok chacun ; une session en portait sept à la fois). Le pliage tourne à CHAQUE `turn/end` indépendamment de la porte 450k et des trois interrupteurs (spec B6), garde le plus récent, et laisse les originaux récupérables par seq. progress-union lui-même reste intact.
- feat(gate) : `floor = min(0.8 × contextWindow, 450_000)` ; une fenêtre inconnue échoue fermé ; la croissance depuis la dernière pose doit dépasser 50k. `INTENT_GATE_FLOOR_FRACTION` passe 0.45 → 0.8 avec le même plafond 450k.
- feat(config) : cinq nouvelles clés `sediment` (`tailRoundsKept` 0-3 défaut 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), parsées strictement.
- feat(observability) : `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` renvoie les décisions récentes (y compris les raisons de saut), persistées dans `turntail-<session>.jsonl`.
- change(tail-trim) : `landOldestTailTrimGroup` ne tourne plus que lorsque tail-trim est le mode SÉLECTIONNÉ, et `sedimentTurnEnd` ne revient plus en avance sur `sediment.enabled === false` — le pliage de bruit doit continuer de tourner.

## 0.15.8 - 2026-11-25

- fix(ci) : la porte de lint est de nouveau verte, donc le workflow de publication peut réellement tourner. Douze erreurs faisaient échouer `pnpm lint` depuis 815b870 et bloquaient `.github/workflows/release.yml` à son étape de porte : deux dans `client/settings-section.tsx` (un initialiseur `= false` mort et un `catch` vide), trois imports inutilisés dans `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`), et cinq casts `no-explicit-any` dans `tests/runtime/source-kind-audit.spec.ts`. Aucun comportement n'a changé : le drapeau `ok` est simplement déclaré sans initialiseur (chaque chemin l'affecte), le `catch` vide porte son motif en commentaire, et le test lit le `message.source` déjà typé au lieu de caster pour faire disparaître le type.
- fix(runtime) : `registerCutsRoute` et `cut-index.ts` se chargent via des imports statiques au lieu de `require()`. Le commentaire affirmant une dépendance circulaire était périmé — `cut-index.ts` n'importe que `node:fs` et `node:path` — et `writeFileSync` chevauche désormais la liste d'imports `node:fs` existante au lieu d'être extrait paresseusement au moment de la troncature.
- feat(ci) : ajout de `scripts/release-notes.mjs` (le même générateur sans dépendance que livrent les dépôts standard mono-paquet). L'étape ⑧ du workflow de publication l'a toujours appelé, donc sans ce fichier la première publication pilotée par CI aurait échoué après l'écriture dans le registry. La priorité de sources est `RELEASE-NOTES-v<ver>.md` > section `CHANGELOG.md` > message du commit taggé, et un corps de moins de 80 caractères ou correspondant à un marqueur de stub est refusé.
- fix(ci) : le workflow de publication package et publie désormais depuis `packages/selector`, pas la racine du dépôt. Le manifeste racine porte le même `name` — c'est la surface d'installation git, dont le `dsh.bundle.patch` pointe vers `packages/selector` — mais il n'a pas de champ `files`, donc `npm publish` à la racine aurait livré 349 fichiers / 18 MB incluant `.agents/plans/` et `.github/`, et sans `dsh.plugin.json` à la racine le plugin installé ne se serait pas chargé. La surface de publication est `packages/selector` (38 fichiers / 13,7 MB). La racine reste délibérément non-private pour que `dsh install https://github.com/...` continue de fonctionner.

## 0.15.7 - 2026-11-25

- fix(bundle) : `registerCutsRoute` porte désormais la garde de route dupliquée (issue #11). `cordis.patch.yml` monte ce paquet sur deux lignes, donc `apply()` tourne deux fois contre un même `webServer` ; le second montage entrait en collision sur `/endpoint/dsh-context-compression-improved/cuts`, levait `webserver: duplicate exact route`, et le catch qui relance d'`apply()` en faisait une ligne échouée, une installation annelée et une carte de réglage en lecture seule. Les cinq autres familles de routes portaient déjà `isDuplicateRouteError` ; cuts était la seule à ne pas la porter. La correction mime ses consœurs : une seule garde d'enregistrement, double canal direct/inject, doublon traité comme succès, disposal `ctx.effect`, et les erreurs non-doublon sont rétrogradées en warn pour qu'une route non-montable ne puisse plus faire tomber toute la ligne.

## 0.12.1 - 2026-11-25

- feat(guide) : le guide ajoute une 4ᵉ étape « Compression et pliage via endpoint direct local » (zh + en) — dans le canal estimateur, choisir « endpoint direct compatible OpenAI » + adresse d'endpoint (/v1) + petit modèle (ce bloc n'est proposé qu'en « mode heuristique TokenPilot ») ; les deux paliers d'endpoint du pliage de queue de tour (palier haut débit ≤2K / palier stable 2~8K) passent par `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*` ; rester sur « modèle hôte » fait partager le même provider/model à la compression et à la conversation, et chaque taille de tour ronge les tokens de la conversation. Le corps des trois premières étapes reste mot pour mot inchangé.
- feat(guide) : l'entrée « Revoir le guide » est déplacée du bas de la page de réglages vers sous le titre et la description, avant les astuces, et rendue affichée en permanence (auparavant elle n'apparaissait qu'une fois repliée). Le marqueur de saut et la coque dix langues gardent leur sémantique (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide) : guide de première utilisation (3 étapes) — trois étapes pédagogiques en haut de la page de réglages : palier de compression (équilibré / économe / PTC ; squelette de code, sédimentation de queue de tour et résumé d'intention de fin de tour sont des interrupteurs orthogonaux, seul le niveau Auto Compact suit le palier), stratégie de gel du premier tour (une session est gelée dès qu'elle est observée pour la première fois à l'exécution, « la session courante ne réagit pas » ≠ « échec d'enregistrement » ; la sédimentation retire les messages d'origine de la vue de dialogue, on peut les récupérer via le numéro dans la carte), lectures du moniteur (gain net / gain brut / gain négatif / taux de succès du cache / estimation de coût dans le panneau flottant ; « Statistiques d'économie (ce processus) » sur la page de réglages est vide avant la première taille). Entrée de réouverture constante en bas.
- feat(guide) : la coque du guide embarque dix langues (zh·en·ja·ko·fr·de·it·ru·es·pt), sélectionne via `<html lang>` et retombe sur en si non reconnue ; le corps des étapes est zh/en, les autres langues retombent sur en sans laisser de vide. Skip et « Commencer » écrivent tous deux `dsh.guide.context-compression.skipped` — après lecture, plus de pop-up automatique, et l'accès peut être rouvert depuis le bas.
- Le composant de guide `packages/selector/src/client/guide.tsx` est une copie générée de `mine-dsh-plugins/_tools/guide-kit/guide.tsx` (bandeau « ne pas éditer à la main » en tête) ; neuf plugins maison partagent la même interaction, et l'injection de styles comme l'accès au stockage passent entièrement par détection de capacité + try/catch.
- Total : 899 tests / 899 réussis / 1 sauté.

## 0.11.4

- i18n : ajout du locale portugais (pt-BR) — dictionnaire runtime (`Português (Brasil)` dans la liste de langues du selector), métadonnées de paquet `locale/*.json` pour les dix langues, miroirs README/CHANGELOG et liens de navigation bidirectionnels.

## 0.11.3

- Correction du bruit d'avertissement d'inscription multilingue : `addLanguage`/`register` sautent désormais bénignement une inscription déjà présente (comme media-lens).
- Correction d'une erreur de type côté serveur : `candidates[0]` est `string | undefined` sous `noUncheckedIndexedAccess`, remplacé par un tuple `as const`.

## 0.11.2

- Surface terminal (dsh-tui / palette de commandes Desktop, d'origine commune) : vue en lecture seule des réglages de compression (status).

## 0.11.0 - 2026-11-07

- sediment : sédimentation turn-tail (par défaut OFF, porte `sediment.enabled`) — remplacement atomique du tour entier avec trois gardes (reason=completed uniquement / étagement de qualité du résumé : closing ≥ floor → closing, sinon modèle de pliage, sinon uniquement mécanique / queue de tour toujours conservée), pool de protection ligne à ligne (signals.ts, 0.4 % de taille pour 100 % de rappel des lignes d'erreur), ligne de masquage pour les grandes lectures et les écritures de fichier (manifeste d'abord, gouttière de squelette), garde de coût de réécriture (économisé ≥ réécriture de la queue × ratio ; défense communautaire contre le re-pay 1:15), preuve de raccourcissement avant chaque publication, et `publishSettledCard()` qui réutilise la surface de libération tail-trim gated par génération. Court-circuit d'aging conscient PTC (runner omnibus enregistré + aucune famille d'écriture directe observée ⇒ aging « superseded » à bases de règles désactivé, uniquement tant que sediment est activé) et une boucle de rétroaction négative K=5 qui se resserre vers le mode conservateur (garde de réécriture ≥5x, coupes fraîches grandes uniquement). Canal de pliage (fold-router.ts) : endpoints LAN étagés ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K refusé, profondeur de file 1, tentatives 0, max_tokens 400 ; ligne d'observabilité `context-compression sediment fold (…): tier=… ok=… latencyMs=…`, consommée par scripts/sediment-latency-report.mjs (p50/p95/p99). La pose est épinglée contre la vraie enveloppe d'événement durable (tests/runtime/sediment-real-shapes.spec.ts).
- shallow : primitives de couple upgrade-discard — `type(path)` O(1) sélecteur d'échantillon de tête (≤2KB, classification en cinq formes), `skeleton` avec checkpoint scindé (chemin/couverture/ref/empreinte de structure, jamais jetable) + corps, `discard(ref)` avec garde de couverture asymétrique en direction (lu intégralement ⊇ couverture skeleton ⇒ refuser), pied de page en couple frère pour les lectures complètes, retrieve-as-undo ; les rejets initiés par le modèle sont comptabilisés séparément (`component: shallow-discard`) pour que la boucle de rétroaction ne les compte jamais mal.
- ui : ligne de réglages (même section que codeSkeleton, neuf locales), bloc sediment du moniteur (coupes / motif conservateur), texte de divulgation du panneau pour la suppression visible en surface ; gabarit de preset pédagogique sur docs/shallow-teaching-preset-template.md (niveau preset, zéro injection pour les presets non-PTC).
- gates : engines/peers racine migrés vers la forme range (`>=0.1.1-rc.2 <0.3.0`) avec vérification de forme range dans verify-release ; la spec package-contract est mono-sourcée depuis scripts/hosts.mjs ; les engines en range sont acceptés par l'hôte 0.2.1-rc.5 lors d'une installation réelle où 15+ plugins en forme enum sont sautés.

## 0.10.2 - 2026-10-28

- fab : la persistance de position de la boule flottante du moniteur passe en fraction de viewport ({fx,fy}, 4 décimales) — promesse de suivi du coin au redémarrage/maximisation/changement de résolution, remplaçant le modèle en pixels absolus qui ne semblait correct que parce que le clamp de redimensionnement la gardait à l'écran. Les archives {x,y} héritées se normalisent au chargement (zéro migration). Le module de layout pur `src/client/fab-pos.ts` est identique octet pour octet à celui de dsh-browser-cdp (discipline de synchronisation double-face) ; épinglé par fab-pos.client.spec.ts (6) + specs de position monitor-fab réécrites (fraction persistée / normalisation héritée / re-dérivation au redimensionnement).

## 0.10.0 - 2026-10-24

- hosts : addenda enum au niveau de déclaration pour 0.2.1-rc.3 (18 rc ; plan contrat à diff nul d'après l'analyse de source de l'hôte) — livré en même temps que la fonctionnalité stats ci-dessous.

- stats : panneau par session et persistance — trois paliers de mesure d'économie (instrument de stock / cumul intégré sur N call / estimation d'économie pondérée par cache) en SQLite (`~/.dsh/storages/dsh-context-compression/stats.sqlite`, double pilote : better-sqlite3 optionnel → `node:sqlite`, dégradation visible en cas d'absence) ; les claims entrent idempotemment par clé primaire composée (session_id, seq absolu, kind, component, basis) (assertion de défensive tirant les deux leçons de BC #2671), texte original et texte libre ne vont jamais en base ; correction de la comptabilité du rappel (offset convergé sur la surface survivante, même basis qui bascule en négatif replie a−(b+R) avec borne inf −b, protection d'éviction du tampon circulaire sur les entrées longues) ; rétro-fill du comportement des jsonl des anciennes sessions (surface de service sessionQuery en priorité + repli de décodage de génération en lecture seule, ordonnancement par blocs, niveau idempotent, jamais d'écriture dans les fichiers de session) ; nouvel endpoint paginé de panneau `GET /savings/sessions` (contrats /savings et /monitor gelés, inchangés) ; commandes de contrôle live du panneau `/ccip` (rows/mode/session/flush/backfill, injection de commandes optionnelle sûre sur six lignes) ; nouvelles clés de panneau en 9 langues et remplacement du texte « remise à zéro au redémarrage » ; purification de l'errorMessage d'audit en première ligne + troncature (le texte libre ne pénètre pas la surface persistée).

## 0.9.0 - 2026-10-08

### Ajouté

- **Une seule version pour toutes les lignes Harness** : 0.9.0 est une publication unique
  couvrant les 15 rc de 0.1.0-rc.2 à 0.2.0-rc.2 (six lignes d'hôte). Le schéma de dist-tag
  par ligne est retiré — après publication, `latest`, `dsh-0.1.2`, `dsh-0.1.5`,
  `dsh-0.1.7` et `dsh-0.2.0` pointeront tous vers 0.9.0.
- **Taille des réglages à trois générations** : au démarrage, le plugin détecte quelle face
  de réglages expose l'hôte — le service hérité `settings.register` (0.1.0-0.1.5) ou la
  config volatile gérée par le loader + `configForms` (0.1.7+/0.2.0) — et n'arme que la
  surface client correspondante (`settings.section` vs `configForms`), plus la carte
  `plugins.bundle.config` sur 0.1.7+.
- **Pont de réglages** : sur les lignes héritées, les outils lisent et écrivent via un
  namespace de réglages modifiable en lease (résultats d'outils enveloppés) ; sur les lignes
  modernes ils lisent directement le document configForms, et les écritures du pont
  répondent 409 par conception.
- La carte `plugins.bundle.config` affiche le composant de réglages complet via un
  `useCompression` construit par closure (la chaîne de détail de paquet n'a pas de
  hookContext, l'injection de hooks au niveau entry n'y est donc pas disponible).

### Corrigé

- La sonde de génération ne met plus en cache une réponse provisoire au moment du wire :
  l'absence du service de réglages pendant la composition des rows (avant l'existence des
  services d'hôte) est re-résolue quand le service s'injecte réellement — le bras lease
  hérité était auparavant mort sur 0.1.0.
- Le validateur tail-trim compare le source kind du remplacement à l'écrivain gouverné par
  génération plutôt qu'à un id de plugin codé en dur, et ne rejette donc plus sa propre
  sortie héritée enveloppée.
- Le bras client configForms résout le service depuis la propriété `.configForms` du
  Context propriétaire injecté ; utiliser le Context brut comme handle faisait renvoyer
  `undefined` par `get()`, et la frontière de slot de l'hôte abdiquait la section de
  réglages en cellule morte sur 0.1.7.

### Modifié

- Toutes les plages de peers `@deepseek-ai/dsh-*` et `engines.dsh` énumèrent explicitement
  les 15 rc, si bien qu'aucun verrou engine/peer ne bloque l'installation sur une ligne
  d'hôte.


## 0.8.0-beta.1 - 2026-09-30

### Modifié

- Ligne de compatibilité Harness 0.2.0 : les 23 plages de peers `@deepseek-ai/dsh-*` passent à
  `>=0.2.0-rc.1 <0.2.1-0`, et `engines.dsh` suit dans les trois manifestes (racine,
  package sélecteur, manifeste du plugin). `publishConfig.tag` devient `dsh-0.2.0` ; la ligne 0.1.7
  reste servie depuis `dsh-0.1.7` (désormais `0.7.0-beta.1`), les lignes 0.1.5/0.1.2 depuis
  leurs propres dist-tags.
- 39 des 41 overrides épinglés et 46 des 48 dev-dependencies passent à `0.2.0-rc.1` ;
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) et `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`) conservent leur épinglage — aucun des deux packages n'a de version sur la ligne 0.2.0.
- Portes de mise en version reciblées : l'épinglage harness de l'e2e d'installation empaquetée
  checkout désormais l'arbre officiel `dsh-v0.2.0-rc.1` (`4878cdab`), et le test de contrat
  des artefacts construits vérifie le slot client `configForms` (renommé depuis `settingsScope`
  sur la ligne 0.1.7).

## 0.6.5 - 2026-09-29

### Corrigé

- Alignement des dev-dependencies sur la ligne Harness 0.1.7 : 46 des 48 `@deepseek-ai/dsh-*`
  passent de l'épinglage précis `0.1.5-rc.2` à l'épinglage précis `0.1.7-rc.2`,
  et `pnpm-lock.yaml` a été régénéré depuis un arbre propre. Typecheck, build, tests, lint et
  `verify:release` s'exécutent désormais contre la véritable base 0.1.7-rc.2 au lieu de valider
  les adaptations 0.1.7 avec des entrées 0.1.5 (un vert trompeur). Deux packages n'ont aucune
  version sur la ligne 0.1.7 et conservent leurs valeurs épinglées à l'installation :
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) et `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`). `react-dom` gagne une dev-dependency explicite `^18.2.0` afin qu'une résolution
  propre ne puisse pas associer React-DOM 19 à React 18 sous les suites de tests.
- La couture de réglages de l'hôte de test a été reconstruite contre le véritable hôte 0.1.7 :
  `SettingsProvider` n'existe plus dans `@deepseek-ai/dsh-settings` (remplacé par les
  `SettingsForms` déclaratifs), tandis que le plugin conserve la lecture héritée
  `ctx.settings.get(ns)` comme repli à la forme de l'hôte. Les specs montent désormais une copie
  embarquée du provider 0.1.5-rc.2 (`tests/helpers/legacy-settings/`) pour exercer exactement ce
  repli, et le registrar des espaces de noms hérités resserre le service à la couture. Le test
  live du harness DeepSeek enregistre le provider via la couture d'adaptateur 0.1.7 au lieu du
  plugin autonome `llm-deepseek` supprimé.
- Adaptations de tests révélées par la véritable base : les fixtures du moteur de compaction
  passent `headroomTokens: 0` (0.1.7-rc.2 fixe par défaut un headroom de compaction de 65 536
  tokens, qui avale les fenêtres de sondes de 1k tokens des fixtures), et l'assertion d'actifs
  de résultats d'outils suit la forme de message de premier ordre `role: 'tool'` (plus de bloc
  de contenu enveloppant `tool-result`).
- Portes de mise en version ré-épinglées à la version officielle 0.1.7 : `verify-release.mjs` et
  l'e2e empaqueté vérifient désormais des peers sélecteur `>=0.1.7-rc.1 <0.2.0-0`, et l'e2e
  empaqueté clone le harness officiel en vérifiant le tag `dsh-v0.1.7-rc.2` (commit `477b4f42`,
  arbre `e3e63253`).
- `packages/selector/dsh.plugin.json` porte désormais la version de mise en version (0.6.5 ;
  chaque 0.6.x antérieur la publiait figée à 0.1.0) et déclare la plage honnête du moteur
  `>=0.1.7-rc.1 <0.2.0-0`.
- La dette de lint issue des adaptations manuelles 0.6.3 est soldée : imports/locaux inutilisés
  supprimés dans `src/index.ts`, `src/client/index.ts`, `src/pruner.ts` et trois specs d'hôte ;
  le balayage des restants de staging de la génération courante est désormais limité au magasin
  propre à la spec, de sorte qu'une spec publiant concurremment ne puisse pas le faire échouer.

## 0.6.4 - 2026-09-26

### Corrigé

- Le lieur de locale du client est eager : changer la locale de l'hôte re-rend désormais
  l'interface de réglages de compression sans remontage.
- Publiée depuis un stash et jamais committée sur aucune branche (l'arbre de travail qui l'a
  publiée a été perdu) ; compat/0.1.7 a restauré le contenu exact en 0.6.5 et l'a vérifié octet
  par octet contre le tarball du registre avant de continuer.

## 0.5.4 - 2026-09-20

### Corrigé

- La surface d'installation déclare `@deepseek-ai/schemastery` comme dépendance d'exécution. Le
  runtime empaqueté l'importe sans condition (`import z from '@deepseek-ai/schemastery'` dans
  `packages/selector/lib/index.js`, `lib/pruner.js` et `lib/advisor-state.js`), mais 0.5.3 ne le
  déclarait nulle part qu'une installation consommatrice puisse lire : le manifeste racine livré
  ne listait que `@huggingface/tokenizers` et `js-yaml`, et `packages/selector/package.json` le
  déclarait comme peer, ce qu'aucun gestionnaire de paquets ne consulte pour un package imbriqué
  qu'il installe. La résolution dépendait donc d'un package installé sans rapport qui hisse
  `@deepseek-ai/schemastery` dans le profil. Dans une installation propre, l'import retombait sur
  le repli de module partagé de l'installation Harness à `$DSH_HOME/profiles/node_modules` ;
  lorsque ce repli ne contenait aucun package construit, chaque entrée de plugin échouait à se
  charger et l'hôte démarrait sans la couche Bundle. Les deux manifestes épinglent désormais
  `3.18.2`, la version contre laquelle cette mise en version est construite et testée, et le
  package sélecteur ne revendique plus une obligation de peer qu'il n'a pas.

### Ajouté

- `verify:release` dérive les dépendances de la surface d'installation des spécificateurs nus
  importés par les fichiers du runtime empaqueté, au lieu de nommer `@huggingface/tokenizers` et
  `js-yaml` à la main. Quels packages sont livrés avec le plugin et lesquels sont fournis par
  l'installation Harness est une liste revue, et un import dont le fournisseur ne figure dans
  aucun manifeste fait échouer la porte avec le nom manquant. La porte a été ajoutée comme
  contrôle négatif contre les manifestes non corrigés, où elle échouait sur
  `@deepseek-ai/schemastery`.

## 0.5.3 - 2026-09-20

### Corrigé

- Le patch Bundle ne définit plus le drapeau de route de revue retiré. `reviewQueueRoute` avait
  été retiré du schéma Config du plugin lorsque la porte de revue avait été retirée, mais il
  restait dans `packages/selector/cordis.patch.yml`, où il annonçait une route qui ne peut jamais
  s'enregistrer. Les hôtes tolèrent aujourd'hui la clé inconnue (le plugin se charge et sert —
  vérifié sur un hôte réel), c'est donc un défaut de configuration périmée plutôt qu'une rupture,
  mais cela casserait sur tout hôte qui valide strictement la configuration des plugins.
- Les artefacts générés sont épinglés à LF (`packages/selector/lib/** text eol=lf`). Avec
  `core.autocrlf=true`, chaque checkout réécrivait les `lib/**` committés en CRLF, si bien que
  tout changement de branche ou merge laissait tout le répertoire d'artefacts signalé comme
  modifié avec des différences de fins de ligne uniquement. Rien n'a jamais été committé depuis
  cet état, mais cela donnait à chaque arbre un aspect sale et cela pouvait masquer un véritable
  changement d'artefact.

### Ajouté

- Une épingle de contrat à contrôle négatif sur le patch Bundle : il échoue lorsqu'une clé de
  configuration retirée est définie dans le patch (vérifié sur les lignes de définition de clés,
  si bien que le commentaire explicatif peut encore nommer la clé), et il exige que le drapeau
  `estimatorCatalogRoute` actif reste câblé.

### Tests

- Le contrat de siège client épingle également la dégradation sur hôte plus ancien : un hôte qui
  ne déclare pas le siège rejette l'enregistrement à la frontière du slot, et `apply()` doit
  l'avaler et avertir au lieu d'entraîner toutes les entrées de réglages dans sa chute.

## 0.5.2 - 2026-09-20

### Modifié

- Le pipeline de revue à porte humaine (beta) est **retiré**. Sa sémantique est remplacée par le
  conseil : le modèle de bénéfice tarifie toujours chaque passe comme UNE mutation fusionnée,
  mais la bande qu'il calcule (`profitable` / `high-impact` / `slow-payback` / `unpriceable` /
  `not-worth-it`) est désormais publiée comme enregistrement d'audit `reduction-advice` et
  snapshotée sur la route de rapport du conseiller — il ne retient, ne retarde ni ne réécrit
  jamais une réduction. La porte contredisait l'exigence même de la fonction (une réduction ne
  doit jamais bloquer le traitement automatique) et, avec les valeurs livrées (`reviewMode`
  activé plus un seuil high-impact de 4 000 tokens contre un déclencheur fresh de 8 192 tokens),
  détournait 100 % d'un lot frais vers la revue humaine, laissant le chemin automatique en
  pratique désactivé pour quiconque l'avait activé. Les seuils de conseil sont désormais des
  constantes de module (α `0.1`, high-impact `4 000` tokens) : rien n'agit sur eux, ils ne sont
  donc plus des réglages.
- Retirés avec la porte : la file de revue et son adaptateur `storageDomain`, le registre à
  l'échelle du processus, les routes HTTP `review-queue` / `review-decide` et le drapeau de
  déploiement `reviewQueueRoute`, le panneau client `shell.overlay`, les clés de réglages
  `reviewMode` / `reviewTimeoutTurns` / `cacheHitDiscountAlpha` / `reviewHighImpactTokens`,
  et le type d'audit `review-outcome`. Les quatre clés de réglages restent ACCEPTÉES et
  IGNORÉES par les deux décodeurs — un document existant (celui en production porte
  `reviewMode: false`) se charge toujours et rend toujours sa carte de réglages — et
  n'atteignent jamais la politique résolue. La route en lecture seule `GET .../advisor-report`
  sert en outre `lastAdvice`.

### Ajouté

- Épingles de régression pour le retrait : une spec d'intégration hôte pilote exactement les
  réglages qui détournaient tout (`reviewMode: true`, `reviewHighImpactTokens: 1`) et vérifie
  que le lot frais ATERRIT, décrit par un enregistrement de conseil `high-impact` ; une spec de
  contrat de dépréciation épingle accepte-et-ignore pour les clés retirées à la fois sur
  l'analyseur runtime et le décodeur navigateur.

### Retour arrière

- Réinstallez la dernière version qui livre encore la porte : `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  puis `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Corrigé

- La composition concurrente d'overlay de preset d'une même identité n'échoue plus sous Windows.
  La publication est désormais sérialisée par chemin de destination, et lorsque le renommage
  atomique perd encore la course, la destination est confirmée comme portant déjà la clé
  permanente `{mtimeMs, size}` du fichier de staging avant que la publication ne signale le
  succès. Windows `MoveFileEx` signale cette course perdue comme `EPERM`/`EBUSY` là où le
  `rename` POSIX remplace simplement la destination, ce qui faisait lever `standingKeyFor()` au
  démarrage de sessions concurrentes. Une destination qui ne correspond pas échoue toujours
  bruyamment, de sorte qu'une génération silencieusement réutilisée reste interdite.
- Réparations de portes de mise en version et de tests qui masquaient ceci et d'autres portes
  rouges préexistantes : identifiants périmés et une raison d'audit retirée dans les smokes
  empaquetés, une attente d'injection client périmée, et des pièges de spawn propres à Windows
  (`git` et les scripts `node -e` multi-lignes étaient routés via `cmd.exe`, qui réécrivait
  leurs arguments).

## 0.5.0 - 2026-09-20

### Ajouté

- Conseiller de pertinence consultatif (statistiques et suggestions uniquement, désactivé par
  défaut) : à chaque frontière de tour, une passe fire-and-forget résume la sémantique de la
  tâche de queue de la session à partir de l'événement `todo/write` le plus récent (avec repli
  sur le texte utilisateur récent), note de façon incrémentale les candidats historiques de
  résultats d'outils pour la pertinence contenu-commentaires par rapport à la tâche courante,
  et calcule un chiffre de décroissance de préfixe (moyenne de pertinence pondérée par la
  pression de caractères). Les anciens segments de faible pertinence sont marqués
  `recertified` comme suggestions pour de futures décisions d'agressivité d'historique — rien
  ne les consomme à ce stade, et la sortie du conseiller ne peut jamais supprimer, retarder ni
  réécrire une réduction qui doit s'appliquer (épinglé par un test d'invariant dédié).
  Configuration via les clés de réglages `presetOptions.advisor*` (`advisorMode`
  `''|'host'|'direct'`, par défaut `''` ; le canal direct réutilise l'endpoint de l'estimateur ;
  `SideChannel` a gagné un paramètre facultatif d'overrides afin que le transport de
  l'estimateur soit partagé sans partager sa configuration). Observabilité : nouveaux
  enregistrements d'audit `advisor-outcome` (sans contenu, un par phase : summary / scoring /
  decay) et une route HTTP en lecture seule `GET .../advisor-report?sessionId=` (drapeau de
  déploiement facultatif `advisorReportRoute`, à l'image des routes de revue). L'interface
  client est volontairement absente à ce stade.

## 0.4.0 - 2026-09-20

### Corrigé

- Le plugin ne dépend plus de l'identifiant de modèle routé : chaque porte de planification
  décide désormais sur la base de caractères (points de code Unicode via `characterPressure` /
  `pressureCost`) au lieu de comptages de tokenizer exacts, de sorte qu'une route sans tokenizer
  fourni (le `deepseek-flash` en production) applique à nouveau les réécritures au lieu de les
  ignorer silencieusement. Les seuils de tokens conservent leurs noms et valeurs (convertis
  selon la convention documentée 4.0 chars/token, baseline de profil figée intacte) ; les
  chiffres de tokens deviennent de la télémétrie, étiquetés honnêtement par le nouveau champ
  `measurementBasis` sur les enregistrements d'audit de réécriture (`exact-tokenizer` vs
  `characters`, avec `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'`
  en cas de dérivation). Retour arrière : `git revert 7a1972a` restaure les portes à tokenizer
  exact comme une unité unique ; confirmez d'abord qu'aucun changement ultérieur n'a
  réintroduit une séparation par identifiant de modèle qui dépendrait de ce commit.

### Ajouté

- Tarification du bénéfice au niveau du lot (R1) : une passe de revue est tarifée comme UNE
  mutation fusionnée — la pénalité de remplissage du KV-cache de queue est payée une fois par
  lot au lieu de par candidat, de sorte que de vrais lots (5×50k avec une queue de 64k)
  atteignent la bande automatique au lieu de tous tomber.
- Correspondance de lignes d'événements originaux (R9a) : la normalisation terminale renvoie des
  lignes pliées portant chacune leur numéro de ligne d'événement original en base 1 ;
  `retrieve` lit les événements bruts, donc les plages imprimées se résolvent vers les bonnes lignes.
- Squelette de document et conservation universelle de la prose (R8/R8b) : les documents
  structurés conservent titres, premières/dernières lignes de section, débuts de listes et
  en-têtes de tableaux ; tout autre texte hors code conserve la tête ET la queue avec un
  marqueur de plage de lignes R9 (la prose n'était auparavant tronquée qu'en tête).
- Pliage de recherche à deux niveaux (R10, corrige D8) : un localisateur L1 sans perte par
  fichier plus un quota de contenu L2 à remplissage d'eau.
- Pliage de fréquence non adjacente (R11) : les répétitions exactes séparées (jusqu'à 8,37 % des
  grands résultats) se plient vers la première occurrence plus un marqueur compté.
- Placeholders de longues chaînes (R12) : les blobs base64/hex/UUID deviennent des résumés de
  longueur avec un préfixe de reconnaissance de 16 caractères.
- Réduction HTML en deux étapes (R13, corrige D9) : `html-slim` puis `html-skeleton`, alignés
  par lignes afin que les numéros de lignes originaux survivent.
- Ancrages R9b : les masques contigus citent les plages de lignes originales, les masques
  dispersés rapportent `lines 1-N scanned, K kept`, et chaque indice de retrieve porte un
  `{"ref":…,"start_line":N,"max_lines":80}` collable.
- Recensement de documents : les résumés de documents omis listent les titres de section au lieu
  d'un histogramme constant `0 error, 0 warn, N info`.

## 0.3.1 - 2026-09-18

### Modifié

- Le package runtime est fusionné dans le package sélecteur : une installation apporte toute la
  pile, la racine du dépôt est la surface d'installation (`name`, `main`, `types`, `exports`
  avec `./pruner` et `./invariant`, `dependencies`, `dsh`), et la chaîne d'outils, les scripts
  et la CI ont été balayés vers le package unique. L'enregistrement vérifié du catalogue
  d'estimateurs (double préfixe, activation à deux canaux protégée, résolution de service par
  requête, lignes de cycle de vie visibles) a été rejoué sur cette ligne avec une garde côté
  hôte ; le schéma de réglages que `ab2175a` avait rétrogradé en `z.any()` est restauré, de
  sorte que les valeurs Custom par défaut quotidiennes sont de nouveau publiées.
- Adaptation au DeepSeek Harness officiel `v0.1.5-rc.2` sur cette branche. Toutes les dev
  dependencies `@deepseek-ai/dsh-*` et l'ensemble épinglé d'hôtes e2e passent de `0.1.1-rc.2` à
  `0.1.5-rc.2` (cordis `4.0.2`, schemastery `3.18.2`), y compris les nouveaux packages scindés
  (`dsh-session-projection`, `dsh-session-persistence`, `dsh-atomic-write`, `dsh-home-paths`,
  `dsh-sandbox` et apparentés) et la pile client `dsh-client-store`.
- Les opérations de remplacement de surface utilisent désormais la forme v3
  `startSeq`/`endSeq` avec des valeurs `SessionSeq` brandées ; les manifestes
  `compaction/prune` conservent les champs durables `start`/`end`. Les événements sont résolus
  depuis les nœuds de surface par recherche de seq au lieu d'un indexage de tableau.
- Le bundle client n'importe plus le `@deepseek-ai/dsh-client-runtime` supprimé : les types de
  réglages proviennent désormais de `@deepseek-ai/dsh-client-ui-settings` et les hooks de
  session de `@deepseek-ai/dsh-client-ui-session`. `engines.dsh >=0.1.5-alpha.1 <0.2.0-0` est
  déclaré dans les deux manifestes de packages et dans `dsh.plugin.json`.
- Harness 0.1.5 n'expose plus l'`agentPreset` de session au navigateur, si bien que le client ne
  peut plus détecter les sessions Minimal-only ; le sélecteur reste sélectionnable et la vieille
  bannière d'indisponibilité est inatteignable.
- Batteries de tests mises à jour pour la sémantique 0.1.5 : le démarrage des plugins cordis
  exige `.await()`, le Token Meter exige un `SessionProjectionRegistry` monté, les événements
  assistant portent `stream: []`, et les espaces de noms de réglages sont de simples chaînes.

### Corrigé

- La carte d'estimateur n'exige plus de clé API sur le canal hôte du Harness. Choisir le canal
  hôte affiche les listes déroulantes live provider/modèle, nomme la route qui s'exécuterait
  réellement (surcharge explicite, sinon la valeur par défaut de session), et ne rend ni champ
  de clé ni second champ de modèle manuel : l'URL de base, le champ texte de modèle et la clé
  en écriture seule appartiennent au seul canal d'endpoint direct.
- Les écritures `presetOptions` sont adressées par chemin. Écrire toute la section la
  remplaçait, si bien que toucher un second champ d'estimateur (un provider, un modèle, un
  endpoint) supprimait `estimatorMode` et chaque override voisin — désactivant silencieusement
  l'estimateur alors que le panneau rapportait une sauvegarde réussie. Chaque champ n'écrit
  désormais que lui-même, `undefined` efface exactement le champ qu'il nomme, et la lecture de
  confirmation valide le même ensemble de champs au lieu du seul mode.
- Nouvelle couverture : `packages/selector/tests/preset-options-write.client.spec.ts` (écrites à
  portée de chemin, préservation des voisins, effacements explicites, patchs sans effet,
  rapport d'écritures non committées) et `packages/selector/tests/estimator-channel.client.spec.tsx`
  (champs par canal, listes déroulantes du catalogue, repli manuel).


### Ajouté

- Nouveau profil `tokenpilot-inspired` : une matrice de capacités inspirée du papier TokenPilot
  superposée aux seuils Balanced, sélectionnable explicitement depuis l'interface de réglages ;
  chaque profil préexistant conserve une politique résolue identique à l'octet près (imposée
  par un test golden à baseline capturée).
- Déduplication des résultats d'outils répétés à l'identique d'octet : un doublon
  surdimensionné est remplacé par un pointeur vers l'événement original en ajout seul de la
  première occurrence (`dedupe-pointer`), avec un index SHA-256 par session (éviction par ordre
  d'insertion de 2 048 entrées, métadonnées hash+seq uniquement).
- Garde de bénéfice net nul : les remplacements dont le texte n'est pas plus petit que
  l'original sont rejetés même lorsque le tokenizer exact rapporte un gain de tokens.
- Exemption de récupération : la sortie des outils de récupération est définitivement exemptée
  de chaque passe de réduction via un ensemble d'exemptions par session unifié, empêchant
  l'oscillation compression-restauration.
- Localisateur de résumé Auto Compact : après `compaction/end`, le checkpoint de résumé atterri
  gagne un bloc Exact Sources (plage de seq masquée, fichiers de débordement, fichiers touchés)
  afin que les détails résumés restent récupérables ; sauté s'il ne peut rien localiser de concret.
- Sémantique d'état de lecture : une lecture historique dont le fichier a ensuite été muté est
  `superseded` et prend le petit placeholder de résultat entier ; un regroupement facultatif
  erreur/warn/info des lignes omises est ajouté aux placeholders historiques.
- Estimateur d'utilité résiduelle facultatif (trois canaux : off / modèle hôte Harness /
  endpoint direct compatible OpenAI) avec backoff exponentiel par session, timeout strict,
  verdicts consultatifs consommés par la passe de pression suivante, et audits
  `estimator-outcome` numériques uniquement. La carte d'estimateur n'apparaît que lorsque le
  nouveau profil est sélectionné ; la clé API est en écriture seule dans les réglages et
  n'entre jamais dans la politique figée, les audits ou les journaux.
- Nouveaux enregistrements d'audit : `summary-locator` et `estimator-outcome` ; l'enregistrement
  de réécriture couvre la déduplication via le réducteur `dedupe-pointer`. Les listes blanches
  de champs d'audit sont inchangées.
- Textes en chinois simplifié et en anglais pour le nouveau profil et la carte d'estimateur ;
  couverture unitaire et golden sous `packages/runtime/tests/tokenpilot/`.

- Porte orthogonale de compression en squelette de code (`codeSkeleton.enabled`, désactivée par
  défaut) : la première exposition d'un résultat d'outil de code source frais surdimensionné
  peut conserver un squelette imports-et-déclarations avec corps elidés et lignes d'erreur
  préservées, avec repli sur l'élagage de tête d'origine. La porte est indépendante de chaque
  profil et subordonnée à la mesure par tokenizer exact.
- Interrupteur dans l'interface de réglages pour la porte, dans la section de réglages du
  sélecteur, avec textes en chinois simplifié et en anglais.
- Parité de décodage navigateur/runtime pour la nouvelle section, tests de contrat de
  confirmation à l'écriture pour `saveCodeSkeleton`, et extension de la matrice de parité de
  document complet.

### Modifié

- Ajout d'une base flat-config ESLint (`pnpm lint`, imposée en CI) et d'une boucle TDD
  `pnpm test:watch` ; suppression des imports morts et durcissement de deux chemins d'erreur
  révélés par la base lint.
- Ce dépôt est désormais maintenu comme fork amélioré de
  `WilliamShi666/dsh-context-compression-selector` ; la documentation est livrée en anglais,
  chinois simplifié, japonais et coréen.

## 0.1.0 - 2026-09-03

### Ajouté

- Version stable de l'intégration du tokenizer DeepSeek V4 Flash Vision pour
  `deepseek-v4-flash-vision-exp`, y compris le comptage exact de texte et des estimations
  bornées de tokens d'image.
- Seuil Auto Compact piloté par le modèle et configurable par l'utilisateur dans la section de
  réglages du sélecteur.
- Liaison du seuil Auto Compact aux filigranes History / micro-compact de chaque profil
  standard et aux paramètres de compression associés.

### Modifié

- L'éditeur de seuil utilise désormais une entrée numérique directe ; le curseur et les boutons
  à valeurs rapides fixes ont été supprimés.
- L'accès aux événements de session du runtime prend en charge à la fois l'accesseur `events`
  établi du Harness et la nouvelle API publique `snapshotEvents()`.

## 0.1.0-beta.4 - 2026-09-02

### Corrigé

- Prise en charge de l'API publique officielle DeepSeek Harness `dsh-v0.1.2-alpha.5` tout en
  conservant la compatibilité avec la plage de peers `0.1.1-rc.2` existante. Le plugin possède
  désormais les deux petits assistants de valeurs immuables que le Harness plus récent
  n'exporte plus, et utilise le même littéral d'espace de noms public `context-compression`
  accepté par les deux implémentations de Settings. Aucun code du cœur du Harness n'est modifié.

## 0.1.0-beta.3 - 2026-09-01

### Périmètre

C'est une mise en version par étapes. Le comptage exact de tokens de **classe texte** pour
`deepseek-v4-flash-vision-exp`, les estimations bornées au mieux d'**images de classe vision**,
et le travail seuil/UI/audit de l'Auto Compact sont livrés. La mesure exacte d'images reste
**BLOQUÉE EN AMONT** : la couture de mesure actuelle n'expose ni les dimensions d'images de
requête projetées de l'adaptateur ni la position sérialisée absolue, si bien que les estimations
ne peuvent pas être promues en `exact-tokenizer`.

### Ajouté

- Prise en charge DeepSeek V4 Flash Vision pour `deepseek-v4-flash-vision-exp` via un tokenizer
  officiel séparément empaqueté, épinglé à la révision `6821d6ad3681a4b137b066b76094fa82ebd0a380`
  de `deepseek-ai/DeepSeek-V4-Flash-Vision-Exp`. Texte, reasoning, arguments d'appels d'outils
  et résultats d'outils purement textuels sont comptés exactement ; les candidats résultats
  d'outils portant des images restent en fail-open.
- L'arithmétique des tokens d'image de vision est portée ligne par ligne depuis le
  `inference/image_processor.py` officiel (patch size 14, downsample 3, plafond de 384 tokens,
  min pixels 147456, clamp d'aspect 8:1 et padding d'alignement dépendant de la position),
  validée contre des fixtures golden générées en exécutant l'implémentation Python officielle.
  Des dimensions intrinsèques valides produisent désormais `tokenizer-estimate` au point médian
  des quatre résidus d'alignement avec une borne supérieure de 384 tokens par image ; les
  dimensions mal formées ou non évaluables utilisent un repli documenté de 256 tokens. Les
  surfaces mixtes texte/image agrègent le texte exact et les images estimées sans les promouvoir
  en exact.
- Réglage `autoCompact.thresholdPercent` (par défaut 80, entier 50–90, pas 1) avec un contrat de
  validation partagé entre l'interface de réglages, le schéma persisté et le résolveur runtime.
  L'éditeur vit dans la section de réglages du sélecteur context-compression.
- Liaison History des profils standard au filigrane Auto Compact : `A = floor(C × a)` remet à
  l'échelle le déclencheur History, la récupération minimale et la queue de tokens récents ;
  `D = floor(A × 0.875)` remplace le ratio fixe de pression de capacité 0,7 comme porte de
  dernière chance du micro-compact ; un lot doit justifier sa rupture de cache en ramenant la
  requête complète sous l'échéance. Les valeurs par défaut à 80 % reproduisent exactement les
  chiffres précédents.
- L'overlay de preset écrit le seuil enregistré dans la composition `compaction-basic` générée
  comme `thresholdRatio` (avec `retainRatio` épinglé à 0,16) et, depuis la même lecture, dans la
  configuration de déploiement du runtime du plugin comme `autoCompactThresholdPercent`, de sorte
  qu'une même génération permanente ne fait jamais tourner Auto Compact et micro compact sur
  deux seuils différents. Tout changement d'identité de génération — seuil, source ou chemins de
  modules, y compris à longueur égale — produit une nouvelle génération de composition
  permanente. Les tampons déterministes dérivés de l'identité utilisent une fenêtre entière-seconde
  de 8 hex ; des identités à préfixe égal peuvent entrer en collision dans cette première
  fenêtre sur un système de fichiers grossier, si bien que l'overlay observe la clé réelle
  `mtimeMs+size` du fichier de staging et escalade vers des fenêtres de hachage ultérieures
  avant le renommage atomique. Contenu, permissions et tampon unique final sont complets avant
  publication ; les sessions déjà en marche gardent leur politique figée.
- Les audits `policy-resolved` enregistrent désormais les faits de coordination Auto Compact
  (pourcentage de seuil, `A`, `D`, source du paramètre — y compris `deployment-override`/`mixed`
  lorsque la configuration de déploiement remplace les filigranes History liés), le
  provider/modèle routé et l'identité du tokenizer fourni.
- Les réglages persistés rejettent les sections présentes-mais-invalides (`profile: null`,
  `custom: null`, propre-propriété `undefined`) avant qu'un défaut de schéma puisse les
  absorber ; un document stocké mal formé fige la session sans perte (`profile: off`, audité
  comme `settingsInvalidFallback: lossless-off`) au lieu d'activer silencieusement la valeur
  par défaut avec perte Balanced. Le décodeur navigateur applique la même règle et canonise les
  documents hérités Custom v1/v2 vers le même document v3 que produit le résolveur runtime.
- Le planificateur History renvoie un résultat discriminé, et les audits `component-evaluation`
  distinguent la taxonomie complète des sauts : `below-profile-trigger`, `below-micro-deadline`,
  `exact-tokenizer-unavailable`, `no-safe-candidates` (seulement de la sortie d'outils de
  récupération ou des résultats déjà nettoyés), `protected-working-set` (tout ce qui est dans
  la queue protégée), `insufficient-reclaim` et `cannot-reach-deadline-target` (avec les
  nombres de tokens atteint/requis), `adaptive-cost-rejected`, et `recovery-tool-unavailable`.

### Limitations connues

- Les images ne revendiquent jamais de comptages exacts. L'expansion officielle dépend de la
  position absolue dans le prompt (prompt système, cadrage du gabarit de chat, handles
  d'images de l'adaptateur) et de la projection finale des images de requête de l'adaptateur
  (y compris les surcharges `imagePixelBudget`/`imageDetail` par route et la reprojection de
  plafond d'octets), aucune n'étant exposée par la couture de mesure actuelle. Les estimations
  intrinsèques/par défaut peuvent donc différer matériellement de la comptabilité du
  fournisseur. Les demandes de capacités amont restent : dimensions d'images de requête
  projetées et position sérialisée absolue exposées aux extensions de mesure de tokens.
- History saute le lot entier dès qu'un candidat résultat d'outil manque de comptage exact,
  y compris les candidats portant des images, alors même que les candidats texte voisins sont
  individuellement exacts.
- Custom reste en mode tokens manuel ; ses paramètres History ne suivent pas le filigrane
  Auto Compact.
- Une interface de répartition des tokens de vision n'est pas livrée ; les estimations d'images
  et le diagnostic d'alignement intrinsèque sont disponibles sur la vue de tokens mesurés,
  tandis que les preuves de réécriture avec perte exigent toujours des comptages exacts.

### Différé

- Champ `modality` d'audit et SHA-256 de l'artefact tokenizer dans les enregistrements d'audit
  (les audits portent déjà le provider/modèle routé et l'identité du tokenizer).
- Publication de la taxonomie des raisons de saut du runtime (désormais complète) comme table
  de documentation destinée à l'utilisateur.
- Affichage des filigranes A/D pour le profil Custom et un avertissement au-delà de D ; Custom
  reste entièrement manuel.
- Interface de répartition des tokens de vision et promotion des estimations d'images en
  mesure exacte.

## 0.1.0-beta.2 - 2026-08-28

### Corrigé

- Résoudre la route du tokenizer officiel DeepSeek V4 Flash afin que Fresh et Aggregate
  puissent évaluer les résultats d'outils pour les modèles V4 pris en charge.
- Exécuter Cache Strict History à la véritable frontière de requête dès que sa condition
  configurée de pression de capacité est remplie ; déclencher la condition de capacité à 70 %
  d'utilisation du contexte routé.
- Désactiver l'élagage Harness natif tête/milieu/queue des résultats d'outils dès qu'un profil
  du sélecteur est actif, laissant le sélecteur comme seul compacteur de résultats d'outils.

### Modifié

- Protéger les 10 derniers appels d'outils de l'agent et une fenêtre de queue de résultats
  d'outils de 64 000 tokens avant que History/microcompact ne réécrive des résultats plus anciens.

## 0.1.0-beta.1 - 2026-08-27

### Ajouté

- Bundle produit DeepSeek Harness en une seule installation, adossé à un package runtime séparé
  en version exacte.
- Sélecteur de profil web avec réglages stables par preset et une exception Minimal intégrée
  explicite.
- Fresh, Aggregate, History consciente des routines/de la capacité, élagage natif des résultats
  d'outils et TailTrim Custom désactivé par défaut.
- Protocole TailTrim d'événements standard utilisant `compaction/prune` plus un remplacement
  récupérable de `user/message`.
- Outil de récupération `context_compression_retrieve` détenu par le plugin.
- Enregistrements d'audit structurés et sans contenu : politique, évaluation, réécriture,
  échec et auto-compact natif.
- Actifs tokenizer officiels DeepSeek V4 épinglés avec validation SHA-256 à l'exécution et
  licence amont.
- Tests de régression e2e de composants sur API publique, preset/Minimal et préfixes de cache
  parent/fork/spawn.

### Compatibilité

- Vérifié contre les packages publics DeepSeek Harness `dsh-v0.1.1-rc.2`.
- Le mappage exact des tokenizers est actuellement limité à `deepseek-v4-flash` et
  `deepseek-v4-pro`.

### Limitations connues

- L'History adaptative échoue fermée lorsque les preuves publiques de route/cache au niveau
  requête sont incomplètes ; la pression de capacité reste une sécurité distincte.
- Les tests de préfixe de cache prouvent l'héritage de fork natif et des préfixes sérialisés
  identiques, pas une allocation de cache propre au fournisseur ni un hit de cache DeepSeek
  garanti.
- Les instantanés de réglages et les décisions de première exposition sont propres au processus
  du runtime monté.
