# Registro de cambios

## [Sin publicar]

> [English](CHANGELOG.md) · [中文](CHANGELOG.zh.md) · [日本語](CHANGELOG.ja.md) · [한국어](CHANGELOG.ko.md) · [Português](CHANGELOG.pt.md)

Todos los cambios notables se registran en este archivo. El proyecto sigue el versionado semántico a partir de `0.1.0`.
## 0.27.2 — 2026-12-21

- Se corrigió la causa raíz del manifiesto huérfano `compaction/prune`: el manifiesto y el reemplazo se resuelven contra la superficie viva antes de cualquier append (los subconjuntos no continuos se amplían a segmentos continuos completos; extremos abandonados rechazan sin escribir, `stale-span`). Ya no hay manifiestos huérfanos rechazados por el Host que impidan cargar la historia completa.

## 0.27.1 — 2026-12-20

- Nuevas «toma de control de la compactación global» y «capa lean»: asume el disparador global de compactación (bandas por defecto 350000 / 400000 / retención 20000, `compactTakeover=false` apagado por defecto); la capa lean compacta antes al ratio 0.25, recorta la superficie de herramientas y anula los prompts (`leanSurface='auto'` solo en el perfil de ahorro). Toda configuración nueva está apagada por defecto o no cambia el comportamiento — **sin breaking**.


## 0.21.0-rc.2 - 2026-12-04 (versión preliminar)

> Registro de publicación: npm `dsh-context-compression-improved@0.21.0-rc.2` (dist-tag `rc`; `latest` queda deliberadamente en `0.20.0`) · etiqueta git `v0.21.0-rc.2`. Versión solo-corregida sobre `0.21.0-rc.1`; la `0.21.0` final llegará después de que este rc acumule 48 h en una sesión larga real.

**La sedimentación de fin de turno no se guardaba en absoluto, y `llm-first` se rechazaba en el canal del anfitrión** (reporte: elegir «LLM primero» y volver solo a «mecánico»).

### Corregido

- **Ambos brazos de ajustes aceptan ahora cualquier escritura por ruta.** El scope puente heredado y el scope configForms (0.1.7+) llevaban cada uno su propia copia de `mutate`, que solo entendía el encabezado `presetOptions` y devolvía `false` para todo lo demás. Como los interruptores de sedimentación escriben por ruta — para que guardar un ajuste no borre sus hermanos — `['sediment','enabled']` y `['sediment','mode']` caían en el vacío en **todas las generaciones de anfitrión admitidas**: la revisión no cambiaba, `writeAndConfirm` lanzaba `Context compression settings were not saved.` y el control revertía al valor almacenado. Una implementación compartida (`client/path-ops.ts`) sustituye las dos copias: recorre rutas de cualquier profundidad, copia objeto a objeto, y falla cerrada en lugar de persistir una escritura parcial. El comportamiento de `presetOptions` no cambia.
- **`llm-first` sobre el canal del anfitrión ya cuenta como ruta configurada.** `FoldRouter` rechazaba cualquier nivel cuyo par proveedor/modelo estuviera vacío, aunque el transporte compartido resuelve en ese caso el modelo predeterminado actual del anfitrión (`SideChannel.resolveHostRoute`) — exactamente el «modelo anfitrión reutilizado» que los controles del estimador ya ofrecían. La preparación se juzga ahora por modo: `host` puede ir sin par de nivel, `direct` sigue necesitando URL base y modelo. El canal auxiliar del resumen (`digest/scheduler.ts`) heredó la misma comprobación excesiva y queda alineado; un nivel anfitrión vacío se registra como `aux:host-default`.
- **Una ruta de LLM por resumen de compresión.** Los canales de plegado, resumen y desruido toman prestada la ruta del estimador cuando el perfil no declara una propia (`runtime/fold-route.ts`): un anfitrión que ya ejecuta `local-35 / Qwen3.6-35B-A3B` para el estimador narra con `llm-first` en vez de caer en la tarjeta mecánica, y la fila de ruta deja de leer «sin configurar». El préstamo solo se activa con un `mode: 'llm-first'` **explícito** —nunca con el valor derivado—, así que un perfil que solo configuró el estimador no gasta nada; la vista resuelta nunca se reescribe y el estimador sigue siendo el único mando. Fijado por `tests/runtime/fold-route.spec.ts` (incluida un guarda de forma del código en las ramas del pruner) y `tests/settings-routing-labels.client.spec.ts`.
- **Cobertura de regresión justo donde estaba el fallo**: `tests/sediment-mode-write.client.spec.ts` recorre los dos brazos por la ruta real de guardado (modo, interruptor, conservación de los hermanos, aviso cuando el anfitrión rechaza el commit) más el escritor compartido de rutas; `tests/runtime/digest-ask-route.spec.ts` y dos casos nuevos en `fold-router.spec.ts` fijan la regla por modo. Cuatro de ellos estaban en rojo contra `0.21.0-rc.1`.

### Conocido y sin cambios

- **No se añade ninguna superficie de configuración.** `sediment.foldMode` / `foldStrata*` / `foldLocal35*` siguen siendo configuración de despliegue y el grupo de enrutado sigue solo de lectura: no hay control para un endpoint de plegado *dedicado*. Lo que cambia es que ese endpoint dedicado ya no es necesario para que `llm-first` funcione: le sirve la ruta del estimador, y escribir `sediment.foldMode` a mano sigue teniendo prioridad.

## 0.21.0-rc.1 - 2026-12-04 (versión preliminar)

> Registro de publicación: npm `dsh-context-compression-improved@0.21.0-rc.1` (dist-tag `rc`; `latest` queda deliberadamente en `0.20.0`) · git tag `v0.21.0-rc.1`. La versión final `0.21.0` se publica aparte una vez que el rc haya corrido 48h en una sesión larga real.

**La compresión ahora lee las tareas que vienen como referencia, más un registro de trazas de calidad de la sedimentación** (plan cci-forward-task-reference). Con el tablero en vivo de `dsh-progress-union` instalado, la compresión ve por primera vez "lo que está a punto de ocurrir" en lugar de solo "lo que ya ocurrió".

### Añadido

- **Lector hacia adelante** `runtime/forward/forward-plan.ts`: `readForwardPlan(ctx, sid)` lee de forma síncrona el servicio `progressAnchor` (solo lectura, `version === 1`, `board.enabled === true`); `buildForwardPlan(anchor, handoff)` produce `pending` (≤4) / `nextSteps` (≤3) / `files` (≤8) / `promptText` (una línea de ≤280 caracteres, recortada en fronteras de elemento) / `cardLines` (≤4, deduplicadas). `sanitizePath` cubre los 12 caracteres de inyección y las cuatro formas no-file observadas en archivos reales (el plan listaba 10; se añadió el par de glob `*` `?` porque un archivo real lleva una ruta con comodines).
- **Nueva sección de tarjeta** `后续任务（参考，非新指令）:` (`FORWARD_HEADING`), colocada después del bloque de errores y antes del bloque semántico, contada en `retainedTokens`; `cardSectionsOf()` exporta el orden de secciones que realmente aterrizó.
- **Hueco en el prompt**: `SegmentDenoiser` gana la opción `upcoming(turn)` que llega al cuerpo del usuario a través de la sección `Expected next (progress board, do not summarize):` de `buildDenoisePrompt`; el memo del pruner ahora es el `createForwardPromptMemo`, testeable de forma unitaria, con clave `sessionId:turn`, de modo que todos los segmentos de un turno comparten una única lectura del servicio y un único bloque idéntico — clavear por la revisión nunca habría podido saltarse la lectura (la revisión solo se conoce después) y habría permitido que el prefijo compartido del prompt cambiara a mitad de turno. `DENOISE_SYSTEM` y `DENOISE_PROMPT_VERSION` (sigue en 2) quedan intactos.
- **Puerta de eco** `echoesForeign(text, foreign, minShingle = 24)`: tras plegar el espacio en blanco, un acierto de shingle de 24 caracteres marca el segmento como `foreign-echo` y lo degrada de inmediato a la línea mecánica, sin reintento.
- **Traza por segmento** `runtime/denoise/segment-trace.ts`: `segments-<sid>.jsonl` (tope de 4000 líneas) escribe una línea por estado terminal (`ask-absent` / `timeout` / `empty` / `invalid-section` / `literal-missing` / `negative-missing` / `foreign-echo` / `accepted`) que solo lleva contadores y longitudes.
- **Lector de calidad** `runtime/sediment-quality.ts`: `summarizeQuality(sid, { turns })` une ambos registros en `landed` / `skippedReasons` / `segments.byReason` / `forward.usageRate` / `avgRetainedRatio`.
- **Nuevos campos en la línea de decisión**: `turntail-<sid>.jsonl` gana `forward` (origen y contadores) y `cardSections`, ambos opcionales, para que toda línea previa siga siendo parseable.

### Compatibilidad y degradación

- Sin `dsh-progress-union`, con un `progressAnchor` que no es v1, o con el tablero apagado: la tarjeta y el prompt son idénticos byte a byte a los de 0.20.0 y la única observación adicional es un enumerado `forward.skipped`.
- **`handoff.objective` queda deliberadamente sin usar**: medido sobre un archivo rev-172, degrada al título del primer elemento *done* cuando no se fija ningún objetivo, e inyectar eso como expectativa fabrica exactamente el fallo de "futuro escrito como pasado" que esta función existe para eliminar.
- `prompt.ts` no necesitó ninguna edición en este plan (el hueco `upcoming` ya estaba pre-construido por cci-segment-denoise); `git diff --name-only` lo demuestra.

### Pruebas

- Nuevos `tests/runtime/forward/forward-plan.spec.ts` (29, las formas de valores sucios tomadas literalmente de dos archivos reales, con la raíz de la máquina, los nombres de plugin y los session ids sustituidos por otros ficticios según la regla 5 de CONTRIBUTING), `tests/runtime/turn-tail/forward-section.spec.ts` (6), `tests/runtime/denoise/upcoming.spec.ts` (11), `tests/runtime/denoise/segment-trace.spec.ts` (6), `tests/runtime/sediment-quality.spec.ts` (5).
- Volumen de traza medido para una sesión de 100 turnos × 4 segmentos: 136 KiB / 400 líneas de segmento y 49 KiB / 100 líneas de turno; el peor caso con los topes aplicados es ≈1.36 MiB, cifra que ahora consta en el README.
- Puertas de control completas: `pnpm typecheck`, `pnpm test` (127 archivos, 1219 pruebas), `pnpm lint` y `pnpm verify:release` todos en verde; las snapshots existentes de turn-tail y de validate no cambian.

## 0.20.0 - 2026-12-03

> Registro de publicación: npm `dsh-context-compression-improved@0.20.0` (dist-tag `latest`, promocionado desde `0.19.0`) · git tag `v0.20.0` · el GitHub Release lleva la insignia **Latest**.

**Rediseño de la IA de ajustes + tokens claro/oscuro + retirada del resumen de intención + dos modos de sedimentación** (plan settings-ia-consolidation). El contenido es la build `0.20.0-rc.2` aceptada, **sin delta de código** — solo la promoción.

### Destacados

