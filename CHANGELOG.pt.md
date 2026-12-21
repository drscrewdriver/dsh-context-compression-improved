# Registro de mudanças

## [Não publicado]

> [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Français](CHANGELOG.fr.md) · [Deutsch](CHANGELOG.de.md) · [Italiano](CHANGELOG.it.md) · [Русский](CHANGELOG.ru.md) · [Español](CHANGELOG.es.md) · [Português](CHANGELOG.pt.md)

Todas as mudanças notáveis são registradas neste arquivo. O projeto segue o versionamento semântico a partir de `0.1.0`.
## 0.27.2 — 2026-12-21

- Corrigida a causa raiz do manifesto órfão `compaction/prune`: o manifesto e a substituição são resolvidos contra a superfície viva antes de qualquer append (subconjuntos não contíguos são alargados a segmentos contíguos completos; extremos abandonados = recusa sem escrita, `stale-span`). Sem mais manifests órfãos rejeitados pelo Host impedindo o carregamento da história completa.

## 0.27.1 — 2026-12-20

- Novos «assumir a compactação global» e «camada lean»: assume o gatilho global de compactação (faixas padrão 350000 / 400000 / retenção 20000, `compactTakeover=false` desligado por padrão); a camada lean compacta mais cedo na razão 0.25, corta a superfície de ferramentas e zera os prompts (`leanSurface='auto'` apenas no perfil economia). Toda configuração nova está desligada por padrão ou não muda o comportamento — **sem breaking**.


## 0.21.0-rc.2 - 2026-12-04 (versão preliminar)

> Registro de publicação: npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc`; `latest` fica deliberadamente em `0.20.0`) · tag git `v0.21.0-rc.2`. Lançamento apenas de correções sobre `0.21.0-rc.1`; o `0.21.0` final sai depois que este rc rodar 48 h numa sessão longa real.

**A sedimentação de fim de turno não salvava nada, e `llm-first` era recusado no canal do hospedeiro** (relato: escolher «LLM primeiro» e voltar sozinho para «mecânico»).

### Corrigido

- **Os dois braços de configurações aceitam qualquer escrita endereçada por caminho.** O scope bridge herdado e o scope configForms (0.1.7+) carregavam cada um sua cópia de `mutate`, e ambas só entendiam o cabeçalho `presetOptions`, devolvendo `false` para o resto. Como as chaves de sedimentação escrevem por caminho — para salvar um ajuste sem apagar os irmãos — `['sediment','enabled']` e `['sediment','mode']` batiam no vazio em **todas as gerações de hospedeiro suportadas**: a revisão não mudava, `writeAndConfirm` lançava `Context compression settings were not saved.`, e o controle voltava ao valor gravado. As duas cópias foram substituídas por uma implementação compartilhada (`client/path-ops.ts`): percorre caminhos de qualquer profundidade, copia objeto por objeto na descida, e falha fechado em vez de gravar uma escrita parcial. O comportamento de `presetOptions` está inalterado.
- **`llm-first` no canal do hospedeiro passa a contar como rota configurada.** O `FoldRouter` recusava qualquer faixa com o par provider/model vazio, embora o transporte compartilhado resolva exatamente nesse caso o modelo padrão atual do hospedeiro (`SideChannel.resolveHostRoute`) — o mesmo «modelo hospedeiro reutilizado» que os controles do estimador já ofereciam. A prontidão é julgada por modo: `host` pode ficar sem par de faixa, `direct` ainda exige URL base e modelo. O canal auxiliar do resumo (`digest/scheduler.ts`) herdou a mesma checagem excessiva e foi alinhado; uma faixa hospedeira vazia é registrada como `aux:host-default`.
- **Uma rota de LLM por resumo de compressão.** Os canais de dobra, digest e desruído passam a tomar emprestada a rota do estimador quando o perfil não declara rota própria (`runtime/fold-route.ts`): um hospedeiro que já roda `local-35 / Qwen3.6-35B-A3B` para o estimador narra de fato em `llm-first` em vez de cair no cartão mecânico, e a linha de roteamento deixa de ler "não configurada". O empréstimo só dispara com um `mode: 'llm-first'` **explícito** — nunca pelo padrão derivado —, então um perfil que só configurou o estimador não gasta nada; a vista resolvida nunca é gravada de volta, e o estimador continua sendo o único botão. Fixado por `tests/runtime/fold-route.spec.ts` (incluída uma guarda de forma do código nos ramos do pruner) e `tests/settings-routing-labels.client.spec.ts`.
- **Cobertura de regressão onde o bug morava**: `tests/sediment-mode-write.client.spec.ts` conduz os dois braços pelo caminho real de gravação (modo, chave, preservação dos irmãos, relato de commit recusado pelo hospedeiro) e também o escritor de caminhos compartilhado; `tests/runtime/digest-ask-route.spec.ts` e dois casos novos em `fold-router.spec.ts` fixam a regra por modo. Quatro deles estão vermelhos contra `0.21.0-rc.1`.

### Conhecido e inalterado

- **Nenhuma superfície nova de configuração.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` permanecem configuração de implantação e o grupo de roteamento permanece somente leitura: ainda não há controle para um endpoint de dobra *dedicado*. O que mudou é que o endpoint dedicado não é mais obrigatório para o `llm-first` rodar — a rota do estimador atende — e escrever `sediment.foldMode` à mão ainda tem prioridade sobre o empréstimo.

## 0.21.0-rc.1 - 2026-12-04 (versão preliminar)

> Registro de publicação: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` fica deliberadamente em `0.20.0`) · git tag `v0.21.0-rc.1`. A versão final `0.21.0` sai à parte depois de o rc correr 48h numa sessão longa real.

**A compressão agora lê as tarefas que vêm a seguir como referência, mais um log de rasto da qualidade da sedimentação** (plano cci-forward-task-reference). Com o quadro ao vivo do `dsh-progress-union` instalado, a compressão vê pela primeira vez "o que está prestes a acontecer" em vez de apenas "o que já aconteceu".

### Adicionado

- **Leitor de antecipação** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)` lê o serviço `progressAnchor` de forma síncrona (somente-leitura, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)` produz `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (uma linha de até 280 caracteres, cortada nas fronteiras dos itens) / `cardLines` (≤4, deduplicadas). `sanitizePath` cobre os 12 caracteres de injeção e quatro formas não-arquivo observadas em arquivos reais (o plano listava 10; o par glob `*` `?` entrou porque um arquivo real transporta um caminho com curingas).
- **Nova seção no cartão** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), colocada depois do bloco de erros e antes do bloco semântico, contada em `retainedTokens`; `cardSectionsOf()` exporta a ordem de seções que efetivamente chegou ao cartão.
- **Slot de prompt**: `SegmentDenoiser` ganha a opção `upcoming(turn)`, que chega ao corpo do user através da seção `Expected next (progress board, do not summarize):` de `buildDenoisePrompt`; o memo do pruner é agora o `createForwardPromptMemo`, testável de forma unitária, com chave `sessionId:turn`, de modo que todos os segmentos de um turno compartilham uma única leitura do serviço e um único bloco idêntico — indexar pela revisão nunca poderia saltar a leitura (a revisão só se conhece depois dela) e deixaria o prefixo comum do prompt cambalear no meio do turno. `DENOISE_SYSTEM` e `DENOISE_PROMPT_VERSION` (ainda 2) ficam intactos.
- **Portão de eco** `echoesForeign(text, foreign, minShingle = 24)`: depois da dobra dos espaços em branco, um acerto de shingle de 24 caracteres marca o segmento como `foreign-echo` e degrada-o imediatamente para a linha mecânica, sem nova tentativa.
- **Rasto por segmento** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (limite de 4000 linhas) escreve uma linha por estado terminal (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`), transportando apenas contagens e comprimentos.
- **Leitor de qualidade** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })` junta os dois registros em `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **Novos campos na linha de decisão**: `turntail-<sid>.jsonl` ganha `forward` (origem e contagens) e `cardSections`, ambos opcionais, para que toda a linha pré-existente continue a ser parseada.

### Compatibilidade e degradação

- Sem `dsh-progress-union`, com um `progressAnchor` que não é v1, ou com o quadro desligado: o cartão e o prompt são byte-idênticos aos de 0.20.0 e a única observação extra é um enum `forward.skipped`.
- **`handoff.objective` fica deliberadamente sem uso**: medido num arquivo rev-172, ele degenera para o título do primeiro item *done* quando nenhuma meta é definida, e injetar isso como expectativa fabrica exatamente a falha "futuro escrito como passado" que este recurso existe para eliminar.
- `prompt.ts` não precisou de edição neste plano (o slot `upcoming` já fora pré-construído pelo cci-segment-denoise); `git diff --name-only` prova isso.

### Testes

- Novos `tests/runtime/forward/forward-plan.spec.ts` (29, com as formas de valores sujos retiradas ao pé da letra de dois arquivos reais, tendo a raiz da máquina, os nomes dos plugins e os ids das sessões substituídos por valores fictícios conforme a regra 5 do CONTRIBUTING), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Volume de rasto medido para uma sessão de 100 turnos × 4 segmentos: 136 KiB / 400 linhas de segmento e 49 KiB / 100 linhas de turno; o pior caso nos limites é ≈1.36 MiB, agora declarado no README.
- Portões completos: `pnpm typecheck`, `pnpm test` (127 arquivos, 1219 testes), `pnpm lint` e `pnpm verify:release` todos verdes; os snapshots existentes de turn-tail e de validate não mudam.

## 0.20.0 - 2026-12-03

> Registro de publicação: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, promovido desde `0.19.0`) · git tag `v0.20.0` · o GitHub Release traz o selo **Latest**.

**Reorganização dos ajustes (IA) + tokens claro/escuro + aposentadoria do resumo de intenção + dois modos de sedimentação** (plano settings-ia-consolidation). O conteúdo é o build `0.20.0-rc.2` já aprovado, **sem dif de código** — apenas a promoção.

### Destaques

- **IA dos ajustes**: cabeçalho de estado + seções A (4/3/3) / B com um único controle deslizante de limiar (debounce de 600 ms, reversão em caso de rejeição) / C matriz de capacidades de oito linhas / D roteamento e custo / E avançado, com um aviso único de aposentadoria (`cci.intent-summary-retired.v1`).
- **Modos de sedimentação**: `sediment.mode` = `mechanical` (padrão, zero chamadas de LLM) ou `llm-first` (pergunta à rota de dobra a cada turno, recorre ao retorno em caso de falha). Resolução D2: um valor explícito vence, senão `foldMode` definido → `llm-first`, senão `mechanical`. O disjuntor `runtime/sediment-fold-breaker.ts`: três falhas consecutivas abrem-no por dez minutos, depois uma sondagem semiaberta.
- **Canal do resumo de intenção aposentado**: a chave `intentSummary`, `/ctx-summary`, o bloco `intent` do monitor, a passada de dobra do pruner e os quatro módulos `runtime/tokenpilot/intent-*.ts` deixam de existir nos dez idiomas. Os documentos antigos continuam a decodificar — `intentSummary.enabled === true` é mapeado na leitura para `sediment{enabled:true, mode:'llm-first'}`, derivado e nunca reescrito, idempotente. Sem rota de dobra, o `llm-first` degrada honestamente para mecânico e a página diz isso.
- **Claro/escuro**: toda a superfície `client/` está tokenizada e vigiada por `tests/theme-tokens.client.spec.ts`.
- **Correções de comportamento**: um resultado de dobra vazio deixa de ser consolidado como `tier=fold` sem narrativa (D3); `sediment.enabled` / `sediment.mode` são gravados por endereço de caminho, de modo que gravar um campo já não apaga `foldMode` e os endpoints (C1).
- **Canal de release**: as tags de linha `dsh-*` por host deixam de ser elevadas pelo CI — `engines.dsh` é um único intervalo (`>=0.1.0-rc.2 <0.3.0-0`), portanto uma publicação cobre os hosts de 0.1.x até 0.2.x.

### Testes

- `tests/runtime/sediment-mode.spec.ts` (decodificação D2 + matriz de cinco células + zero-chamada mecânica), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; três specs de intent foram apagados e as suas asserções migradas para o novo contrato.

### Substitui

- `0.20.0-rc.2` (mesmo conteúdo de tarball) e `0.20.0-rc.1` (publicado antes de duas correções de lint do portão de release terem chegado). Ambas as seções rc são mantidas abaixo pela história.

## 0.20.0-rc.2 - 2026-12-03 (versão preliminar)

> Registro de publicação: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` fica deliberadamente em `0.19.0`) · git tag `v0.20.0-rc.2`. Substitui `0.20.0-rc.1`, publicado a partir da mesma fonte antes de duas correções de lint do portão de release terem chegado — o tarball do rc.2 está alinhado byte a byte com o commit marcado. A versão final `0.20.0` sai à parte após a aceitação **(feito: substituído pela seção 0.20.0 acima)**. Se você lê esta seção a partir de um documento em cache da era rc, note que as afirmações sobre `latest` descrevem o estado anterior à promoção.

**Reestilização dos ajustes (plano A) + tokens claro/escuro + aposentadoria do resumo de intenção + dois modos de sedimentação** (plano settings-ia-consolidation).

### Quebras de compatibilidade

- **Desaparece o canal inteiro de resumo de intenção do turn-tail**: a chave de ajuste `intentSummary`, os seus controles, `/ctx-summary` (sem alias), o bloco `intent` do monitor, `postflightIntentFoldPass` / `applyPendingIntentFold` do pruner e os seus cinco WeakMaps, os quatro módulos `runtime/tokenpilot/intent-*.ts`, o registro de auditoria `intent-summary-outcome` e cada chave de locale `intentSummary.*` nos dez idiomas.
- **Migração automática**: um documento que ainda diz `intentSummary.enabled === true` decodifica como `sediment{enabled:true, mode:'llm-first'}`; os documentos que declaram explicitamente `sediment.enabled` / `sediment.mode` não são migrados. Derivado, nunca reescrito, idempotente; `intentSummary` é tolerado e ignorado para que os documentos antigos continuem a decodificar.
- **A migração não copia endpoints**: o resumo usava `estimatorMode`, a narrativa de sedimentação usa `foldMode`; sem rota de dobra o `llm-first` degrada honestamente para mecânico (zero chamadas) e a página mostra "llm-first · rota pendente → grupo D".

### Adicionado