- **IA de ajustes**: cabecera de estado + secciones A (4/3/3) / B un deslizador de umbral (debounce de 600 ms, reversión si se rechaza) / C matriz de capacidades de ocho filas / D enrutamiento y coste / E avanzado, con un aviso de retirada de una sola vez (`cci.intent-summary-retired.v1`).
- **Modos de sedimentación**: `sediment.mode` = `mechanical` (por defecto, cero llamadas a LLM) o `llm-first` (preguntar a la ruta de plegado en cada turno y recurrir al respaldo si falla). Resolución D2: un valor explícito gana, si no `foldMode` establecido → `llm-first`, si no `mechanical`. El disyuntor `runtime/sediment-fold-breaker.ts`: tres fallos consecutivos lo abren durante diez minutos, después una sonda semiabierta.
- **Canal del resumen de intención retirado**: la clave `intentSummary`, `/ctx-summary`, el bloque `intent` del monitor, el paso de plegado del pruner y los cuatro módulos `runtime/tokenpilot/intent-*.ts` desaparecen en los diez idiomas. Los documentos antiguos siguen decodificándose — `intentSummary.enabled === true` se mapea al leer a `sediment{enabled:true, mode:'llm-first'}`, derivado y nunca reescrito, idempotente. Sin una ruta de plegado `llm-first` degrada honestamente a mechanical y la página lo dice.
- **Claro/oscuro**: toda la superficie de `client/` está tokenizada y la protege `tests/theme-tokens.client.spec.ts`.
- **Correcciones de comportamiento**: un resultado de plegado vacío ya no aterriza como `tier=fold` sin narración (D3); `sediment.enabled` / `sediment.mode` se escriben direccionados por ruta, de modo que guardar un campo ya no borra `foldMode` ni los puntos de acceso (C1).
- **Canal de publicación**: las etiquetas de línea `dsh-*` por host ya no las sube el CI — `engines.dsh` es un único rango (`>=0.1.0-rc.2 <0.3.0-0`), así que una sola publicación cubre hosts de 0.1.x hasta 0.2.x.

### Pruebas