- **`sediment.mode`**: `mechanical` (padrão, zero LLM) / `llm-first` (pergunta primeiro ao LLM a cada turno, recorre ao retorno em caso de falha). Padrão D2: um valor explícito vence, senão `foldMode` definido → `llm-first`, senão `mechanical`.
- **Disjuntor** `runtime/sediment-fold-breaker.ts`: três falhas consecutivas abrem-no por dez minutos, depois uma sondagem semiaberta.
- **Novos motivos de `onSkip`**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **IA dos ajustes**: cabeçalho de estado + A (4/3/3) + B um controle deslizante (debounce de 600 ms, reversão) + C matriz de oito linhas + D roteamento e custo + E avançado; aviso único de aposentadoria (localStorage `cci.intent-summary-retired.v1`).
- **Claro/escuro**: toda a superfície `client/` está tokenizada e vigiada por `tests/theme-tokens.client.spec.ts`.

### Corrigido

- **D3**: um resultado de dobra vazio deixa de ser consolidado como `tier=fold` sem narrativa — apenas um `foldText` não vazio entra no nível de dobra.
- **C1**: `sediment.enabled` / `sediment.mode` são gravados por endereço de caminho (`['sediment','enabled']` / `['sediment','mode']`) em vez de substituir a seção inteira e apagar foldMode/endpoints.

### Removido

- Módulos mortos `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Testes

- Novos `tests/runtime/sediment-mode.spec.ts` (decodificação D2 + matriz de cinco células + zero-chamada mecânica), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; três specs de intent foram apagados e as suas asserções migradas para o novo contrato.

## 0.19.0 - 2026-12-02

**A sedimentação de fim de turno só corre para um turno encerrado naturalmente** (plano `cci-sediment-natural-turn-gate`).

### Corrigido

- **Turnos inacabados estavam sendo sedimentados.** `sedimentTurnEnd()` percorria para trás até ao último `turn/end`, tomava `data.turn` e deitava fora `data.reason`; assim, um turno parado à mão, interrompido à força por dsh-input-traffic / session-guard (ambos registram `aborted(user)`), ou fechado por `error` / `max-tokens` / `interrupted` / `forked` / `blocked` era resumido num cartão de turno e tinha o seu ruído entre turnos dobrado — comprimindo fora contexto que o passo seguinte ainda precisava. Medido nas 14 sessões mais recentes: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — aproximadamente um turno em seis era sedimentado sem terminar.

### Alterado

- **Portão de entrada**: quando `turn/end.reason.kind !== 'completed'`, `sedimentTurnEnd()` retorna ANTES de `activePolicy`, da medição, da projeção e da varredura de ruído — os dois executores (A cartão de turno e B dobra de ruído entre turnos) são saltados em conjunto, com zero gravações na superfície e o texto da cauda intacto, e o turno também não entra na fila do digest por turno. A decisão é o predicado puro `isNaturallyEndedTurnEnd()`; um motivo ausente ou desconhecido conta como não natural (fail-closed: uma sedimentação errada custa mais do que uma perdida).
- **Observável**: cada salto ainda acrescenta uma linha de índice de decisão com `reason='non-completed-turn'` e um `turnEndReason` opcional (`aborted(user)` / `aborted(disposed)` / `error` / …), para que o painel e a rota `/turn-tail` possam responder "por que razão nada aconteceu neste turno".
- **Deriva zero**: o caminho `completed` é byte-idêntico ao anterior; com `sediment.enabled=false` a costura ainda não faz trabalho de compressão (uma linha de observação extra, da mesma ordem de grandeza do registro mode-off já existente).

### Testes

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — a matriz de motivos (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + motivo ausente/desconhecido), uma asserção de costura com Session real de zero gravações na superfície e uma asserção de deriva zero para um turno completed.
- Portões: `pnpm test -- --project runtime` 120 arquivos / 1188 aprovados; `pnpm typecheck` verde; eslint limpo nos arquivos tocados.

## 0.18.3 - 2026-12-02

Primeiro release estável que traz a correção das estatísticas de fim de turno (plano `cci-turn-tail-stats-fix`). Publicado a partir de `packages/selector`, a superfície real de publicação.

- `0.18.0` no npm foi cortado do estado rc.1 — o trabalho de denoise SEM esta correção, e por essa razão está marcado com `npm deprecate`.
- `0.18.1` foi publicado por engano a partir da RAIZ do repositório: 412 arquivos / 6.2 MB e sem `dsh.plugin.json` no nível da raiz, pelo que uma instalação dessa versão não carrega. Está marcado com `npm deprecate` em favor de 0.18.3.
- O registro passa a finalizar uma publicação de forma assíncrona (`PUT` → `202`, "being processed", alguns minutos). Enquanto `0.18.2` ainda estava pendente, uma segunda publicação para a mesma versão foi recusada (`E409 … previously staged version`), pelo que o release foi recortado como `0.18.3` com conteúdo idêntico; `0.18.2` de fato chegou minutos depois e está marcado com `npm deprecate` em favor de `0.18.3`.

Correção das estatísticas de fim de turno (plano `cci-turn-tail-stats-fix`): o resolvedor de seq, o portão de contabilização e o contador do painel. Nenhum texto de cartão, nenhuma taxa de compressão e nenhum comportamento de denoise mudam.

### Corrigido

- **`eventBySeq()` resolvia pelo índice do array, não pelo seq.** A declaração diz "resolver sempre pelo seq", mas o corpo devolvia `events[Number(seq)]`. Os snapshots reais colocam um cabeçalho de sessão sem seq no índice 0, pelo que toda a busca ficava deslocada em um (verificado numa sessão de 1,793 eventos: seq 19 → `events[19]` = `session/title-llm-request` em vez de `assistant/message`). Mantém agora o caminho rápido do índice de array quando `events[seq].seq === seq` (forma densa, inalterada), recorre a uma busca binária pela chave seq (forma deslocada) e termina numa varredura linear. Cada chamador — os 4 pré-existentes mais os 4 pontos nus `events[seq]` em `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 no arquivo antes da correção) — resolve agora corretamente.
- **As economias de sedimentação nunca eram lançadas.** `onLanded` envolvia `recordSaving()` em `if (originalText !== '')`, mas `originalText` é uma chave opcional de pareamento do recall em `savings.ts`, não uma pré-condição. Somado à busca deslocada em um (que caía sobretudo em eventos `request/header` / `session/*` sem texto), o portão era permanentemente falso: **85 consolidações / 1,336,390 tok ficaram fora de `stats.sqlite`** (`component='sediment'` tinha 0 linhas). Os dois caminhos de consolidação (a grande lâmina de fim de turno e o orquestrador narrativo) lançam agora incondicionalmente através de uma única costura, `runtime/sediment-ledger.ts`; o hash de pareamento continua registrado sempre que o texto se resolve. O histórico não é reconstituído de propósito — os arquivos de cortes permanecem a fonte de verdade.
- **O contador "沉降刀数" do painel zerava a cada reinício do host.** `sedimentCuts` era um `Map` local ao processo, semeado por nada. Passa a ser semeado na primeira leitura por `countSedimentCuts()` (o contador de linhas de sedimentação em `cuts-<sid>.jsonl`) e continua incrementado por consolidação, para que o painel concorde com o disco (mostrava 1 contra 2 no disco depois de um reinício).

### Removido

- `~/.dsh/storages/dsh-context-compression/_cards.json` — nenhum escritor e nenhum leitor em qualquer lugar de `packages/` ou `scripts/`. Um backup com timestamp fica ao lado.