- `tests/runtime/sediment-mode.spec.ts` (decodificación D2 + matriz de cinco celdas + cero llamadas en mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; se eliminaron tres specs de intent y sus aserciones se movieron al nuevo contrato.

### Reemplaza

- `0.20.0-rc.2` (mismo contenido de tarball) y `0.20.0-rc.1` (publicado antes de que aterrizaran dos correcciones de lint de la puerta de publicación). Ambas secciones rc se conservan más abajo como historia.

## 0.20.0-rc.2 - 2026-12-03 (versión preliminar)

> Registro de publicación: npm `dsh-context-compression-improved@0.20.0-rc.2` (dist-tag `rc`; `latest` queda deliberadamente en `0.19.0`) · git tag `v0.20.0-rc.2`. Reemplaza a `0.20.0-rc.1`, publicado desde la misma fuente antes de que aterrizaran las dos correcciones de lint de la puerta de publicación — el tarball rc.2 está alineado byte a byte con el commit etiquetado. La versión final `0.20.0` se publica aparte tras la aceptación **(hecho: reemplazada por la sección 0.20.0 de arriba)**. Si lees esta sección desde un documento de la época rc guardado en caché, ten en cuenta que las afirmaciones sobre `latest` describen el estado previo a la promoción.

**Rediseño de ajustes (plan A) + tokens claro/oscuro + retirada del resumen de intención + dos modos de sedimentación** (plan settings-ia-consolidation).

### Cambios disruptivos

- **Desaparece todo el canal del resumen de intención del turn-tail**: la clave de ajustes `intentSummary`, sus controles, `/ctx-summary` (sin alias), el bloque `intent` del monitor, `postflightIntentFoldPass` / `applyPendingIntentFold` del pruner y sus cinco WeakMaps, los cuatro módulos `runtime/tokenpilot/intent-*.ts`, el registro de auditoría `intent-summary-outcome` y cada clave de locale `intentSummary.*` en los diez idiomas.
- **Migración automática**: un documento que todavía diga `intentSummary.enabled === true` decodifica como `sediment{enabled:true, mode:'llm-first'}`; los documentos que establecen de forma explícita `sediment.enabled` / `sediment.mode` no se migran. Derivado, nunca reescrito, idempotente; `intentSummary` se tolera y se ignora para que los documentos antiguos sigan decodificándose.
- **La migración no copia puntos de acceso**: el resumen usaba `estimatorMode`, la narración de la sedimentación usa `foldMode`; sin una ruta de plegado `llm-first` degrada honestamente a mecánico (cero llamadas) y la página muestra "llm-first · route pending → group D".

### Añadido

- **`sediment.mode`**: `mechanical` (por defecto, cero LLM) / `llm-first` (preguntar primero al LLM en cada turno, recurrir al respaldo si falla). Valor por defecto D2: un valor explícito gana, si no `foldMode` establecido → `llm-first`, si no `mechanical`.
- **Disyuntor** `runtime/sediment-fold-breaker.ts`: tres fallos consecutivos lo abren durante diez minutos, después una sonda semiabierta.
- **Nuevos motivos de `onSkip`**: `llm-unconfigured` / `fold-timeout` / `fold-empty` / `fold-breaker-open`.
- **IA de ajustes**: cabecera de estado + A (4/3/3) + B un deslizador (debounce de 600 ms, reversión) + C matriz de ocho filas + D enrutamiento y coste + E avanzado; aviso de retirada de una sola vez (localStorage `cci.intent-summary-retired.v1`).
- **Claro/oscuro**: toda la superficie de `client/` está tokenizada y la protege `tests/theme-tokens.client.spec.ts`.

### Corregido

- **D3**: un resultado de plegado vacío ya no aterriza como `tier=fold` sin narración — solo un `foldText` no vacío entra en el nivel de plegado.
- **C1**: `sediment.enabled` / `sediment.mode` se escriben direccionados por ruta (`['sediment','enabled']` / `['sediment','mode']`) en lugar de reemplazar la sección y borrar foldMode y los puntos de acceso.

### Eliminado

- Módulos muertos `runtime/presets.ts`, `update-checker.ts`, `watchlist.ts`, `conflict-detect.ts`, `client/CutTimeline.tsx`, `client/FieldTooltip.tsx`.

### Pruebas

- Nuevos `tests/runtime/sediment-mode.spec.ts` (decodificación D2 + matriz de cinco celdas + cero llamadas en mechanical), `tests/runtime/sediment-fold-breaker.spec.ts`, `tests/settings-threshold.client.spec.tsx`, `tests/settings-capabilities.client.spec.tsx`, `tests/theme-tokens.client.spec.ts`; se eliminaron tres specs de intent y sus aserciones se movieron al nuevo contrato.

## 0.19.0 - 2026-12-02

**La sedimentación del turn-tail solo se ejecuta para un turno terminado de forma natural** (plan `cci-sediment-natural-turn-gate`).

### Corregido

- **Se sedimentaban turnos inacabados.** `sedimentTurnEnd()` retrocedía buscando el último `turn/end`, tomaba `data.turn` y descartaba `data.reason`, así que un turno detenido a mano, detenido a la fuerza por dsh-input-traffic / session-guard (ambos registran `aborted(user)`) o cerrado por `error` / `max-tokens` / `interrupted` / `forked` / `blocked` se resumía en una tarjeta de turno y su ruido entre turnos se plegaba — comprimía de ese modo contexto que el paso siguiente todavía necesitaba. Medido sobre las 14 sesiones más recientes: `completed` 98, `aborted(user)` 17, `error` 1, `interrupted` 1, `aborted(disposed)` 1 — aproximadamente uno de cada seis turnos se sedimentaba sin terminarse.

### Cambiado

- **Puerta de entrada**: cuando `turn/end.reason.kind !== 'completed'`, `sedimentTurnEnd()` regresa ANTES de `activePolicy`, de la medición, de la proyección o del análisis de ruido — ambos ejecutores (A tarjeta de turno y B plegado de ruido entre turnos) se omiten juntos, con cero escrituras en la superficie y el texto del final intacto, y el turno tampoco entra en la cola del digest por turno. La decisión es el predicado puro `isNaturallyEndedTurnEnd()`; un motivo ausente o desconocido cuenta como no natural (fail-closed: una sedimentación errónea cuesta más que una omitida).
- **Observable**: cada omisión sigue añadiendo una línea de índice de decisión con `reason='non-completed-turn'` y un `turnEndReason` opcional (`aborted(user)` / `aborted(disposed)` / `error` / …), de modo que el panel y la ruta `/turn-tail` pueden responder "por qué no pasó nada en este turno".
- **Cero deriva**: la ruta `completed` es idéntica byte a byte a la de antes; con `sediment.enabled=false` la costura sigue sin hacer ningún trabajo de compresión (una línea de observación extra, del mismo orden de magnitud que el registro mode-off existente).

### Pruebas

- `tests/runtime/turn-tail/natural-turn-gate.spec.ts` — la matriz de motivos (completed + `aborted`×5 + `error` / `max-tokens` / `interrupted` / `forked` / `blocked` + motivo ausente/desconocido), una aserción de costura con Session real de cero escrituras en superficie y una aserción de cero deriva para un turno completed.
- Puertas de control: `pnpm test -- --project runtime` 120 archivos / 1188 aprobados; `pnpm typecheck` en verde; eslint limpio en los archivos tocados.

## 0.18.3 - 2026-12-02

Primera versión estable que lleva la corrección de estadísticas del turn-tail (plan `cci-turn-tail-stats-fix`). Publicada desde `packages/selector`, la superficie real de publicación.

- `0.18.0` en npm se cortó desde el estado rc.1 — el trabajo de denoise SIN esta corrección, y por eso está marcado con `npm deprecate`.
- `0.18.1` se publicó por error desde la RAÍZ del repositorio: 412 archivos / 6.2 MB, y sin un `dsh.plugin.json` en el nivel raíz, así que una instalación de esa versión no carga. Está marcada con `npm deprecate` en favor de 0.18.3.
- El registry ahora finaliza una publicación de forma asincrónica (`PUT` → `202`, "being processed", varios minutos). Mientras `0.18.2` seguía pendiente, se rechazó una segunda publicación a la misma versión (`E409 … previously staged version`), así que la versión se recortó de nuevo como `0.18.3` con contenido idéntico; `0.18.2` sí aterrizó minutos después y está marcado con `npm deprecate` en favor de `0.18.3`.

Corrección de las estadísticas del turn-tail (plan `cci-turn-tail-stats-fix`): el resolvedor de seq, la puerta del libro mayor y el contador del panel. No cambia ningún texto de tarjeta, ni la ratio de compresión, ni el comportamiento del denoise.

### Corregido

- **`eventBySeq()` resolvía por índice de array, no por seq.** La declaración dice "always resolve by seq" pero el cuerpo devolvía `events[Number(seq)]`. Las snapshots reales ponen una cabecera de sesión sin seq en el índice 0, así que cada búsqueda estaba desviada en uno (verificado en una sesión de 1,793 eventos: seq 19 → `events[19]` = `session/title-llm-request` en lugar de `assistant/message`). Ahora conserva la ruta rápida por índice de array cuando `events[seq].seq === seq` (forma densa, sin cambios), recae en una búsqueda binaria sobre la clave seq (forma desplazada) y termina en un escaneo lineal. Cada llamante — los 4 preexistentes más los 4 sitios de `events[seq]` a secas en `pruner.ts` (1024 / 1428 / 3074 / 3089 / 3257 en el archivo previo a la corrección) — resuelve ahora correctamente.
- **Los ahorros de la sedimentación nunca se apuntaron.** `onLanded` envolvía `recordSaving()` en `if (originalText !== '')`, pero `originalText` en `savings.ts` es una clave opcional de emparejamiento de recuperación, no una precondición. Combinado con la búsqueda desviada en uno (que caía sobre todo en eventos `request/header` / `session/*` sin texto) la puerta era permanentemente falsa: **85 aterrizajes / 1,336,390 tok quedaron fuera de `stats.sqlite`** (`component='sediment'` tenía 0 filas). Ambas rutas de aterrizaje (el gran corte del turn-tail y el orquestador de narración) apuntan ahora de forma incondicional a través de una única costura, `runtime/sediment-ledger.ts`; el hash de emparejamiento sigue registrándose siempre que el texto se resuelve. El historial deliberadamente no se rellena hacia atrás — los archivos cuts siguen siendo la fuente de verdad.
- **El contador "沉降刀数" del panel se reiniciaba en cada arranque del host.** `sedimentCuts` era un `Map` local al proceso sembrado desde la nada. Ahora se siembra en la primera lectura mediante `countSedimentCuts()` (el recuento de líneas de sedimentación en `cuts-<sid>.jsonl`) y sigue incrementándose por aterrizaje, de modo que el panel coincide con el disco (mostraba 1 frente a 2 en el disco tras un reinicio).

### Eliminado

- `~/.dsh/storages/dsh-context-compression/_cards.json` — sin ningún escritor ni lector en todo `packages/` o `scripts/`. Se mantiene una copia de seguridad con marca de tiempo a su lado.

### Pruebas

- `tests/runtime/session-events.spec.ts` — la forma desplazada real (cabecera sin seq), la forma densa, entradas number/bigint/`{ valueOf }` y fallos ausentes/negativos/NaN.
- `tests/runtime/sediment-ledger.spec.ts` — un texto original vacío o ausente sigue apuntando; un texto resuelto sigue registrando el emparejamiento de recuperación; dos aterrizajes se acumulan.
- `tests/runtime/cut-index.spec.ts` — `countSedimentCuts()` cuenta solo la sedimentación, devuelve 0 con un archivo ausente y omite las líneas malformadas.

### Nota al historial de versiones

- `v0.18.1` / `v0.18.2` se publicaron en su momento de forma manual en npm, sin etiqueta git. Ahora se añaden la etiqueta y el GitHub release (señalando respectivamente al commit de corte de 0.18.1 en `8abcff8` y al de corte de 0.18.2 en `821b493`); el texto de deprecation en npm de las tres versiones históricas (0.18.0 / 0.18.1 / 0.18.2) apunta de forma unificada a **0.18.3**. Solo se completan las huellas de versión, sin re-publicar ni cambiar el contenido del paquete.

## 0.18.0-rc.2 - 2026-12-02 (versión preliminar)

Denoise semántico sobre la tarjeta de turno mecánica (plan `cci-segment-denoise`), de activación voluntaria y apagado por defecto.

### Corregido

- **La puerta de exclusión de PTC colgaba del interruptor equivocado.** `ptcAgingBlocked()` regresaba de inmediato a menos que `sediment.enabled === true`, pero `sedimentTurnEnd` ya no gatea con ese interruptor — la selección de modo se mudó a `resolveTurnTailMode`. Con `sediment.enabled=false` + `tailTrim.enabled=true` había un ejecutor corriendo mientras la sonda de ceguera permanecía inerte, así que las decisiones de envejecimiento cortaban sesiones PTC a ciegas. La puerta ahora es `turnTailExecutorActive()` (una función pura en `turn-tail/decide.ts`), la MISMA expresión que usa el paso de presión.
- **El memo del veredicto PTC colgaba solo del recuento de eventos.** Cambiar el estado de un interruptor o intercambiar el perfil dentro de una sesión viva hacía que se siguiera leyendo el veredicto viejo. La clave ahora lleva `{events, mode, readState}`.
- **Las tarjetas `run_code` / `code_run` imprimían un preámbulo del script en lugar de una etiqueta.** `argumentField(argsJson, ['command','cmd','script','code'])` para un ejecutor omnibus solo encontraba `code`, así que cada tarjeta mostraba `const fs = await import('node:fs');` (medido 67/67, 61/61, 68/68, 54/54, 69/69 en 5 tarjetas muestreadas) mientras la `description` de la propia llamada — presente en 867/867 llamadas y única dentro de cada tarjeta — nunca se leía. La etiqueta ahora resuelve `description` → `command`/`cmd` → `script` → una línea de `code` que no sea boilerplate, y un cuerpo hecho solo de preámbulo omite la línea por completo.
- **`EXEC_TOOLS` se había desviado de la lista omnibus** (`run_code` presente, `code_run` ausente). Ambas ahora leen `CODE_MODE_OMNIBUS_TOOL_NAMES` desde `tool-names.ts`, de modo que el clasificador exec, el detector de PTC y la guía de recuperación no pueden partirse por un cambio de nombre del host.

### Añadido

- **Sección semántica en la tarjeta de turno** (`语义要点（LLM）:`), puramente aditiva: los errores siguen primero y literales, y con el nivel apagado el texto de la tarjeta es idéntico byte a byte al de la mecánica.
- `runtime/denoise/segment.ts` — corta un turno en fronteras de unidad atómica (una llamada a herramienta nunca se separa de sus resultados), divide las unidades desbordadas POR LÍNEA a la profundidad de corchetes/sangría (sin ventana de solapamiento, nunca dentro de un objeto JSON o de una pila) y separa los tokens `literal` que deben conservarse literales (rutas, comandos, líneas de error, códigos de salida, punteros de seq) del `body` que se envía al modelo.
- `runtime/denoise/prompt.ts` — el contrato v2 de dos secciones (`【事实】` ≤8 líneas literales, `【结论】` ≤3 líneas, se permite `- （无）`). La lista de literales es POR SEGMENTO, nunca la del turno completo.
- `runtime/denoise/validate.ts` — comprobación determinista: las dos secciones presentes Y cada token literal al pie de la letra. Un fallo degrada ESE único segmento a su línea de regla mecánica; la tarjeta nunca pierde una ruta ni una cadena de error.
- `runtime/denoise/incremental.ts` — `SegmentDenoiser`: despacho en cada `tool/result` durable, concurrencia acotada, deduplicación por clave de segmento, caché inmutable por segmento, `awaitTurn(turn, budgetMs)` que solo espera a los segmentos RESTANTES y aborto al destruir la sesión.
- `runtime/denoise/hook.ts`, `runtime/denoise/config.ts` — la costura `session/event` y el plegado de perillas (clamp + "activado también requiere un punto de acceso de plegado configurado").
- `DigestStore.putImmutable()` — almacenamiento de solo adición: la misma clave se omite y se cuenta, nunca se reescribe (sin resumen-de-resumen, el coste de fusión sigue siendo lineal en la longitud del historial).
- `planTurnTail()` / `landTurnTail()` — la división plan/aterrizaje; `planAndPublishTurnTail()` permanece como envoltorio sincrónico, así que la ruta del interruptor apagado y todas las pruebas existentes quedan sin cambios.
- Los registros de decisión ganan los campos opcionales `semanticMs` / `waitedMs` / `failedSegments` (las líneas anteriores siguen siendo parseables).
- `scripts/denoise-latency.mjs` — separa las sondas de prefill (TTFT, `max_tokens=1`) y de decodificación, emite p50/p95 a JSON y deriva `denoiseTailWaitMs = max(1500, 2×p95)`.
- `scripts/turntail-replay.mjs` gana `--with-semantics` (ask simulado, afirma que la tarjeta sigue encogiéndose, que los errores quedan literales y que `waitedMs ≤ tailWaitMs + 150`) y `--assert-immutable` (la entrada al modelo de un turno nunca contiene el texto de un turno anterior).

### Configuración (espacio de nombres `sediment`, todo apagado/neutro por defecto)

| clave | por defecto | significado |
| --- | --- | --- |
| `denoiseEnabled` | `false` | interruptor maestro; además requiere que `foldMode` nombre un punto de acceso |
| `denoiseTailWaitMs` | `2500` | presupuesto que `turn/end` espera a los segmentos RESTANTES (0–5000) |
| `denoiseConcurrency` | `2` | techo de llamadas en vuelo (1–4) |
| `denoiseMaxSegmentsPerTurn` | `12` | techo de despachos por turno (1–16) |
| `denoiseProviderKind` | `'aux'` | `aux` = el punto de acceso de plegado, `main` = el modelo de la sesión |
| `denoiseChunkTokens` | `8000` | presupuesto de material por segmento (1000–16000) |
| `denoiseMaxChunks` | `4` | techo de trozos por turno (1–8) |
| `denoiseReasoningTokens` | `2000` | presupuesto de razonamiento que se conserva en el material (0–8000) |

## 0.18.0-rc.1 - 2026-12-01 (versión preliminar)

### Corregido en esta versión preliminar

- **Las tarjetas turn-tail nunca aterrizaban en Harness 0.2.x.** `Session.append()` rechaza un append reentrante desde un observador `session/event` (`session append cannot reenter while another append is being published`), y el ejecutor de sedimentación/turn-tail publicaba su manifiesto + reemplazo de forma sincrónica desde el observador `turn/end`. Una sesión real registró `decision:"skipped", reason:"manifest-failed: session append cannot reenter…"` dos veces, descartando cada una una tarjeta de 57,075 → 3,234 tokens (95%).
- La corrección es de orden, no de política: `src/runtime/append-defer.ts` aplaza la publicación al siguiente microtask (después de que el host haya limpiado su bandera `appending`, aún antes de que el paso siguiente derive el historial). Están cubiertas ambas costuras de escritura del lado del observador — `turn/end` (plegado de ruido + tarjeta de turno) y `compaction/end` (reescritura del localizador del resumen). Una tarea aplazada por sesión, con los errores dirigidos al sink fail-open existente.
- Cubierto por `tests/runtime/append-defer.spec.ts`: primero reproduce la guarda del host y luego fija el orden de aterrizaje, la regla de una por clave y el sink de errores.

Digest por turno → compactación ensamblada (plan `turntail-compaction-takeover`), de activación voluntaria y apagado por defecto.

### Añadido

- Nueva entrada de motor `dsh-context-compression-improved/compaction`: sobrescribe SOLO `summarize`, hereda replay/durable-marker/locking/pricing/shrink de `@deepseek-ai/dsh-compaction-basic`. El `name` de la fila superpuesta cambia a ella solo mientras `digestEnabled` es true; la fila deshabilitada queda idéntica byte a byte.
- Digest por turno en segundo plano: ingesta → denoise (ruido enmascarado, errores literales) → troceamiento a prueba de pares → llamadas auxiliares acotadas → caché JSONL durable con clave por el conjunto de `Message.id`. Se dispara después de `turn/end`, cola de profundidad 1, abortada al destruir la sesión.
- Ensamblado en el momento de la compactación con una puerta de cobertura (`digestCoverageMin`), paso literal de un checkpoint de compactación existente, final de errores literal y una guarda de encogimiento que recae en el resumidor del Host en vez de entregar un resumen más grande.
- Comandos `/ctx-compact [dry|now|auto|status]` y `/ctx-digest [status|run [n]|pause|resume|clear]` (ausentes en silencio en hosts sin el registro `commands`).
- Seis claves `sediment` persistidas, todas neutras por defecto: `digestEnabled`, `digestProviderKind`, `digestChunkMaxTokens`, `digestConcurrency`, `digestCoverageMin`, `digestBudgetMs`.

### Notas

- Un resumen ensamblado devuelto queda deliberadamente SIN MARCAR (`llmStreamCall` ausente): el ensamblado puede haber hecho cero o varias llamadas al modelo.
- `/ctx-compact dry` realiza cero escrituras; `/ctx-compact now` salta la caché pero sigue copiando literalmente un checkpoint existente.

## 0.17.1 - 2026-12-01

- **Corrección de empaquetado**: 0.17.0 añadió `lib/**/*.css` a la lista blanca de `files`, violando la invariante de `scripts/verify-release.mjs` "selector must not rely on separately served CSS assets" (el CI falló exactamente en esa puerta) y enviando una hoja de estilos sin usar (los estilos ya están en línea en `lib/client.js`). La lista blanca se revierte — la superficie de publicación vuelve a 38 archivos / 13.7 MB.
- 0.17.0 permanece en npm (mismo comportamiento, un `style.css` inofensivo); está marcado con `npm deprecate` en favor de 0.17.1.

## 0.17.0 - 2026-12-01

Endurecimiento del turn-tail inmediatamente después de publicar 0.16.0: una reproducción con corpus real (`scripts/turntail-replay.mjs`) encontró cuatro defectos, y la puerta de disparo se quita del camino por defecto — los 450k pertenecen a la compactación global del HOST, no a la compresión del final por turno.

### Correcciones (encontradas con reproducción de corpus real)

- **Sin tarjeta en un modelo de razonamiento**: `hasRichSurfaceBlocks` trataba los bloques `reasoning`/`thinking` como contenido enriquecido (clase image), así que cada tarjeta fallaba abierto con `rich-blocks`. 521 de 577 mensajes assistant en una sesión local real llevan un bloque de razonamiento — la función no habría aterrizado ni una sola tarjeta ahí. El razonamiento ahora es un bloque NEUTRO (ni enriquecido, ni parte de la línea assistant de la tarjeta).
- **El host resuelve los rangos de reemplazo por posición**: los rangos de `surfaceOp.replace` se resuelven con `indexOf(start)..indexOf(end)`, y `sourceEventSeqs` debe citar CADA nodo de esa porción posicional. Un marcador de reemplazo hereda la posición de lo que reemplazó, así que la lista de nodos no es numéricamente ascendente; el span por rango numérico de antes se perdía los user/messages inyectados y los marcadores existentes, y el host rechazaba la tarjeta. El ejecutor ahora mantiene la tabla de posiciones de superficie posterior al plegado y publica tanto la tarjeta como cada muñón de ruido como una porción posicional.
- **A1b se envenenaba a sí mismo**: `isMidTurnForcedCompaction` contaba los eventos SIN etiqueta de turno como "eventos de este turno", así que el manifiesto `compaction/prune` escrito por el corte anterior era alcanzado por el marcador del turno siguiente; todos los turnos siguientes cedían y el ruido dejaba de plegarse. Ahora solo cuentan los eventos con `data.turn === turn`.

### Cambiado

- **Sin puerta por defecto**: la compresión del turn-tail corre en CADA `turn/end` sin importar el índice del turno ni el tamaño de la ventana de contexto (semántica corregida por el usuario el 2026-12-01; spec A4 actualizado). `floorFraction`/`floorCapTokens` pasan a ser un freno OPCIONAL (por defecto 0 = apagado); el desplazamiento del `intent-gate` de 0.45 → 0.8 se mantiene, acotando el coste del canal narrativo.
- **El piso de disparo era configuración muerta**: las dos claves se parseaban, se validaban por esquema y se documentaban, pero el ejecutor nunca las pasaba a la puerta. Un resolvedor (`resolveTurnTailFloor`) alimenta ahora tanto la puerta como el registro de decisión.

### Añadido

- `scripts/turntail-replay.mjs`: reproducción fuera de línea de registros de sesión reales (decodificación zstd de múltiples tramas + el propio `foldSurface` del host para verificar la superficie turno a turno) con tres invariantes (el span realmente sale de la superficie / límite de retención de ruido / líneas de error literales); cualquier violación sale con 1, y `--freeze` guarda una instantánea del corpus con un manifiesto sha256. Medido en una sesión real de 22 turnos: 20 tarjetas, 234.0k tokens ahorrados.
- Los registros de decisión ahora llevan `floor` / `liveTokens` / `contextWindow`, así que una fila `below-floor` nombra el número que la bloqueó.

## 0.16.0 - 2026-12-01

- feat(turn-tail): la compresión del turn-tail aterriza (plan turntail-fix). Nuevo `runtime/turn-tail/` (extracción del delta con las tres reglas de redundancia, preprocesamiento del ruido entre turnos, compresión por segmentos, ensamblado de la tarjeta, decisiones de puerta/modo, un ejecutor `planAndPublishTurnTail`) más `runtime/turntail-index.ts`. Cada `turn/end` reemplaza los eventos assistant/tool de ese turno por una sola `CCI turn 尾卡`: primero las líneas de error literales (familias `linePool` + códigos de salida distintos de cero), luego los segmentos de lectura/escritura/exec/assistant y después una nota al pie de redundancia. La publicación reutiliza la transacción probada de `compaction/prune` + `surfaceOp: replace` a través de los nuevos `publishTextOverSpan`/`publishNoiseStub`.
- feat(noise): los recordatorios del protocolo progress-union del pasado se pliegan como ruido en el mismo paso de preprocesamiento que las lecturas históricas (883 caracteres / ~347 tok cada uno; una sesión llegó a tener siete a la vez). El plegado corre en CADA `turn/end` sin importar la puerta de 450k ni los tres interruptores (spec B6), conserva el más reciente y deja los originales recuperables por seq. progress-union en sí queda intacto.
- feat(gate): `floor = min(0.8 × contextWindow, 450_000)`; una ventana desconocida falla cerrado; el crecimiento desde el último aterrizaje debe superar 50k. `INTENT_GATE_FLOOR_FRACTION` pasa de 0.45 → 0.8 con el mismo tope de 450k.
- feat(config): cinco nuevas claves `sediment` (`tailRoundsKept` 0-3 por defecto 0, `floorFraction` 0.8, `floorCapTokens` 450000, `noiseProgressNotice` true, `noiseKeepRecentNotices` 1), de parseo estricto.
- feat(observability): `GET /api|/endpoint/dsh-context-compression-improved/turn-tail?session=…` devuelve las decisiones recientes (incluidos los motivos de omisión), persistidas en `turntail-<session>.jsonl`.
- change(tail-trim): `landOldestTailTrimGroup` ahora corre solo cuando tail-trim es el modo SELECCIONADO, y `sedimentTurnEnd` ya no regresa de forma anticipada con `sediment.enabled === false` — el plegado de ruido debe seguir corriendo.

## 0.15.8 - 2026-11-25

- fix(ci): la puerta de lint vuelve a estar en verde, así que el flujo de trabajo de publicación por fin puede correr. Doce errores venían haciendo fallar `pnpm lint` desde 815b870 y bloqueaban `.github/workflows/release.yml` en su paso de puerta: dos en `client/settings-section.tsx` (un inicializador `= false` muerto y un `catch` vacío), tres imports sin usar en `src/pruner.ts` (`isInjectedMessage`, `effectiveMinReclaim`, `DisclosurePolicy`) y cinco casts `no-explicit-any` en `tests/runtime/source-kind-audit.spec.ts`. Ningún comportamiento cambió: la bandera `ok` ahora simplemente se declara sin inicializador (todas las rutas la asignan), el `catch` vacío lleva su motivo como comentario y la prueba lee el `message.source` ya tipado en lugar de descartar el tipo con un cast.
- fix(runtime): `registerCutsRoute` y `cut-index.ts` se cargan mediante imports estáticos en lugar de `require()`. El comentario que afirmaba una dependencia circular estaba obsoleto — `cut-index.ts` solo importa `node:fs` y `node:path` — y `writeFileSync` ahora viaja en la lista de imports `node:fs` existente en vez de cargarse perezosamente al truncar.
- feat(ci): se añade `scripts/release-notes.mjs` (el mismo generador sin dependencias que envían los repos estándar de un solo paquete). El paso ⑧ del flujo de publicación siempre lo había llamado, así que sin este archivo la primera publicación dirigida por el CI habría fallado después de la escritura en el registry. La prioridad de fuentes es `RELEASE-NOTES-v<ver>.md` > sección de `CHANGELOG.md` > mensaje del commit de la etiqueta, y se rechaza un cuerpo de menos de 80 caracteres o que coincida con un marcador de esqueleto.
- fix(ci): el flujo de publicación ahora empaqueta y publica desde `packages/selector`, no desde la raíz del repositorio. El manifiesto raíz lleva el mismo `name` — es la superficie de instalación por git, cuyo `dsh.bundle.patch` apunta a `packages/selector` — pero no tiene campo `files`, así que `npm publish` en la raíz habría enviado 349 archivos / 18 MB incluyendo `.agents/plans/` y `.github/`, y sin un `dsh.plugin.json` en el nivel raíz el plugin instalado no habría cargado. La superficie de publicación es `packages/selector` (38 archivos / 13.7 MB). La raíz queda deliberadamente non-private para que `dsh install https://github.com/...` siga funcionando.

## 0.15.7 - 2026-11-25

- fix(bundle): `registerCutsRoute` ahora lleva la guarda de rutas duplicadas (issue #11). `cordis.patch.yml` monta este paquete en dos filas, así que `apply()` corre dos veces contra un mismo `webServer`; el segundo montaje chocó en `/endpoint/dsh-context-compression-improved/cuts`, lanzó `webserver: duplicate exact route`, y el catch que relanza de `apply()` convirtió eso en una fila fallida, una instalación revertida y una tarjeta de ajustes de solo lectura. Las otras cinco familias de rutas ya llevaban `isDuplicateRouteError`; cuts era la única que no. La corrección copia a sus hermanas: una única guarda de registro, canal doble direct/inject, el duplicado tratado como éxito, disposición con `ctx.effect` y los fallos que no son duplicados degradados a warn, para que una ruta imposible de montar ya no se lleve por delante toda la fila.

## 0.12.1 - 2026-11-25

- feat(guide): la guía de inicio gana el paso 4 "Compresión y plegado por un punto de acceso local directo" (zh + en) — en el canal del estimador elegir "punto de acceso compatible con OpenAI en conexión directa" + dirección del punto de acceso (/v1) + modelo pequeño (este bloque solo lo ofrece el "modo heurístico de TokenPilot"); los dos niveles de puntos de acceso del plegado del turn-tail (nivel de alto rendimiento ≤2K / nivel estable 2~8K) van por `sediment.foldMode: direct` + `foldBaseUrl` / `foldStrata*` / `foldLocal35*`; si se queda en el "modelo del host", la compresión y el diálogo comparten provider/model y cada recorte por turno come tokens de la conversación. El texto de los 3 primeros pasos no se tocó literalmente.
- feat(guide): la entrada "Volver a ver la guía" se mueve del pie de la página de ajustes a debajo del título y la descripción, antes de los consejos, y pasa a renderizarse de forma constante (antes solo aparecía tras plegarla). La marca de omisión y la semántica del armazón en diez idiomas no cambian (`dsh.guide.context-compression.skipped`).

## 0.12.0 - 2026-11-24

- feat(guide): guía de primer uso (3 pasos) — enseñanza de tres pasos en la parte superior de la página de ajustes: nivel de compresión (equilibrado / ahorro / PTC; el esqueleto de código, la sedimentación del turn-tail y el resumen de intención al final del turno son interruptores ortogonales, solo el umbral de Auto Compact va ligado al nivel), estrategia de congelación de la primera ronda (la sesión se congela la primera vez que el runtime la observa; que la sesión actual no reaccione ≠ que fallara el guardado; la sedimentación retira los mensajes originales de la vista de conversación, recuperables por el número de serie dentro de la tarjeta) y lecturas del monitor (ahorro neto / ahorro bruto / ahorro negativo / tasa de aciertos de caché / estimación de coste en el panel flotante; "Estadísticas de ahorro (este proceso)" de la página de ajustes está vacío antes del primer recorte). En el pie hay una entrada constante para reabrirla.
- feat(guide): el armazón de la guía trae diez idiomas (zh·en·ja·ko·fr·de·it·ru·es·pt), toma las palabras según `<html lang>` y cae en en si no lo reconoce; el texto de los pasos es zh/en y los demás idiomas recaen en en sin dejar huecos. Tanto Skip como "Empezar a usar" escriben `dsh.guide.context-compression.skipped` — una vez vista ya no salta sola, y tras omitirla se puede reabrir desde el pie.
- El componente de guía `packages/selector/src/client/guide.tsx` es una copia generada de `mine-dsh-plugins/_tools/guide-kit/guide.tsx` (arriba lleva un banner de no editar a mano); nueve plugins propios comparten la misma interacción, y la inyección de estilos como el acceso al almacenamiento pasan todos por detección de capacidades + try/catch.
- Total: 899 pruebas / 899 aprobadas / 1 omitida.

## 0.11.4

- i18n: se añade el locale portugués (pt-BR) — diccionario en tiempo de ejecución (`Português (Brasil)` en la lista de idiomas del selector), metadatos de paquete `locale/*.json` para los diez idiomas, espejos de README/CHANGELOG y enlaces de navegación bidireccionales.

## 0.11.3

- Se corrige el ruido de avisos del registro multilingüe: `addLanguage`/`register` ahora omiten de forma benigna un registro duplicado (igual que media-lens).
- Se corrige un error de tipos en el servidor: `candidates[0]` era `string | undefined` bajo `noUncheckedIndexedAccess`, ahora es una tupla `as const`.

## 0.11.2

- Superficie de terminal (dsh-tui / panel de comandos de Desktop, mismo origen): superficie de solo lectura de los ajustes de compresión (status).

## 0.11.0 - 2026-11-07

- sediment: sedimentación del turn-tail (APAGADA por defecto, puerta `sediment.enabled`) — reemplazo atómico del turno completo con tres guardas (solo reason=completed / niveles por calidad del resumen: closing ≥ floor → closing, si no fold-model, si no solo-mecánico / la ronda del final siempre se conserva), pool de protección a nivel de línea (signals.ts, 0.4% de tamaño para un 100% de recuperación de líneas de error), línea de máscara para lecturas grandes y escrituras de archivo (manifiesto primero, columna de esqueleto), guarda del coste de reescritura (ahorrado ≥ reescritura del final × ratio; defensa comunitaria contra el reproceso 1:15), prueba de acortamiento antes de cada publicación y `publishSettledCard()` que reutiliza la superficie de publicación de tail-trim con puerta de generación. Cortocircuito de envejecimiento consciente de PTC (ejecutor omnibus registrado + ninguna familia de escritura directa observada ⇒ se desactiva el envejecimiento de "superseded" basado en reglas, solo mientras sediment está activado) y un bucle de retroalimentación negativa K=5 que aprieta al modo conservador (guarda de reescritura ≥5x, cortes solo de grande y fresco). Canal de plegado (fold-router.ts): puntos de acceso LAN por niveles ≤2K→strata 8s / 2–8K→local-35 12–15s / >8K rechazado, profundidad de cola 1, reintentos 0, max_tokens 400; la línea de observabilidad `context-compression sediment fold (…): tier=… ok=… latencyMs=…` la consume scripts/sediment-latency-report.mjs (p50/p95/p99). El aterrizaje queda fijado contra el sobre de eventos durable real (tests/runtime/sediment-real-shapes.spec.ts).
- shallow: primitivas de par mejorar-descartar — `type(path)` selector de muestra de cabecera O(1) (≤2KB, clasificación en cinco formas), `skeleton` con checkpoint dividido (ruta/cobertura/ref/huella de estructura, nunca descartable) + cuerpo, `discard(ref)` con guarda de cobertura asimétrica por dirección (leído por completo ⊇ cobertura del skeleton ⇒ rechazar), pie de par hermano en lecturas completas, recuperar-como-deshacer; los descartes iniciados por el modelo se apuntan por separado (`component: shallow-discard`) para que el bucle de retroalimentación nunca los cuente mal.
- ui: fila de ajustes (la misma sección que codeSkeleton, nueve locales), bloque de sedimentación del monitor (cortes / motivo conservador), texto de revelación del panel para la retirada visible en la superficie; plantilla de parche de preset docente en docs/shallow-teaching-preset-template.md (a nivel de preset, cero inyección para presets no PTC).
- gates: los engines/peers raíz migran a forma de rango (`>=0.1.1-rc.2 <0.3.0`) con una comprobación de forma de rango en verify-release; la spec package-contract tiene una única fuente en scripts/hosts.mjs; el host 0.2.1-rc.5 acepta los engines de rango en una instalación real donde se omiten más de 15 plugins con forma de enumerado.

## 0.10.2 - 2026-10-28

- fab: la persistencia de la posición de la bola flotante del monitor pasa a fracción del viewport ({fx,fy}, 4 decimales) — promesa de seguir la esquina al reiniciar/maximizar/cambiar resolución, sustituyendo el modelo de píxel absoluto que solo *parecía* bien porque el recorte al redimensionar lo mantenía en pantalla. Los archivos heredados {x,y} se normalizan al cargar (cero migración). El módulo puro de layout `src/client/fab-pos.ts` es idéntico byte a byte al de dsh-browser-cdp (disciplina de sincronización en ambos lados); lo fijan fab-pos.client.spec.ts (6) + las specs de posición de monitor-fab reescritas (persistir fracción / normalizar legado / volver a derivar al redimensionar).

## 0.10.0 - 2026-10-24

- hosts: adendo de enumerados a nivel de declaración para 0.2.1-rc.3 (18 rc; cero diferencias en el plano de contrato según el análisis de fuentes del host) — enviado junto con la función de estadísticas de más abajo.

- stats: panel por sesión y persistencia — tres niveles de medición del ahorro (instrumento de existencias / acumulado integrado sobre N call / estimación de ahorro ponderada por caché) a SQLite (`~/.dsh/storages/dsh-context-compression/stats.sqlite`, doble controlador: better-sqlite3 opcional → `node:sqlite`, degradación visible si falta); las claims entran de forma idempotente con la clave primaria compuesta (session_id, seq absoluto, kind, component, basis) (aserción de defensa por las dos lecciones de BC #2671), el texto original y el texto libre nunca van a la base; corregida la contabilidad del rescate (el offset se ajusta a la superficie superviviente, la misma basis que se vuelve negativa se pliega como a−(b+R) con suelo −b, la expulsión del búfer circular protege las entradas largas); relleno hacia atrás del comportamiento de las jsonl de sesiones antiguas (primero la superficie del servicio sessionQuery + respaldo de decodificación de generación de solo lectura, planificación por trozos, umbral idempotente, nunca escribe archivos de sesión); nuevo punto de acceso paginado del panel `GET /savings/sessions` (los contratos de /savings y /monitor siguen congelados); comandos de control en tiempo real del panel `/ccip` (rows/mode/session/flush/backfill, la inyección de commands opcional es segura en las seis líneas); nuevas claves del panel en 9 idiomas y sustitución del texto "se pone a cero al reiniciar"; saneamiento del errorMessage de auditoría a primera línea + truncamiento (el texto libre no entra en la superficie persistente).

## 0.9.0 - 2026-10-08

### Añadido

- **Una versión para todas las líneas de Harness**: 0.9.0 es una única versión que atiende
  los 15 rc desde 0.1.0-rc.2 hasta 0.2.0-rc.2 (seis líneas de host). El esquema de
  dist-tag por línea se retira — tras publicar, `latest`, `dsh-0.1.2`, `dsh-0.1.5`,
  `dsh-0.1.7` y `dsh-0.2.0` apuntarán todos a 0.9.0.
- **Cinturón de ajustes de tres generaciones**: al arrancar, el plugin detecta qué cara de
  ajustes expone el host — el servicio heredado `settings.register` (0.1.0-0.1.5) o la
  configuración volátil gestionada por el loader + `configForms` (0.1.7+/0.2.0) — y arma
  solo la superficie cliente correspondiente (`settings.section` vs `configForms`), más la
  tarjeta `plugins.bundle.config` en 0.1.7+.
- **Puente de ajustes**: en líneas heredadas las herramientas leen y escriben a través de
  un namespace de ajustes escribible por arriendo (resultados de herramienta envueltos); en
  líneas modernas leen el documento configForms directamente y las escrituras del puente
  devuelven 409 por diseño.
- La tarjeta `plugins.bundle.config` renderiza el componente completo de ajustes mediante un
  `useCompression` construido por clausura (la cadena de detalle de paquete no tiene
  hookContext, así que la inyección de hooks a nivel de entry no está disponible allí).

### Corregido

- La sonda de generación ya no guarda en caché una respuesta provisional en tiempo de wire:
  la ausencia del servicio de ajustes durante la composición de filas (antes de que existan
  los servicios del host) se re-resuelve cuando el servicio se inyecta realmente — el brazo
  de arriendo heredado estaba muerto en 0.1.0.
- El validador de tail-trim compara el source kind del reemplazo contra el escritor gateado
  por generación en lugar de un id de plugin codificado, así ya no rechaza su propia salida
  heredada envuelta.
- El brazo cliente configForms resuelve el servicio desde la propiedad `.configForms` del
  Context propietario inyectado; usar el Context crudo como handle hacía que `get()`
  devolviera `undefined` y el límite de slot del host abdicara la sección de ajustes en una
  celda muerta en 0.1.7.

### Cambiado

- Todos los rangos peer `@deepseek-ai/dsh-*` y `engines.dsh` enumeran explícitamente los
  15 rc, de modo que ninguna compuerta engine/peer bloquea la instalación en línea alguna.


## 0.8.0-beta.1 - 2026-09-30

### Cambiado

- Línea de compatibilidad con Harness 0.2.0: los 23 rangos de peers `@deepseek-ai/dsh-*` pasan a
  `>=0.2.0-rc.1 <0.2.1-0`, y `engines.dsh` sigue en los tres manifiestos (raíz, paquete selector
  y manifiesto del plugin). `publishConfig.tag` pasa a ser `dsh-0.2.0`; la línea 0.1.7 sigue
  atendida desde `dsh-0.1.7` (ahora `0.7.0-beta.1`), y las líneas 0.1.5/0.1.2 desde sus propios
  dist-tag.
- 39 de los 41 overrides fijados y 46 de las 48 dev-dependencies pasan a `0.2.0-rc.1`;
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) y `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`) conservan sus fijaciones — ninguno de los dos paquetes tiene una versión en la
  línea 0.2.0.
- Puertas de publicación reorientadas: la fijación de harness del e2e de instalación empaquetada
  ahora clona el árbol oficial `dsh-v0.2.0-rc.1` (`4878cdab`), y la prueba de contrato de los
  artefactos construidos aserta el slot de cliente `configForms` (renombrado desde
  `settingsScope` en la línea 0.1.7).

## 0.6.5 - 2026-09-29

### Corregido

- Alineación de dev-dependencies con la línea Harness 0.1.7: 46 de las 48 dev-dependencies
  `@deepseek-ai/dsh-*` pasan de la fijación precisa `0.1.5-rc.2` a la fijación precisa
  `0.1.7-rc.2`, y `pnpm-lock.yaml` se regeneró desde un árbol limpio. Typecheck, build, test,
  lint y `verify:release` se ejecutan ahora contra la base real 0.1.7-rc.2 en lugar de validar
  las adaptaciones 0.1.7 con entradas 0.1.5 (un verde falso). Dos paquetes no tienen ninguna
  versión en la línea 0.1.7 y conservan sus valores fijados en la instalación:
  `@deepseek-ai/dsh-agent-presets` (`0.1.6-alpha.2`) y `@deepseek-ai/dsh-code-runtime`
  (`0.1.5-rc.3`). `react-dom` obtiene una dev-dependency explícita `^18.2.0` para que una
  resolución fresca no pueda emparejar React-DOM 19 con React 18 en las suites de pruebas.
- La costura de ajustes del host de pruebas se reconstruyó contra el host real 0.1.7:
  `SettingsProvider` ya no existe en `@deepseek-ai/dsh-settings` (sustituido por los
  `SettingsForms` declarativos), mientras que el plugin conserva la lectura heredada
  `ctx.settings.get(ns)` como alternativa a la forma del host. Las especificaciones montan ahora
  una copia vendored del proveedor 0.1.5-rc.2 (`tests/helpers/legacy-settings/`) para ejercitar
  exactamente esa alternativa, y el registrador de namespaces heredados estrecha el servicio en
  la costura. La prueba en vivo del harness de DeepSeek registra el proveedor a través de la
  costura del adaptador 0.1.7 en lugar del plugin autocontenido `llm-deepseek` eliminado.
- Adaptaciones de pruebas reveladas por la base real: las fixtures del motor de compactación
  pasan `headroomTokens: 0` (0.1.7-rc.2 define por omisión un margen de compactación de 65536
  tokens, que se traga las ventanas de sonda de 1k tokens de las fixtures), y la aserción de
  activos de resultados de herramientas sigue la forma de mensaje de primera clase
  `role: 'tool'` (sin bloque de contenido `tool-result` envolvente).
- Puertas de publicación refijadas a la versión oficial 0.1.7: `verify-release.mjs` y el e2e
  empaquetado asertan ahora peers del selector `>=0.1.7-rc.1 <0.2.0-0`, y el clon oficial del
  harness del e2e empaquetado aserta el tag `dsh-v0.1.7-rc.2` (commit `477b4f42`, árbol
  `e3e63253`).
- `packages/selector/dsh.plugin.json` ahora lleva la versión de publicación (0.6.5; cada 0.6.x
  anterior la enviaba congelada en 0.1.0) y declara el rango honesto del motor
  `>=0.1.7-rc.1 <0.2.0-0`.
- La deuda de lint de las adaptaciones manuales de 0.6.3 está saldada: imports/locales sin uso
  eliminados en `src/index.ts`, `src/client/index.ts`, `src/pruner.ts` y tres especificaciones
  de host; el barrido de restos de staging de la generación vigente ahora se acota al almacén de
  la propia especificación para que una especificación que publique en paralelo no pueda
  hacerlo fallar.

## 0.6.4 - 2026-09-26

### Corregido

- El vinculador de locale del cliente es eager: cambiar la locale del host ahora vuelve a
  renderizar la interfaz de ajustes de compresión sin un remount.
- Publicada desde un stash y nunca confirmada en ninguna rama (el árbol de trabajo que la
  publicó se perdió); compat/0.1.7 restauró el contenido exacto en 0.6.5 y lo verificó byte a
  byte contra el tarball del registro antes de continuar.

## 0.5.4 - 2026-09-20

### Corregido

- La superficie de instalación declara `@deepseek-ai/schemastery` como dependencia de ejecución.
  El runtime empaquetado la importa incondicionalmente (`import z from '@deepseek-ai/schemastery'`
  en `packages/selector/lib/index.js`, `lib/pruner.js` y `lib/advisor-state.js`), pero 0.5.3 no
  la declaraba en ningún lugar que lea una instalación consumidora: el manifiesto raíz enviado
  solo listaba `@huggingface/tokenizers` y `js-yaml`, y `packages/selector/package.json` la
  declaraba como peer, algo que ningún gestor de paquetes consulta para un paquete anidado que
  instala. La resolución dependía, por tanto, de que un paquete instalado sin relación alguna
  izara `@deepseek-ai/schemastery` al perfil. En una instalación limpia, la importación caía al
  fallback de módulos compartidos de la instalación de Harness en `$DSH_HOME/profiles/node_modules`;
  cuando ese fallback no contenía ningún paquete construido, cada entrada del plugin fallaba al
  cargarse y el host arrancaba sin la capa Bundle. Ambos manifiestos fijan ahora `3.18.2`, la
  versión contra la que esta publicación se construye y prueba, y el paquete selector ya no
  reclama una obligación de peer que no tiene.

### Añadido

- `verify:release` deriva las dependencias de la superficie de instalación de los
  especificadores desnudos que importan los archivos del runtime empaquetado, en lugar de
  nombrar a mano `@huggingface/tokenizers` y `js-yaml`. Qué paquetes viajan con el plugin y
  cuáles aporta la instalación de Harness es una lista revisada, y una importación cuyo
  proveedor no esté en ningún manifiesto hace fallar la puerta con el nombre faltante. La
  puerta se añadió como control negativo contra los manifiestos sin corregir, donde fallaba en
  `@deepseek-ai/schemastery`.

## 0.5.3 - 2026-09-20

### Corregido

- El parche del Bundle ya no establece la bandera retirada de la ruta de revisión.
  `reviewQueueRoute` se eliminó del esquema Config del plugin cuando se retiró la puerta de
  revisión, pero permaneció en `packages/selector/cordis.patch.yml`, donde anunciaba una ruta
  que nunca puede registrarse. Los hosts toleran hoy la clave desconocida (el plugin carga y
  sirve — verificado en un host en vivo), de modo que es un defecto de configuración obsoleta y
  no una rotura, pero rompería en cualquier host que valide estrictamente la configuración de
  los plugins.
- Los artefactos generados están fijados a LF (`packages/selector/lib/** text eol=lf`). Con
  `core.autocrlf=true`, cada checkout reescribía los `lib/**` confirmados a CRLF, de modo que
  cualquier cambio de rama o merge dejaba todo el directorio de artefactos marcado como
  modificado solo por diferencias de EOL. Nunca se confirmó nada desde ese estado, pero hacía
  que cada árbol pareciera sucio y podía ocultar un cambio real de un artefacto.

### Añadido

- Un fijado de contrato de control negativo sobre el parche del Bundle: falla cuando una clave
  de configuración retirada está establecida en el parche (asertado en las líneas que
  establecen claves, de modo que el comentario explicativo aún pueda nombrar la clave), y
  exige que la bandera viva `estimatorCatalogRoute` siga cableada.

### Pruebas

- El contrato del asiento de cliente también fija la degradación en hosts más antiguos: un host
  que no declara el asiento rechaza el registro en el límite del slot, y `apply()` debe
  tragárselo y avisar en lugar de arrastrar consigo todas las entradas de ajustes.

## 0.5.2 - 2026-09-20

### Cambiado

- El conducto de revisión con puerta humana (beta) queda **retirado**. Su semántica se
  sustituye por el consejo: el modelo de beneficio sigue tasando cada pasada como UNA mutación
  fusionada, pero la banda que calcula (`profitable` / `high-impact` / `slow-payback` /
  `unpriceable` / `not-worth-it`) se publica ahora como registro de auditoría `reduction-advice`
  y se instantanea en la ruta del informe del asesor — nunca retiene, retrasa ni reescribe una
  reducción. La puerta contradecía el propio requisito de la función (una reducción jamás debe
  bloquear el procesamiento automático) y, con los valores enviados (`reviewMode` activado más
  un umbral high-impact de 4 000 tokens frente a un disparador fresh de 8 192 tokens), desviaba
  el 100 % de un lote fresh hacia la revisión humana, dejando el camino automático apagado en
  la práctica para quien lo hubiera activado. Los umbrales del consejo son ahora constantes de
  módulo (α `0.1`, high-impact `4 000` tokens): nada actúa sobre ellos, así que ya no son
  ajustes.
- Retirados con la puerta: la cola de revisión y su adaptador `storageDomain`, el registro a
  nivel de proceso, las rutas HTTP `review-queue` / `review-decide` y la bandera de
  despliegue `reviewQueueRoute`, el panel de cliente `shell.overlay`, las claves de ajustes
  `reviewMode` / `reviewTimeoutTurns` / `cacheHitDiscountAlpha` / `reviewHighImpactTokens`,
  y el tipo de auditoría `review-outcome`. Las cuatro claves de ajustes siguen siendo ACEPTADAS
  e IGNORADAS por ambos decodificadores — un documento existente (el vivo lleva
  `reviewMode: false`) sigue cargándose y sigue renderizando su tarjeta de ajustes — y nunca
  alcanzan la política resuelta. La ruta de solo lectura `GET .../advisor-report` sirve además
  `lastAdvice`.

### Añadido

- Fijados de regresión para el retiro: una especificación de integración de host conduce
  exactamente los ajustes que antes desviaban todo (`reviewMode: true`,
  `reviewHighImpactTokens: 1`) y aserta que el lote fresh ATERRIZA, descrito por un registro de
  consejo `high-impact`; una especificación de contrato de desuso fija accept-and-ignore para
  las claves retiradas tanto en el analizador del runtime como en el decodificador del
  navegador.

### Reversión

- Reinstale la última versión que aún envía la puerta: `npm dist-tag add
  dsh-context-compression-improved@0.5.1 dsh-0.1.5 --registry https://registry.npmjs.org/`
  y luego `dsh plugin --profile web add dsh-context-compression-improved@0.5.1`.

## 0.5.1 - 2026-09-20

### Corregido

- La composición concurrente del overlay de preset de una misma identidad ya no falla en
  Windows. La publicación ahora se serializa por ruta de destino, y cuando el renombrado
  atómico aún pierde la carrera, se confirma que el destino ya lleva la clave permanente
  `{mtimeMs, size}` del archivo de staging antes de que la publicación informe de éxito.
  Windows `MoveFileEx` informa de esa carrera perdida como `EPERM`/`EBUSY`, donde el `rename`
  de POSIX simplemente reemplaza el destino, lo que hacía que `standingKeyFor()` lanzara durante
  el arranque concurrente de sesiones. Un destino que no coincida sigue fallando ruidosamente,
  de modo que una generación reutilizada en silencio sigue prohibida.
- Reparaciones de puertas de publicación y de pruebas que ocultaban esto y otras puertas rojas
  preexistentes: identificadores obsoletos y una razón de auditoría retirada en los smokes
  empaquetados, una expectativa de client-inject obsoleta y trampas de spawn solo de Windows
  (`git` y los scripts `node -e` multilínea se enrutaban por `cmd.exe`, que reescribía sus
  argumentos).

## 0.5.0 - 2026-09-20

### Añadido

- Asesor de relevancia consultivo (solo estadísticas y sugerencias, desactivado por omisión):
  en cada frontera de turno, una pasada fire-and-forget resume la semántica de la tarea de cola
  de la sesión a partir del evento `todo/write` más reciente (con alternativa en el texto de
  usuario reciente), puntúa incrementalmente los candidatos históricos de resultados de
  herramientas por relevancia de contenido y comentarios frente a la tarea actual, y calcula
  una cifra de decaimiento de prefijo (media de relevancia ponderada por la presión de
  caracteres). Los segmentos antiguos de baja relevancia se marcan `recertified` como
  sugerencias para futuras decisiones de agresividad del historial — nada los consume en esta
  ronda, y la salida del asesor nunca puede suprimir, retrasar ni reescribir una reducción que
  vaya a aplicarse (fijado por una prueba de invariante dedicada). Configuración mediante las
  claves de ajustes `presetOptions.advisor*` (`advisorMode` `''|'host'|'direct'`, por omisión
  `''`; el canal directo reutiliza el endpoint del estimador; `SideChannel` ganó un parámetro
  opcional de overrides para que el transporte del estimador se comparta sin compartir su
  configuración). Observabilidad: nuevos registros de auditoría `advisor-outcome` (sin
  contenido, uno por fase: summary / scoring / decay) y una ruta HTTP de solo lectura
  `GET .../advisor-report?sessionId=` (bandera de despliegue opcional `advisorReportRoute`, al
  molde de las rutas de revisión). La interfaz de cliente está deliberadamente ausente en esta
  ronda.

## 0.4.0 - 2026-09-20

### Corregido

- El plugin ya no depende del id del modelo enrutado: cada puerta de planificación decide ahora
  sobre la base de caracteres (puntos de código Unicode vía `characterPressure` /
  `pressureCost`) en lugar de recuentos exactos del tokenizer, de modo que una ruta sin
  tokenizer incluido (el `deepseek-flash` en vivo) vuelve a aterrizar reescrituras en lugar de
  saltárselas en silencio. Los umbrales de tokens conservan nombres y valores (convertidos con
  la convención documentada de 4.0 chars/token, la base del perfil congelada intacta); las
  cifras de tokens se vuelven telemetría, etiquetadas honestamente por el nuevo campo
  `measurementBasis` en los registros de auditoría de reescritura (`exact-tokenizer` frente a
  `characters`, con `tokenizerId: 'characters'` / `tokenizerRevision: 'chars-per-token-4.0'`
  cuando se deriva). Reversión: `git revert 7a1972a` restaura las puertas de tokenizer exacto
  como una sola unidad; confirme primero que ningún cambio posterior reintrodujo una división
  por id de modelo que dependa de este commit.

### Añadido

- Tasación del beneficio a nivel de lote (R1): una pasada de revisión se tasa como UNA mutación
  fusionada — la penalidad de rellenar el KV-cache de cola se paga una vez por lote en lugar de
  por candidato, de modo que lotes reales (5×50k con una cola de 64k) alcanzan la banda
  automática en lugar de caerse todos.
- Mapeo de líneas de eventos originales (R9a): la normalización terminal devuelve líneas
  plegadas que llevan cada una su número de línea del evento original en base 1; `retrieve`
  lee los eventos crudos, así que los rangos impresos se resuelven en las líneas correctas.
- Esqueleto de documentos y conservación universal de la prosa (R8/R8b): los documentos
  estructurados conservan encabezados, primeras/últimas líneas de sección, inicios de listas y
  cabeceras de tablas; cualquier otro texto que no sea código conserva cabeza Y cola con un
  marcador de rango de líneas R9 (la prosa antes se truncaba solo por la cabeza).
- Plegado de búsqueda de dos niveles (R10, corrige D8): un localizador L1 sin pérdida por
  archivo más una cuota de contenido L2 de llenado de agua.
- Plegado de frecuencia no adyacente (R11): las repeticiones exactas separadas (hasta el 8,37 %
  de los resultados grandes) se pliegan a la primera ocurrencia más un marcador contado.
- Marcadores de posición de cadenas largas (R12): los blobs base64/hex/UUID se convierten en
  resúmenes de longitud con un prefijo de reconocimiento de 16 caracteres.
- Reducción HTML en dos etapas (R13, corrige D9): `html-slim` y luego `html-skeleton`,
  alineados por líneas para que los números de línea originales sobrevivan.
- Anclajes R9b: las máscaras contiguas citan rangos de líneas originales, las máscaras
  dispersas informan `lines 1-N scanned, K kept`, y cada pista de retrieve lleva un
  `{"ref":…,"start_line":N,"max_lines":80}` pegable.
- Censo de documentos: los resúmenes de documentos omitidos listan encabezados de sección en
  lugar de un constante histograma `0 error, 0 warn, N info`.

## 0.3.1 - 2026-09-18

### Cambiado

- El paquete de runtime se fusiona en el paquete selector: una instalación trae toda la pila,
  la raíz del repositorio es la superficie de instalación (`name`, `main`, `types`, `exports`
  con `./pruner` y `./invariant`, `dependencies`, `dsh`), y la cadena de herramientas, los
  scripts y la CI se barrieron hacia el paquete único. El registro verificado del catálogo del
  estimador (doble prefijo, activación de dos canales custodiada, resolución del servicio por
  petición, líneas de ciclo de vida visibles) se repitió en esta línea con una guarda del lado
  del host; el esquema de ajustes que `ab2175a` había degradado a `z.any()` queda restaurado,
  de modo que los valores Custom por omisión del día a día se vuelven a publicar.
- Adaptación al DeepSeek Harness oficial `v0.1.5-rc.2` en esta rama. Todas las dev-dependencies
  `@deepseek-ai/dsh-*` y el conjunto de hosts e2e fijado pasan de `0.1.1-rc.2` a `0.1.5-rc.2`
  (cordis `4.0.2`, schemastery `3.18.2`), incluidos los nuevos paquetes divididos
  (`dsh-session-projection`, `dsh-session-persistence`, `dsh-atomic-write`, `dsh-home-paths`,
  `dsh-sandbox` y relacionados) y la pila de cliente `dsh-client-store`.
- Las operaciones de reemplazo de superficie usan ahora la forma v3 `startSeq`/`endSeq` con
  valores `SessionSeq` marcados; los manifiestos `compaction/prune` conservan los campos
  duraderos `start`/`end`. Los eventos se resuelven desde los nodos de superficie mediante
  búsqueda por seq en lugar de indexación de arreglos.
- El bundle de cliente ya no importa el eliminado `@deepseek-ai/dsh-client-runtime`: los tipos
  de ajustes vienen ahora de `@deepseek-ai/dsh-client-ui-settings` y las fusiones de hooks de
  sesión de `@deepseek-ai/dsh-client-ui-session`. `engines.dsh >=0.1.5-alpha.1 <0.2.0-0` se
  declara en ambos manifiestos de paquetes y en `dsh.plugin.json`.
- Harness 0.1.5 ya no expone al navegador el `agentPreset` de la sesión, de modo que el cliente
  ya no puede detectar sesiones solo-Minimal; el selector sigue siendo seleccionable y el viejo
  banner de indisponibilidad es inalcanzable.
- Baterías de pruebas actualizadas a la semántica de 0.1.5: los arranques de plugins cordis
  requieren `.await()`, el Token Meter requiere un `SessionProjectionRegistry` montado, los
  eventos de asistente llevan `stream: []`, y los namespaces de ajustes son cadenas simples.

### Corregido

- La tarjeta del estimador ya no exige una clave API en el canal de host del Harness. Elegir el
  canal de host muestra los desplegables en vivo de proveedor/modelo, nombra la ruta que
  realmente correría (override explícito, si no el predeterminado de la sesión), y no renderiza
  ni un campo de clave ni una segunda entrada manual de modelo: la URL base, el campo de texto
  del modelo y la clave de solo escritura pertenecen únicamente al canal de endpoint directo.
- Las escrituras de `presetOptions` se dirigen por ruta. Escribir la sección entera la
  reemplazaba, de modo que tocar un segundo campo del estimador (un proveedor, un modelo, un
  endpoint) borraba `estimatorMode` y cada override vecino — apagando en silencio el estimador
  mientras el panel informaba de un guardado exitoso. Ahora cada campo escribe solo sí mismo,
  `undefined` borra exactamente el campo que nombra, y la lectura de confirmación valida el
  mismo conjunto de campos en lugar del modo solamente.
- Nueva cobertura: `packages/selector/tests/preset-options-write.client.spec.ts` (escrituras
  acotadas por ruta, conservación de vecinos, borrados explícitos, parches sin efecto, informe
  de escrituras sin confirmar) y `packages/selector/tests/estimator-channel.client.spec.tsx`
  (campos por canal, desplegables del catálogo, alternativa manual).


### Añadido

- Nuevo perfil `tokenpilot-inspired`: una matriz de capacidades inspirada en el artículo de
  TokenPilot superpuesta a los umbrales Balanced, seleccionable explícitamente desde la
  interfaz de ajustes; cada perfil preexistente conserva una política resuelta idéntica byte a
  byte (impuesta por una prueba golden con base capturada).
- Deduplicación idéntica byte a byte de resultados de herramientas repetidos: un duplicado
  excesivo se reemplaza por un puntero al evento original de solo adición de la primera
  ocurrencia (`dedupe-pointer`), con un índice SHA-256 por sesión (desalojo por orden de
  inserción de 2 048 entradas, metadatos solo hash+seq).
- Guardia de ahorro neto nulo: los reemplazos cuyo texto no es más pequeño que el original se
  rechazan incluso cuando el tokenizer exacto informa de un ahorro de tokens.
- Exención de recuperación: la salida de las herramientas de recuperación queda exenta de forma
  permanente de cada pasada de reducción mediante un conjunto unificado de exenciones por
  sesión, evitando la oscilación comprimir-restaurar.
- Localizador de resumen de Auto Compact: tras `compaction/end`, el punto de control del resumen
  aterrizado gana un bloque Exact Sources (rango de seq ensombrecido, archivos de derrame,
  archivos tocados) para que los detalles resumidos sigan siendo recuperables; se salta si no
  localizaría nada concreto.
- Semántica del estado de lectura: una lectura histórica cuyo archivo mutó después queda
  `superseded` y toma el pequeño marcador del resultado entero; un agrupamiento opcional de
  error/warn/info de las líneas omitidas se añade a los marcadores históricos.
- Estimador opcional de utilidad residual (tres canales: off / modelo de host del Harness /
  endpoint directo compatible con OpenAI) con backoff exponencial por sesión, tiempo límite
  estricto, veredictos consultivos que consume la siguiente pasada de presión, y auditorías
  `estimator-outcome` solo numéricas. La tarjeta del estimador aparece solo mientras el nuevo
  perfil está seleccionado; la clave API es de solo escritura en los ajustes y nunca entra en
  la política congelada, las auditorías ni los registros.
- Nuevos registros de auditoría: `summary-locator` y `estimator-outcome`; el registro de
  reescritura cubre la deduplicación mediante el reductor `dedupe-pointer`. Las listas
  permitidas de campos de auditoría no cambian.
- Textos en chino simplificado e inglés para el nuevo perfil y la tarjeta del estimador;
  cobertura unitaria y golden bajo `packages/runtime/tests/tokenpilot/`.

- Puerta ortogonal de compresión de esqueletos de código (`codeSkeleton.enabled`, desactivada
  por omisión): la primera exposición de un resultado de herramienta de código fuente fresco
  excesivamente grande puede conservar un esqueleto de imports y declaraciones con cuerpos
  elididos y líneas de error preservadas, retrocediendo al recorte de cabeza original. La
  puerta es independiente de cada perfil y está supeditada a la medición con tokenizer exacto.
- Interruptor en la interfaz de ajustes para la puerta, en la sección de ajustes del selector,
  con textos en chino simplificado e inglés.
- Paridad de decodificación navegador/runtime para la nueva sección, pruebas de contrato de
  confirmación al escribir para `saveCodeSkeleton`, y una extensión de la matriz de paridad del
  documento completo.

### Cambiado

- Se añadió una base de configuración plana de ESLint (`pnpm lint`, impuesta en la CI) y un
  bucle TDD `pnpm test:watch`; se eliminaron imports muertos y se endurecieron dos rutas de
  error reveladas por la base de lint.
- Este repositorio se mantiene ahora como un fork mejorado de
  `WilliamShi666/dsh-context-compression-selector`; la documentación se envía en inglés, chino
  simplificado, japonés y coreano.

## 0.1.0 - 2026-09-03

### Añadido

- Versión estable de la integración del tokenizer DeepSeek V4 Flash Vision para
  `deepseek-v4-flash-vision-exp`, incluidos el recuento exacto de texto y estimaciones
  acotadas de tokens de imagen.
- Umbral de Auto Compact configurable por el usuario y dirigido por el modelo en la sección de
  ajustes del selector.
- Vinculación del umbral de Auto Compact con las marcas de agua de History / micro-compact de
  cada perfil estándar y los parámetros de compresión relacionados.

### Cambiado

- El editor del umbral usa ahora una única entrada numérica directa; el deslizador y los
  botones fijos de valores rápidos se eliminaron.
- El acceso a los eventos de sesión del runtime admite tanto el accessor `events` establecido
  del Harness como la más reciente API pública `snapshotEvents()`.

## 0.1.0-beta.4 - 2026-09-02

### Corregido

- Soporte de la API pública oficial `dsh-v0.1.2-alpha.5` de DeepSeek Harness manteniendo la
  compatibilidad con el rango de peers `0.1.1-rc.2` existente. El plugin posee ahora los dos
  pequeños ayudantes de valores inmutables que el Harness más reciente ya no exporta, y usa el
  mismo literal de namespace público `context-compression` que aceptan ambas implementaciones
  de Settings. No se modifica ningún código del núcleo del Harness.

## 0.1.0-beta.3 - 2026-09-01

### Alcance

Esta es una publicación por etapas. Se entregan el recuento exacto de tokens de **clase texto**
para `deepseek-v4-flash-vision-exp`, las estimaciones acotadas de mejor esfuerzo de **imágenes
de clase visión**, y el trabajo de umbral/interfaz/auditoría de Auto Compact. La medición exacta
de imágenes sigue **BLOQUEADA EN EL ORIGEN**: la costura de medición actual no expone ni las
dimensiones proyectadas de las imágenes de la petición del adaptador ni la posición
serializada absoluta, de modo que las estimaciones no pueden promoverse a `exact-tokenizer`.

### Añadido

- Soporte de DeepSeek V4 Flash Vision para `deepseek-v4-flash-vision-exp` mediante un tokenizer
  oficial empaquetado por separado, fijado a la revisión
  `6821d6ad3681a4b137b066b76094fa82ebd0a380` de `deepseek-ai/DeepSeek-V4-Flash-Vision-Exp`.
  Texto, reasoning, argumentos de llamadas a herramientas y resultados de herramientas de puro
  texto se cuentan exactamente; los candidatos de resultados de herramientas con imágenes
  siguen en fail-open.
- La aritmética de tokens de imágenes de visión se portó línea por línea desde el
  `inference/image_processor.py` oficial (tamaño de parche 14, submuestreo 3, techo de 384
  tokens, min pixels 147456, fijación de proporción 8:1 y relleno de alineación dependiente de
  la posición), validada contra fixtures golden generadas ejecutando la implementación Python
  oficial. Las dimensiones intrínsecas válidas producen ahora `tokenizer-estimate` en el punto
  medio de los cuatro residuos de alineación con un límite superior de 384 tokens por imagen;
  las dimensiones mal formadas o no evaluables usan una alternativa documentada de 256 tokens.
  Las superficies mixtas de texto/imagen agregan el texto exacto y las imágenes estimadas sin
  promoverlas a exactas.
- Ajuste `autoCompact.thresholdPercent` (por omisión 80, entero 50–90, paso 1) con un único
  contrato de validación compartido entre la interfaz de ajustes, el esquema persistido y el
  resolvedor del runtime. El editor vive dentro de la sección de ajustes del selector
  context-compression.
- Enlace de History de los perfiles estándar con la marca de agua de Auto Compact:
  `A = floor(C × a)` reescala el disparador de History, la recuperación mínima y la cola de
  tokens recientes; `D = floor(A × 0.875)` sustituye a la razón fija de presión de capacidad
  0.7 como puerta de última oportunidad del micro-compact; un lote debe justificar su ruptura
  de caché devolviendo la petición completa por debajo del plazo. Los valores por omisión al
  80 % reproducen exactamente las cifras anteriores.
- El overlay de preset escribe el umbral guardado en la composición `compaction-basic` generada
  como `thresholdRatio` (con `retainRatio` fijado en 0.16) y, desde la misma lectura, en la
  configuración de despliegue del runtime del plugin como `autoCompactThresholdPercent`, de
  modo que una misma generación permanente nunca ejecute Auto Compact y micro compact sobre dos
  umbrales distintos. Cualquier cambio de identidad de generación — umbral, fuente o rutas de
  módulos, incluidos los de igual longitud — produce una nueva generación de la composición
  permanente. Los sellos deterministas derivados de la identidad usan una ventana de segundo
  entero de 8 dígitos hexadecimales; las identidades de prefijo igual pueden colisionar en esa
  primera ventana en un sistema de archivos tosco, así que el overlay observa la clave real
  `mtimeMs+size` del archivo de staging y escala a ventanas de hash posteriores antes del
  renombrado atómico. Contenido, permisos y el sello único final están completos antes de la
  publicación; las sesiones ya en marcha conservan su política congelada.
- Las auditorías `policy-resolved` registran ahora los hechos de coordinación de Auto Compact
  (porcentaje de umbral, `A`, `D`, fuente del parámetro — incluidos `deployment-override`/`mixed`
  cuando la configuración de despliegue reemplaza las marcas de agua de History enlazadas), el
  proveedor/modelo enrutado y la identidad del tokenizer incluido.
- Los ajustes persistidos rechazan las secciones presentes-pero-no-válidas (`profile: null`,
  `custom: null`, propiedad propia `undefined`) antes de que un valor por omisión del esquema
  pueda absorberlas; un documento almacenado mal formado congela la sesión sin pérdida
  (`profile: off`, auditado como `settingsInvalidFallback: lossless-off`) en lugar de activar
  en silencio el valor por omisión con pérdida Balanced. El decodificador del navegador aplica
  la misma regla y canoniza los documentos heredados Custom v1/v2 al mismo documento v3 que
  produce el resolvedor del runtime.
- El planificador de History devuelve un resultado discriminado, y las auditorías
  `component-evaluation` distinguen la taxonomía completa de omisiones: `below-profile-trigger`,
  `below-micro-deadline`, `exact-tokenizer-unavailable`, `no-safe-candidates` (solo salida de
  herramientas de recuperación o resultados ya despejados), `protected-working-set` (todo lo que
  está dentro de la cola protegida), `insufficient-reclaim` y `cannot-reach-deadline-target`
  (con los números de tokens alcanzado/requerido), `adaptive-cost-rejected`, y
  `recovery-tool-unavailable`.

### Limitaciones conocidas

- Las imágenes nunca reclaman recuentos exactos. La expansión oficial depende de la posición
  absoluta en el prompt (prompt de sistema, enmarcado de la plantilla de chat, manejadores de
  imagen del adaptador) y de la proyección final de las imágenes de la petición del adaptador
  (incluidos los overrides `imagePixelBudget`/`imageDetail` por ruta y la reproyección del
  tope de bytes), nada de lo cual está expuesto por la costura de medición actual. Las
  estimaciones intrínsecas/por omisión pueden por tanto diferir materialmente de la contabilidad
  del proveedor. Las peticiones de capacidades al origen siguen siendo: dimensiones proyectadas
  de las imágenes de la petición y la posición serializada absoluta expuestas a las extensiones
  de medición de tokens.
- History salta el lote entero en cuanto algún candidato de resultado de herramienta carece de
  recuento exacto, incluidos los candidatos con imágenes, aunque los candidatos de texto
  vecinos sean individualmente exactos.
- Custom sigue en modo de tokens manual; sus parámetros de History no siguen la marca de agua
  de Auto Compact.
- No se envía una interfaz de desglose de tokens de visión; las estimaciones de imágenes y el
  diagnóstico de alineación intrínseca están disponibles en la vista de tokens medidos, mientras
  que las pruebas de reescritura con pérdida siguen requiriendo recuentos exactos.

### Diferido

- Campo `modality` de auditoría y el SHA-256 del artefacto del tokenizer dentro de los
  registros de auditoría (las auditorías ya llevan el proveedor/modelo enrutado y la identidad
  del tokenizer).
- Publicación de la (ya completa) taxonomía de razones de omisión del runtime como tabla de
  documentación orientada al usuario.
- Visualización de las marcas de agua A/D para el perfil Custom y un aviso por encima de D;
  Custom sigue siendo totalmente manual.
- Interfaz de desglose de tokens de visión y promoción de las estimaciones de imágenes a
  medición exacta.

## 0.1.0-beta.2 - 2026-08-28

### Corregido

- Resolver la ruta del tokenizer oficial DeepSeek V4 Flash para que Fresh y Aggregate puedan
  evaluar los resultados de herramientas de los modelos V4 admitidos.
- Ejecutar Cache Strict History en el límite real de petición en cuanto se cumpla su condición
  configurada de presión de capacidad; disparar la condición de capacidad al 70 % de utilización
  del contexto enrutado.
- Desactivar la poda nativa de cabeza/medio/cola de resultados de herramientas del Harness
  siempre que un perfil del selector esté activo, dejando el selector como el único compactador
  de resultados de herramientas.

### Cambiado

- Proteger las 10 llamadas a herramientas más recientes del agente y una ventana de cola de
  resultados de herramientas de 64 000 tokens antes de que History/microcompact reescriba
  resultados más antiguos.

## 0.1.0-beta.1 - 2026-08-27

### Añadido

- Product Bundle de DeepSeek Harness de una sola instalación apoyado en un paquete de runtime
  separado de versión exacta.
- Selector de perfil web con ajustes estables por preset y una excepción Minimal integrada
  explícita.
- Fresh, Aggregate, History consciente de rutina/capacidad, poda nativa de resultados de
  herramientas y TailTrim Custom desactivado por omisión.
- Protocolo TailTrim de eventos estándar usando `compaction/prune` más un reemplazo recuperable
  de `user/message`.
- Herramienta de recuperación `context_compression_retrieve` propiedad del plugin.
- Registros de auditoría estructurados y sin contenido para política, evaluación, reescritura,
  fallos y auto-compact nativo.
- Activos del tokenizer oficial DeepSeek V4 fijados con validación SHA-256 en el runtime y
  licencia del origen.
- Pruebas de regresión e2e de componentes sobre la API pública, preset/Minimal y prefijos de
  caché parent/fork/spawn.

### Compatibilidad

- Verificado contra los paquetes públicos `dsh-v0.1.1-rc.2` de DeepSeek Harness.
- El mapeo exacto de tokenizers está limitado actualmente a `deepseek-v4-flash` y
  `deepseek-v4-pro`.

### Limitaciones conocidas

- La History adaptativa ordinaria falla cerrada cuando la evidencia pública de ruta/caché a
  nivel de petición está incompleta; la presión de capacidad sigue siendo una anulación de
  seguridad separada.
- Las pruebas de prefijos de caché prueban la herencia nativa del fork y prefijos serializados
  idénticos, no una asignación de caché específica del proveedor ni un acierto garantizado en
  la caché de DeepSeek.
- Las instantáneas de ajustes y las decisiones de primera exposición son locales al proceso del
  runtime montado.