### Testes

- `tests/runtime/session-events.spec.ts` — a forma deslocada real (cabeçalho sem seq), a forma densa, entradas number/bigint/`{ valueOf }` e as falhas ausente/negativo/NaN.
- `tests/runtime/sediment-ledger.spec.ts` — texto original vazio ou ausente continua a lançar; um texto resolvido continua a registrar o pareamento do recall; duas consolidações acumulam.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` conta apenas a sedimentação, devolve 0 num arquivo ausente e ignora linhas malformadas.

### Adenda ao histórico de versões

- `v0.18.1` / `v0.18.2` foram publicados na época pelo npm à mão, sem tag git. A tag e o GitHub release são agora acrescentados à posteriori (apontando para o commit de corte do 0.18.1 `8abcff8` e para o do 0.18.2 `821b493`, respectivamente); os textos de deprecation das três versões históricas (0.18.0 / 0.18.1 / 0.18.2) no npm apontam todos para **0.18.3**. Apenas se completam vestígios de versão: nada é re-publicado e nenhum conteúdo de pacote é alterado.

## 0.18.0-rc.2 - 2026-12-02 (versão preliminar)

Denoise semântico por cima do cartão mecânico de turno (plano `cci-segment-denoise`), opt-in e desligado por padrão.

### Corrigido

- **O portão de exclusão de PTC dependia do interruptor errado.** `ptcAgingBlocked()` retornava de imediato a menos que `sediment.enabled === true`, mas `sedimentTurnEnd` já não se porta por esse interruptor — a seleção de modo mudou-se para `resolveTurnTailMode`. Com `sediment.enabled=false` + `tailTrim.enabled=true` um executor estava correndo enquanto a sonda de cegueira permanecia inerte, pelo que as decisões de envelhecimento cortavam sessões PTC às cegas. O portão é agora `turnTailExecutorActive()` (uma função pura em `turn-tail/decide.ts`), a MESMA expressão que a passada de pressão usa.
- **O memo do veredito PTC dependia apenas da contagem de eventos.** Mudar um interruptor ou trocar o perfil dentro de uma sessão ativa continuava a ler o veredito antigo. A chave transporta agora `{events, mode, readState}`.
- **Os cartões `run_code` / `code_run` imprimiam um preâmbulo de script em vez de um rótulo.** `argumentField(argsJson, ['command','cmd','script','code'])` só encontrava `code` num runner omnibus, pelo que cada cartão mostrava `const fs = await import('node:fs');` (medido 67/67, 61/61, 68/68, 54/54, 69/69 em 5 cartões amostrados), enquanto o `description` da própria chamada — presente em 867/867 chamadas e único dentro de cada cartão — nunca era lido. O rótulo resolve agora `description` → `command`/`cmd` → `script` → uma linha não-padronizada de `code`, e um corpo feito apenas de preâmbulo omite totalmente a linha.
- **`EXEC_TOOLS` havia derivado da lista omnibus** (`run_code` presente, `code_run` ausente). Ambas leem agora `CODE_MODE_OMNIBUS_TOOL_NAMES` de `tool-names.ts`, de modo que o classificador de exec, o detector de PTC e a orientação de recuperação não podem separar-se num renomear do host.

### Adicionado

- **Seção semântica no cartão de turno** (`语义要点（LLM）:`), puramente aditiva: os erros continuam primeiro e ao pé da letra, e com o nível desligado o texto do cartão é byte-idêntico ao mecânico.
- `runtime/denoise/segment.ts` — corta um turno nas fronteiras das unidades atômicas (uma chamada de ferramenta nunca é separada dos seus resultados), divide as unidades gigantes POR LINHA na profundidade de colchetes/indentação (sem janela de sobreposição, nunca dentro de um objeto JSON nem de uma stack) e separa os tokens `literal` que têm de ser mantidos ao pé da letra (caminhos, comandos, linhas de erro, exit codes, ponteiros de seq) do `body` enviado ao modelo.
- `runtime/denoise/prompt.ts` — o contrato de duas seções v2 (`【事实】` ≤8 linhas literais, `【结论】` ≤3 linhas, `- （无）` permitido). A lista de literais é POR SEGMENTO, nunca a do turno inteiro.
- `runtime/denoise/validate.ts` — verificação determinística: as duas seções presentes E cada token literal ao pé da letra. Uma falha degrada exatamente AQUELE único segmento para a sua linha de regra mecânica; o cartão nunca perde um caminho nem uma string de erro.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: despacho a cada `tool/result` durável, concorrência limitada, deduplicação pela chave do segmento, cache imutável por segmento, `awaitTurn(turn, budgetMs)` que espera apenas os segmentos RESIDUAIS e aborto ao descarte da sessão.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — a costura `session/event` e o agrupamento dos controles (clamp + "ativar exige também um endpoint de dobra configurado").
- `DigestStore.putImmutable()` — armazenamento de apenas acréscimo: a mesma chave é saltada e contada, nunca reescrita (sem resumo-de-resumo, o custo de mesclagem permanece linear no comprimento do histórico).
- `planTurnTail()` / `landTurnTail()` — a divisão plano/consolidação; `planAndPublishTurnTail()` mantém-se como o invólucro síncrono, de modo que o caminho do interruptor desligado e cada teste existente ficam inalterados.
- Os registros de decisão ganham `semanticMs` / `waitedMs` / `failedSegments` opcionais (as linhas mais antigas continuam parseáveis).
- `scripts/denoise-latency.mjs` — separa as sondas de prefill (TTFT, `max_tokens=1`) e de decodificação, p50/p95 para JSON, e o derivado `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` ganha `--with-semantics` (ask simulado, afirma que o cartão continua a encolher, que os erros ficam literais e que `waitedMs ≤ tailWaitMs + 150`) e `--assert-immutable` (a entrada de modelo de um turno nunca contém o texto de um turno anterior).

### Configuração (namespace `sediment`, todos desligados/neutros por padrão)

| chave | padrão | significado |
| --- | --- | --- |
| `denoiseEnabled` | `false` | interruptor mestre; exige também que `foldMode` nomeie um endpoint |
| `denoiseTailWaitMs` | `2500` | orçamento que `turn/end` espera pelos segmentos RESIDUAIS (0–5000) |
| `denoiseConcurrency` | `2` | teto de chamadas em voo (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | teto de despachos por turno (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = o endpoint de dobra, `main` = o modelo da sessão |
| `denoiseChunkTokens` | `8000` | orçamento de material por segmento (1000–16000) |
| `denoiseMaxChunks` | `4` | teto de chunks por turno (1–8) |
| `denoiseReasoningTokens` | `2000` | orçamento de raciocínio mantido no material (0–8000) |

## 0.18.0-rc.1 - 2026-12-01 (versão preliminar)

### Corrigido nesta versão preliminar

- **Os cartões de fim de turno nunca chegavam ao Harness 0.2.x.** `Session.append()` recusa um append reentrante a partir de um observador `session/event` (`session append cannot reenter while another append is being published`), e o executor de sedimentação/fim de turno publicava o seu manifest + substituição sincronamente a partir do observador `turn/end`. Uma sessão real registrou `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` duas vezes, deitando fora de cada vez um cartão de 57,075 → 3,234 tokens (95%).
- A correção é de ordem, não de política: `src/runtime/append-defer.ts` transfere a publicação para o microtask seguinte (depois de o host ter liberado a sua flag `appending`, ainda antes do passo seguinte derivar o histórico). As duas costuras de gravação do lado dos observadores estão cobertas — `turn/end` (dobra de ruído + cartão de turno) e `compaction/end` (reescrita do locator do resumo). Uma tarefa transferida por sessão, erros vão para o sink fail-open já existente.
- Coberto por `tests/runtime/append-defer.spec.ts`: primeiro reproduz a guarda do host e depois trava a ordem de consolidação, a regra de uma por chave e o sink de erro.

Digest por turno → compressão montada (plano `turntail-compaction-takeover`), opt-in e desligado por padrão.

### Adicionado

- Nova entrada de motor `dsh-context-compression-improved/compaction`: sobrescreve APENAS `summarize`, herda replay/durable-marker/locking/pricing/shrink de `@deepseek-ai/dsh-compaction-basic`. O `name` da linha de overlay muda para ele apenas enquanto `digestEnabled` for true; a linha desativada permanece byte-idêntica.
- Digest em segundo plano por turno: ingestão → denoise (ruído mascarado, erros ao pé da letra) → chunking seguro por pares → chamadas auxiliares limitadas → cache JSONL durável, indexado pelo conjunto de `Message.id`. Disparado depois de `turn/end`, fila de profundidade 1, abortado ao descarte da sessão.
- Montagem no momento da compressão com um portão de cobertura (`digestCoverageMin`), passe-through literal de um checkpoint de compressão existente, cauda de erro literal e uma guarda de encolhimento que recorre ao summarizer do Host em vez de submeter um resumo maior.
- Comandos `/ctx-compact [dry|now|auto|status]` e `/ctx-digest [status|run [n]|pause|resume|clear]` (ausentes em silêncio em hosts sem o registro `commands`).
- Seis chaves `sediment` persistidas, todas neutras por padrão: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Notas

- Um resumo montado devolvido é propositalmente SEM MARCA (`llmStreamCall` ausente): a montagem pode ter feito zero ou várias chamadas de modelo.
- `/ctx-compact dry` faz zero gravações; `/ctx-compact now` contorna o cache mas continua a copiar um checkpoint existente ao pé da letra.

## 0.17.1 - 2026-12-01

- **Correção de empacotamento**: o 0.17.0 havia acrescentado `lib/**/*.css` à whitelist `files`, o que violava a invariante do `scripts/verify-release.mjs` de que "o selector não pode depender de assets CSS servidos à parte" (a CI falhou exatamente nesse portão) e entregava uma folha de estilos não usada (os estilos já estão inline em `lib/client.js`). A whitelist foi revertida — a superfície de publicação voltou aos 38 arquivos / 13.7 MB.
- O 0.17.0 mantém-se no npm (mesmo comportamento, um inofensivo `style.css`); está marcado com `npm deprecate` em favor do 0.17.1.

## 0.17.0 - 2026-12-01

Endurecimento do fim de turno logo depois de o 0.16.0 ter saído: um replay com corpus real (`scripts/turntail-replay.mjs`) encontrou quatro defeitos, e o portão de disparo é retirado do caminho padrão — os 450k pertencem à compressão global do HOST, não à compressão da cauda por turno.

### Correções (encontradas pelo replay com corpus real)

- **Nenhum cartão num modelo de raciocínio**: `hasRichSurfaceBlocks` tratava os blocos `reasoning`/`thinking` como conteúdo rico (classe de imagem), pelo que cada cartão falhava abertamente com `rich-blocks`. 521 das 577 mensagens de assistant numa sessão local real carregam um bloco de reasoning — o recurso nunca teria consolidado um único cartão ali. O raciocínio é agora um bloco NEUTRO (nem rico, nem parte da linha de assistant do cartão).
- **O host resolve os intervalos de substituição posicionalmente**: os intervalos de `surfaceOp.replace` são resolvidos por `indexOf(start)..indexOf(end)`, e `sourceEventSeqs` tem de citar CADA nó nesse recorte posicional. Um marcador de substituição herda a posição daquilo que substituiu, pelo que a lista de nós não é numericamente ascendente; a antiga extensão por intervalo numérico perdia os user/messages injetados e os marcadores existentes, e o host recusava o cartão. O executor mantém agora a tabela de posições da superfície pós-dobra e publica tanto o cartão como cada toco de ruído como recorte posicional.
- **A1b envenenava-se a si própria**: `isMidTurnForcedCompaction` contava os eventos SEM marca de turno como "eventos deste turno", pelo que o manifest `compaction/prune` escrito pelo corte anterior era alcançado pelo marcador do turno seguinte; todos os turnos seguintes cediam então e o ruído parava de dobrar. Só contam agora os eventos com `data.turn === turn`.

### Alterado

- **Sem portão por padrão**: a compressão de fim de turno corre em TODO `turn/end`, independentemente do índice do turno ou do tamanho da janela de contexto (semântica corrigida pelo usuário em 2026-12-01; spec A4 atualizado). `floorFraction`/`floorCapTokens` passam a ser um TRAVÃO OPCIONAL (padrão 0 = desligado); a mudança do `intent-gate` de 0.45 → 0.8 mantém-se e regula o custo do canal narrativo.
- **O limiar de disparo era configuração morta**: as duas chaves eram parseadas, validadas por schema e documentadas, mas o executor nunca as passava ao portão. Um resolvedor (`resolveTurnTailFloor`) alimenta agora tanto o portão como o registro de decisão.

### Adicionado

- `scripts/turntail-replay.mjs`: replay offline de logs de sessão reais (decodificação zstd multi-frame + o `foldSurface` do próprio host para verificar a superfície turno a turno) com três invariantes (o intervalo realmente sai da superfície / teto de retenção de ruído / linhas de erro ao pé da letra); qualquer violação termina com 1, e `--freeze` fotografa o corpus com um manifest sha256. Medido numa sessão real de 22 turnos: 20 cartões, 234.0k tokens economizados.
- Os registros de decisão transportam agora `floor` / `liveTokens` / `contextWindow`, de modo que uma linha `below-floor` nomeia o número que a bloqueou.

## 0.16.0 - 2026-12-01

- feat(turn-tail): a compressão de fim de turno chega (plano turntail-fix). Novo `runtime/turn-tail/` (extração de delta com as três regras de redundância, pré-processamento de ruído entre turnos, compressão por segmentos, montagem do cartão, decisões de portão/modo, um executor `planAndPublishTurnTail`) mais `runtime/turntail-index.ts`. Cada `turn/end` substitui os eventos assistant/tool daquele turno por um `CCI turn 尾卡`: linhas de erro literais primeiro (famílias `linePool` + exit codes diferentes de zero), depois os segmentos read/write/exec/assistant e, por fim, uma nota de rodapé de redundância. A publicação reutiliza a transação `compaction/prune` + `surfaceOp: replace` já provada, através dos novos `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise): os lembretes de protocolo progress-union históricos são dobrados como ruído no mesmo passo de pré-processamento que as leituras históricas (883 caracteres / ~347 tok cada; uma sessão mantinha sete em simultâneo). A dobra corre em TODO `turn/end`, independentemente do portão de 450k e dos três interruptores (spec B6), mantém o mais recente e deixa os originais recuperáveis por seq. O progress-union em si permanece intocado.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; uma janela desconhecida falha fechada; o crescimento desde a última consolidação tem de exceder 50k. `INTENT_GATE_FLOOR_FRACTION` muda 0.45 → 0.8 com o mesmo teto de 450k.
- feat(config): cinco novas chaves `sediment` (`tailRoundsKept` 0-3 padrão 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), parseadas rigorosamente.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` devolve as decisões recentes (incluindo os motivos de salto), persistidas em `turntail-<session>.jsonl`.
- change(tail-trim): `landOldestTailTrimGroup` corre agora apenas quando o tail-trim é o modo SELECIONADO, e `sedimentTurnEnd` deixa de retornar cedo em `sediment.enabled === false` — a dobra de ruído tem de continuar a correr.

## 0.15.8 - 2026-11-25

- fix(ci): o portão de lint está verde outra vez, para que o workflow de release possa de fato correr. Doze erros faziam o `pnpm lint` falhar desde 815b870 e bloqueavam `.github/workflows/release.yml` no passo do portão: dois em `client/settings-section.tsx` (um inicializador `= false` morto e um `catch` vazio), três imports não usados em `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`) e cinco casts `no-explicit-any` em `tests/runtime/source-kind-audit.spec.ts`. Nenhum comportamento mudou: a flag `ok` passa simplesmente a ser declarada sem inicializador (todos os caminhos a atribuem), o `catch` vazio traz o seu motivo como comentário e o teste lê o já tipado `message.source` em vez de descartar o tipo com um cast.
- fix(runtime): `registerCutsRoute` e `cut-index.ts` carregam através de imports estáticos em vez de `require()`. O comentário que alegava uma dependência circular estava desatualizado — `cut-index.ts` importa apenas `node:fs` e `node:path` — e `writeFileSync` viaja agora na lista de import `node:fs` já existente em vez de ser puxado sob demanda ao truncar.
- feat(ci): adicionado `scripts/release-notes.mjs` (o mesmo gerador de dependências zero que os repositórios padrão de pacote único entregam). O passo ⑧ do workflow de release sempre o chamou, pelo que, sem este arquivo, a primeira publicação guiada pelo CI teria falhado depois da gravação no registro. A prioridade de fontes é `RELEASE-NOTES-v<ver>.md` > seção do `CHANGELOG.md` > mensagem do commit da tag, e um corpo abaixo de 80 caracteres ou com um marcador de stub é recusado.
- fix(ci): o workflow de release empacota e publica agora a partir de `packages/selector`, não da raiz do repositório. O manifest da raiz traz o mesmo `name` — é a superfície de instalação git, cujo `dsh.bundle.patch` aponta para `packages/selector` — mas não tem campo `files`, pelo que um `npm publish` na raiz teria entregado 349 arquivos / 18 MB incluindo `.agents/plans/` e `.github/`, e sem `dsh.plugin.json` no nível da raiz o arquivo instalado não teria carregado. A superfície de publicação é `packages/selector` (38 arquivos / 13.7 MB). A raiz fica deliberadamente não-privada para que `dsh install https://github.com/...` continue a funcionar.

## 0.15.7 - 2026-11-25

- fix(bundle): `registerCutsRoute` traz agora a guarda de rota duplicada (issue #11). O `cordis.patch.yml` monta este pacote em duas linhas, pelo que `apply()` corre duas vezes contra o mesmo `webServer`; a segunda montagem colidiu em `/endpoint/dsh-context-compression-improved/cuts`, lançou `webserver: duplicate exact route`, e o catch que relança do `apply()` transformou isso numa linha malsucedida, numa instalação revertida e num cartão de ajustes somente-leitura. As outras cinco famílias de rotas já traziam `isDuplicateRouteError`; cuts era a única sem. A correção espelha as irmãs: guarda de registro única, canal duplo direct/inject, duplicado tratado como sucesso, descarte via `ctx.effect`, e as falhas não duplicadas são rebaixadas para um aviso para que uma única rota desmontável não derrube a linha inteira.

## 0.12.1 - 2026-11-25

- feat(guide): o guia ganha o passo 4 "Compressão e dobra por endpoint local direto" (zh + en) — no canal do estimador escolhe-se "endpoint direto compatível com OpenAI" + endereço do endpoint (/v1) + modelo pequeno (esse bloco só é oferecido no "modo heurístico TokenPilot"); os dois níveis de endpoint da dobra de fim de turno (nível de alta vazão ≤2K / nível estável 2~8K) passam por `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`. Se se fica pelo "modelo do host", compressão e conversa compartilham o mesmo provider/model, e cada corte por turno consome tokens da conversa. Os 3 primeiros passos ficaram intactos ao pé da letra.
- feat(guide): a entrada "ver o guia novamente" saiu do rodapé da página de ajustes e passou para debaixo do título e da descrição, antes das dicas, e passa a ser renderizada constantemente (antes surgia só depois de recolhida). A marca de salto e a casca em dez idiomas permanecem inalteradas (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide): guia de primeiro uso (3 passos) — tutorial de três etapas no topo da página de ajustes: nível de compressão (equilibrado / econômico / PTC; o esqueleto de código, a sedimentação de fim de turno e o resumo de intenção por turno são interruptores ortogonais, apenas o limiar do Auto Compact acompanha o nível), política de congelamento da primeira rodada (a sessão é congelada na primeira execução em que é observada; "a sessão atual não reage" não quer dizer "falhou ao gravar"; a sedimentação retira as mensagens originais da vista de conversa, recuperáveis pelo número dentro do cartão) e leituras do monitor (economia líquida / bruta / negativa, taxa de acerto de cache e estimativa de custo no painel flutuante; "Economia (este processo)" na página de ajustes fica vazia até ao primeiro corte). Entrada de reabertura constante no rodapé.
- feat(guide): a casca do guia já traz os dez idiomas (zh·en·ja·ko·fr·de·it·ru·es·pt), escolhe as palavras pelo `<html lang>` e cai em en quando não reconhece; o texto dos passos é zh/en, as restantes línguas recorrem a en sem deixar espaço em branco. Tanto o Skip como "Começar a usar" gravam `dsh.guide.context-compression.skipped` — depois de visto o guia não reaparece sozinho e passa a poder ser reaberto pelo rodapé.
- O componente do guia `packages/selector/src/client/guide.tsx` é uma cópia gerada de `mine-dsh-plugins/_tools/guide-kit/guide.tsx` (com uma faixa no topo a dizer para não editar à mão); nove plugins próprios compartilham a mesma interação, e a injeção de estilos como o acesso ao armazenamento passam totalmente por detecção de capacidade + try/catch.
- Estado completo: 899 tests / 899 aprovados / 1 ignorado.

## 0.11.4

- i18n: adiciona o locale português (pt-BR) — dicionário em tempo de execução (`Português (Brasil)` na lista de idiomas do seletor), metadados `locale/*.json` do pacote para os dez idiomas, espelhos README/CHANGELOG e links de navegação bidirecionais.

## 0.11.3

- Corrige o ruído de aviso do registro multilíngue: `addLanguage`/`register` agora ignoram benignamente registros duplicados (mesma abordagem do media-lens).
- Corrige um erro de tipo no servidor: `candidates[0]` era `string | undefined` sob `noUncheckedIndexedAccess`; passou a tupla `as const`.

## 0.11.2

- Face de terminal (dsh-tui / paleta de comandos do Desktop, mesma fonte): face somente-leitura (status) dos ajustes de compressão.

## 0.11.0 (2026-11-07)

- sediment: sedimentação ao fim do turno (desligada por padrão, porta `sediment.enabled`) — substituição atômica do turno inteiro com três guardas (somente reason=completed / hierarquia de qualidade de resumo / cauda sempre preservada), pool de proteção por linha, linha de máscara para leituras e escritas grandes, guarda de custo de reescrita (defesa contra repagamento 1:15) e prova de encurtamento antes de cada publicação; curto-circuito de envelhecimento consciente de PTC e laço de retroalimentação K=5 que aperta para modo conservador; canal de dobra com endpoints em camadas e relatório de latência p50/p95/p99.
- shallow: primitivas do par upgrade-discard — seletor de amostra de cabeçalho `type(path)` O(1), `skeleton` com ponto de verificação de divisão (nunca descartável), `discard(ref)` com guarda de cobertura assimétrica por direção e retrieve-como-desfazer; descartes iniciados pelo modelo são contabilizados à parte (`component: shallow-discard`).
- ui/gates: linha de ajustes (mesma seção do codeSkeleton, nove idiomas), bloco de sedimentação no monitor e texto de divulgação; engines/peers migrados para forma de intervalo (`>=0.1.1-rc.2 <0.3.0`) com verificação de formato no verify-release; especificação package-contract single-sourced de scripts/hosts.mjs.

## 0.10.2 (2026-10-28)

- fab: a persistência da posição da bola flutuante do monitor passou a usar fração do viewport ({fx,fy}, 4 decimais) com promessa de seguimento de canto após reinício/maximização/mudança de resolução, substituindo o modelo de pixel absoluto; arquivos {x,y} legados se normalizam ao carregar (migração zero); o módulo puro `src/client/fab-pos.ts` é byte-idêntico ao do dsh-browser-cdp e fixado por specs dedicadas.

## 0.10.0 (2026-10-24)

- hosts: adendo de enumeração declarativa do 0.2.1-rc.3 (18 rc; dif zero no plano de contrato) — enviado junto com o recurso de estatísticas abaixo.
- stats: painel por sessão e persistência — três contagens de economia (estoque atual / acumulado por N chamadas / dinheiro com ponderação de cache) no SQLite com dupla direção de driver e degradação visível; gravação idempotente por chave composta, texto original nunca no banco; contabilização de recall corrigida; recomposição somente-leitura de sessões antigas via jsonl; endpoint paginado `GET /savings/sessions`; comando de painel `/ccip`; novas chaves de painel nos nove idiomas e sanitização do errorMessage auditado.

## 0.9.8 (2026-10-18)

- hosts: adendo de enumeração declarativa do 0.2.1-rc.2 (34/34 peers `@deepseek-ai/*` verificados rc.2 no registro por npm; zero mudança de código, release puramente de metadados).

## 0.9.3 - 2026-10-08

- corrigido o matador de retomada ≤0.1.1: a entrada do loader tool-result-pruner falhava ao importar porque a tabela de módulos do host 0.1.0/0.1.1 não expõe `SessionSeq`/`deriveEventMessage`; as importações nomeadas estáticas morriam no link ESM e derrubavam todo o preset `standard`. Agora são soft-imports de namespace com degradação detectada por feature (SessionSeq → identidade, deriveEventMessage → null mapeado a unavailable).

## 0.9.2 - 2026-10-08

- revertido: a entrada `settings.section` autônoma (上下文压缩选择器, order 17, identidade de componente 0.9.0) volta como único assento de navegação de ajustes; a aba `dsh-family.tab` introduzida no 0.9.1 é removida (decisão do usuário: perm-gate e cci nunca estiveram no escopo de familização). O cartão `plugins.bundle.config` permanece com o adaptador de closure compartilhado (agora só bundle-card).
- os quatro specs de client (settings-seat / code-skeleton / custom-contract / preset-options-write) voltam aos contratos do 0.9.0.

## 0.9.1 - 2026-10-08

- consolidação dos ajustes na aba da família in-section (entrada top-level aposentada; painel só como `dsh-family.tab`, order 55), componente passando pelo adaptador de closure compartilhado `useCompression`; label `tNav` vinculado cedo mantido.
- corrigidos metadados de versão desatualizados em `packages/selector/dsh.plugin.json`.

## 0.9.0 - 2026-10-08

- uma versão para toda a linha Harness: 0.9.0 serve os 15 rc de 0.1.0-rc.2 a 0.2.0-rc.2 (seis linhas); o esquema de dist-tags por linha é aposentado (`latest` e as tags antigas apontam para 0.9.0).
- cintura de ajustes de três gerações: detecção em inicialização da face exposta pelo host (`settings.register` legado vs volatile + `configForms`) e armed só da superfície cliente correspondente, mais o cartão de detalhe `plugins.bundle.config` em 0.1.7+.
- ponte de ajustes (lease para escrever nas linhas legadas; leitura direta do documento configForms nas modernas, gravações pela ponte devolvem 409), correções de sonda de geração/validador de tail-trim/armação configForms e enumeração completa dos peers 15 rc.
## 0.8.0 - 2026-10-02

- Release estável da linha 0.8.0-beta.*: monitor de compressão flutuante, resumo de intenção ao fim do turno, estatísticas de economia com contabilização honesta e locais ja/ko.

## 0.8.0-beta.7 - 2026-10-02

- Sugestão de compressão na zona de esquecimento catastrófico: o snapshot do monitor passa a carregar um bloco `suggestion` quando a ocupação de contexto entra na faixa de risco.
- A observação da ocupação de contexto foi desacoplada do portão de resumo de intenção: a cada turno o postflight observa os tokens ativos vs. a janela, mesmo com o resumo desligado.

## 0.8.0-beta.6 - 2026-10-02

- Vinculação de sessão para o monitor flutuante: um slot `conversation.input.left` deliberadamente invisível carrega o estado da sessão; barra de ocupação de contexto no painel.
- Correção: os specs de client que capturavam a face de ajustes pela presença de `inject` agora se ancoram na sonda de geração.

## 0.8.0-beta.5 - 2026-10-02

- Painel flutuante (FAB) do monitor de compressão: um balão arrastável ao lado da área de entrada abre o estado ao vivo (economia líquida, taxa de acerto de cache, custo, portões recentes).
- O auxiliar de precificação de economia foi movido para `runtime/monitor.ts`, compartilhado pelas rotas de savings e monitor.

## 0.8.0-beta.4 - 2026-10-02

- Resumo de intenção ao fim do turno (mesclado da linha feat/intent-summary): o postflight de fronteira de turno, porta de crescimento dobra o incremento consumido em blocos por papel semântico; override por sessão `/ctx-summary off|on|status`.
- `@deepseek-ai/dsh-commands` entra no conjunto de runtime fornecido pela instalação e os portões de release acompanham o custo de posição.

## 0.8.0-beta.3 - 2026-10-01

- Estatísticas de economia com contabilização honesta (inspiradas no conceito dsh-token-optimizer): toda redução publicada alimenta um livro-razão por sessão com bases exata/estimada separadas e nunca somadas.
- Superfícies: rota somente-leitura `GET /{endpoint,api}/dsh-context-compression-improved/savings` (sempre ativa, só agregados); monitoramento de agregação de uso e cache-hit; estimativa de custo quando a rota resolve para um registro de preço oficial DeepSeek.

## 0.8.0-beta.2 - 2026-10-01

- Dicionários de locale japonês (`ja`) e coreano (`ko`) para a seção de ajustes do seletor, levando a superfície cliente a nove idiomas.

## 0.8.0-beta.1 - 2026-09-30

- Linha de compatibilidade Harness 0.2.0: todos os 23 intervalos peer `@deepseek-ai/dsh-*` movidos para a nova enumeração; 39/41 overrides pinados e 46/48 dev-dependências em `0.2.0-rc.1`.
- Portões de release re-targetados: o pino do harness e2e de instalação empacotada agora verifica o checkout da nova linha.

## 0.6.5 - 2026-09-29

- Alinhamento de dev-dependencies à linha Harness 0.1.7 (46 de 48 pacotes `@deepseek-ai/dsh-*`); a costura de ajustes do test-host foi reconstruída contra o host 0.1.7 real.
- Adaptações de teste reveladas pela linha de base real; portões de release repinados ao 0.1.7 oficial; `packages/selector/dsh.plugin.json` passa a carregar a versão do release; dívida de lint das adaptações manuais do 0.6.3 quitada.

## 0.6.4 - 2026-09-26

- O vinculador de locale do client é eager: trocar o idioma do host agora re-renderiza a seção de ajustes imediatamente.
- Release feito a partir de um stash que nunca foi commitado em nenhum branch (a árvore de trabalho que o publicou); corrigido com o histórico reencaixado.

## 0.5.4 - 2026-09-20

- A superfície de instalação declara `@deepseek-ai/schemastery` como dependência de runtime; o pacote publicado não quebrava só porque o host o fornecia.
- `verify:release` passa a derivar as dependências da superfície de instalação dos especificadores nus usados no código.

## 0.5.3 - 2026-09-20

- O patch Bundle não define mais a flag aposentada `reviewQueueRoute`; artefatos gerados fixados em LF (`packages/selector/lib/ text eol=lf`).
- Pin de contrato negativo no patch Bundle: falha quando uma chave de config aposentada ressurge; o contrato de assento do client também fixa a degradação em hosts antigos que não declaram o serviço.

## 0.5.2 - 2026-09-20

- O pipeline de revisão com porta humana (beta) foi aposentado; sua semântica é substituída pelo caminho determinístico de redução.
- Removidos com a porta: a fila de revisão e seu adaptador `storageDomain`, o processo-wide lock; pins de regressão da aposentadoria num spec de integração de host. Rollback: reinstalar o último release que ainda traz a porta via `npm dist-tag add`.

## 0.5.1 - 2026-09-20

- A composição concorrente de overlay de preset de uma identidade não falha mais no Windows.
- Reparo dos portões de release e de testes que escondiam este e outros vermelhos pré-existentes.

## 0.5.0 - 2026-09-20

- Advisor consultivo de relevância (só estatísticas e sugestões, desligado por padrão): a cada turno resume a tarefa atual e pontua resultados históricos por relevância; nunca suprime, atrasa ou reescreve uma redução.

## 0.4.0 - 2026-09-20

- O plugin não depende mais do id de modelo roteado: cada porta de planejamento decide sobre a base de caracteres.
- Precificação de benefício em lote (R1), mapeamento de linhas do evento original (R9a), esqueleto de documentos e prosa universal conservada (R8/R8b), dobra de busca em dois níveis (R10), dobra de frequência não adjacente (R11), placeholders de strings longas (R12), redução HTML em duas etapas (R13), âncoras R9b e censo de documentos com cabeçalhos de seção.

## 0.3.1 - 2026-09-18

- O pacote runtime foi mesclado ao pacote selector: uma instalação traz a pilha inteira; adaptação ao Harness oficial `v0.1.5-rc.2` (dev deps e conjunto e2e pinados migrados).
- Operações de substituição de superfície usam o formato v3 `startSeq`/`endSeq` com valores `SessionSeq` brandados; o bundle do client não importa mais o `@deepseek-ai/dsh-client-runtime` removido; a detecção Minimal foi aposentada com a remoção do `agentPreset` no browser.
- Corrigido: o cartão do estimador não exige mais chave de API no canal do host; gravações de `presetOptions` passaram a ser endereçadas por caminho (cobria a seção inteira ao tocar um único campo).

## 0.1.0 - 2026-09-03

- Release estável da integração do tokenizer DeepSeek V4 Flash Vision para `deepseek-v4-flash-vision-exp`, com contagem exata de texto e aritmética de bounding box de imagem.
- Limiar de Auto Compact orientado por modelo, configurável pelo usuário na seção de ajustes do seletor, com vinculação aos marcos History/micro-compact de cada perfil padrão.
- O editor do limiar passou a usar uma única entrada numérica direta; o slider e os botões de valores rápidos foram removidos.

## 0.1.0-beta.4 - 2026-09-02

- Suporte à API pública do Harness oficial `dsh-v0.1.2-alpha.5` mantendo a compatibilidade com o intervalo peer `0.1.1-rc.2` existente.

## 0.1.0-beta.3 - 2026-09-01

- Suporte a visão DeepSeek V4 Flash (`deepseek-v4-flash-vision-exp`) com tokenizer oficial separado pinado; aritmética de tokens de imagem porta da linha oficial `inference/image_processor.py` (patch 14, downsample 3, 384 tokens).
- Ajuste `autoCompact.thresholdPercent` (padrão 80, inteiro 50–90) com contrato de validação compartilhado; vinculação History dos perfis padrão ao marco de Auto Compact (`A = floor(C × a)`); audits `policy-resolved` registram os fatos de coordenação; resultados discriminados do planejador History com taxonomia completa de omissões.
- Limitações conhecidas: imagens nunca afirmam contagens exatas; o History salta o lote inteiro quando qualquer candidato carece de contagem exata; o Custom permanece em modo token manual; nenhuma UI de quebra de tokens de visão.

## 0.1.0-beta.2 - 2026-08-28

- Resolve a rota do tokenizer oficial DeepSeek V4 Flash para Fresh e Aggregate avaliarem resultados de ferramentas nos modelos V4 suportados.
- O Cache Strict History roda na fronteira real da requisição quando a condição de pressão de capacidade é atingida; a poda nativa de cabeça/meio/cauda é desligada enquanto um perfil do seletor está ativo.
- Protege as 10 chamadas de ferramentas mais recentes do agente e uma cauda de 64.000 tokens antes que History/microcompact reescreva resultados antigos.

## 0.1.0-beta.1 - 2026-08-27

- Produto Bundle DeepSeek Harness de instalação única sustentado por um pacote runtime separado de versão exata; seletor de perfil web com ajustes estáveis por preset e exceção Minimal explícita.
- Fresh, Aggregate, History rotineiro/consciente de capacidade, poda Native e Custom TailTrim desligado por padrão; protocolo TailTrim sobre eventos padrão; ferramenta de recuperação `context_compression_retrieve`; registros de auditoria estruturados sem conteúdo; assets de tokenizer V4 pinados com validação SHA-256.
- Compatibilidade verificada contra o Harness `dsh-v0.1.1-rc.2`; mapeamento exato de tokenizer limitado a `deepseek-v4-flash` e `deepseek-v4-pro`; snapshots de ajustes e decisões de primeira exposição são locais ao processo do runtime montado.
