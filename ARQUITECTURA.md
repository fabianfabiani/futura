> Especificación vigente y guía detallada de reconstrucción (07/12/2026): [PROMPT-RECONSTRUCCION.md](PROMPT-RECONSTRUCCION.md). Los apartados antiguos siguientes son históricos.

# FuturaSignals: tecnología y guía de mantenimiento

### Corrección de TP externo y aportes (1.3.41)

`external-order-edits.reconcile(symbol)` revisa solo SENDING/UNKNOWN por GET. `submit` la utiliza antes de rechazar por un bloqueo externo. Al conciliar una sustituta ausente, el cierre alternativo puede usar MARK_PRICE o CONTRACT_PRICE; no se exige el disparador de la orden obsoleta. Se verifican dirección, tipo, posición BOTH, precio positivo y cobertura, y se confirma el identificador con una consulta individual. No se altera ese TP ni se relajan las verificaciones de cuenta, posición, ausencia repetida u órdenes pendientes.

### Rendimiento y conciliación externa (1.3.40)

`operational-store` ofrece selección previa a clonación, metadatos de historial, escritura por clave y páginas de 15 ciclos con índice invalidado después de persistir. `real-history` usa estas capacidades opcionales manteniendo compatibilidad con stores anteriores. `grid-execution` usa `store.active` en rutas frecuentes sin recortar archivos. Pruebas locales sobre datos existentes: lectura completa ~332 ms frente a página ~2,8 ms; selección activa ~0,14 ms frente a copia de grids ~56 ms. No son mediciones de latencia de Binance.

`external-order-edits.blocks(symbol)` separa incertidumbre protectora por par de órdenes que podrían abrir exposición (bloqueo general). `ABSENT_RECONCILED` conserva incertidumbre histórica sin atribuir ejecución: dos rondas de ausencia separadas por 10 s, última consulta independiente, original cancelada, órdenes abiertas consultadas, posición cambiada/cerrada y estable, credenciales iguales. Si hay exposición exige protección equivalente activa. La rama no hace POST/DELETE; READY conserva su flujo existente. No se modifica el registro de una instancia en ejecución desde otra.

### Diagnóstico de cierres (1.3.39)

`simulate` agrega `metrics.diagnostics` v1 al cerrar cada ciclo, independientemente de `collect` y del límite de 1.500 filas. Agrupa por lado, motivo y máximo nivel alcanzado; cada bucket conserva cierres, ganadores, perdedores, neutros, ganancias, pérdidas positivas y neto. Los resúmenes de búsqueda transportan estos agregados mediante `paths`; no cambian puntuación, selección ni separación temporal. `BacktestDiagnostics` presenta los agregados por recorrido, con compatibilidad explícita para resultados anteriores sin diagnóstico. No se modifican operaciones reales.

Actualizado: 20 de octubre de 2026.

## Componentes

- Electron y Node.js ejecutan la aplicación de escritorio y el motor de órdenes.
- React y Material UI dibujan formularios, tablas, diálogos y controles. Los anchos y distribución usan CSS mediante `sx`; no se añadió otra biblioteca visual.
- Lightweight Charts representa las velas e indicadores. Una capa SVG superpuesta dibuja flechas de ejecuciones en coordenadas de tiempo y precio, sin interceptar el arrastre del gráfico.
- Binance USD-M Futures aporta mercado y cuenta mediante WebSocket; REST concilia y confirma estados. El renderer accede mediante el puente limitado de preload, no recibe claves privadas.
- `electron-store` conserva JSON local. La configuración visual y preferencias de la interfaz utilizan localStorage donde ya estaba establecido. No se añadió una base de datos remota.
- Web Audio reproduce tonos y grabaciones WAV locales. Androide digital usa tokens de voz masculina procesados por `scripts/process-robot-tokens.py`; pronuncia lado y letras del par, o par y «cerrado». No requiere servicio de voz en la nube.

## Ejecuciones dibujadas

`futures-account-events.js` extrae una ejecución únicamente de un evento TRADE con identificador, cantidad, precio y fecha válidos. `chart-executions.js` une esos eventos con la consulta de ejecuciones. El archivo separado de caché usa el nombre del journal más `-chart-executions`, y separa los datos por revisión/huella de credenciales y símbolo. No contiene claves de API.

El identificador de trade evita repetir flechas cuando la misma ejecución llega por REST y WebSocket. La caché guarda hasta 10.000 ejecuciones por símbolo; el respaldo REST tiene sus propios límites y no reconstruye automáticamente toda la vida de la cuenta. Cambiar de credenciales invalida resultados en vuelo para la cuenta anterior. La escritura se agrupa durante un segundo y la consulta cede prioridad al motor de operaciones.

`ExecutionMarkers.js` ubica el precio ejecutado dentro del intervalo temporal correspondiente. BUY se dibuja verde hacia arriba y SELL roja hacia abajo: un cierre de SHORT será BUY y un cierre de LONG será SELL. Los eventos recibidos fuera de las velas cargadas no se inventan ni se ajustan a un precio distinto.

## Cambios de protecciones

Corrección JCTUSDT (20/10): el promedio confirmado `0.0048389999999999996` tiene 19 decimales. Los cálculos de protecciones, presupuesto y grid usan ahora BigInt con escala de 36 decimales, conservando el promedio recibido. Los precios y cantidades enviados siguen ajustándose al tickSize y stepSize del contrato. No se elimina la parada del automático ante una entrada con protecciones fallidas.

El selector «Tipo de aviso» elige voz o sonido por perfil. La ventana Electron permite audio sin otro gesto de activación, pero la aplicación sigue respetando el interruptor y volumen configurados. El historial de flechas se vacía a disco al salir y puede leerse desde caché si REST falla, sin depender de una posición abierta.

Mover una orden conserva su cantidad. Una orden condicional puede necesitar cancelación y reemplazo, por lo que cambia su identificador en Binance. La interfaz conserva la representación pendiente y luego sigue la identidad confirmada del reemplazo. Si Binance rechaza o deja incierto el envío, se informa; no se presenta como protección confirmada.

El SL debe quedar después de las reentradas pendientes del grid. La configuración valida precio y porcentaje con la misma regla. «Actualizar datos» adopta el estado nuevo y conserva los campos editados para revisión. No hay reintento financiero automático desde el diálogo. El usuario puede desplazarlo mediante Pointer Events en el título.

## Noticias: propuesta para una etapa posterior

Fuentes oficiales consultadas:

- [Reserva Federal, RSS](https://www.federalreserve.gov/feeds/feeds.htm): comunicados de política monetaria y otras publicaciones.
- [BLS, calendario de publicaciones](https://www.bls.gov/schedule/2026/): horarios de datos económicos; respetar la zona horaria de la fuente.
- [Binance, anuncios oficiales](https://www.binance.com/en/support/announcement): listados, retiros, mantenimiento y novedades de productos. La página pública no implica una API estable disponible para integraciones.

Propuesta: mostrar fuente, fecha y enlace; deduplicar por URL; actualizar con baja frecuencia y caché. Los avisos de ejecución, error o envío incierto deben tener prioridad sobre las noticias. Un fallo del proveedor informativo nunca debe bloquear órdenes. Esta entrega no implementa un feed ni decisiones automáticas basadas en noticias.

## Verificación y entrega

`npm test` valida Node y el motor con datos de prueba. Las pruebas React se ejecutan con react-scripts, en serie. `npm run release:win` repite pruebas, compila el renderer y empaqueta un portable único con electron-builder, manifiesto y ZIP con SHA-256. Estas pruebas no envían operaciones reales.

Concepto útil: **idempotencia** significa que procesar varias veces el mismo evento no produce varias veces su efecto. Por ejemplo, recibir una ejecución por dos canales debe producir una sola marca y no duplicar una orden.

## Voz KITT y noticias RSS

Panel SVG de tres columnas rojas conectado a Web Audio AnalyserNode: negro en silencio. RSS públicos de CriptoNoticias (https://www.criptonoticias.com/feed/) y Reserva Federal (https://www.federalreserve.gov/feeds/press_monetary.xml), consulta cada 5 minutos configurable a 2/15. Lectura opcional de título o resumen RSS, sin traducir; no reproduce el archivo antiguo al iniciar. Windows SAPI Pablo genera WAV local por IPC restringido, con texto JSON por stdin, sin ejecutar contenido externo. Preferencias y noticias ya vistas en localStorage; feeds en memoria, sin API key. Alertas y ejecuciones interrumpen noticias. No interviene en locks ni envíos del motor de trading.

## 1.1.1 · Portabilidad y noticias (2026-10-22)
- La interfaz se carga con loadURL(pathToFileURL(...).href), sin la recodificación de loadFile que se reprodujo con rutas Windows que contienen [] o %. trusted-interface compara rutas file: normalizadas, ignora solo el hash de HashRouter y conserva la comprobación de frame principal. Misma regla para IPC, noticias, eventos de cuenta/precios y navegación; no se permite otro documento, query, protocolo ni subframe.
- Diagnóstico del portable accesible sin claves: comunicación, ruta, escritura/lectura, cifrado, hora/red pública Binance. Informe copiable con versión y huella de build; no incluye rutas personales, claves ni datos de cuenta. Nunca envía órdenes. Canal de diagnóstico limitado al webContents de la ventana principal.
- Conexión Binance siempre expandida, campos API en dos columnas en pantallas amplias. Aviso de cierre exclusivo: Voz / Sonido / Silencio, conservando preferencias previas.
- Noticias modelo ventana de dos titulares: desplazamiento vertical lento, letra16, círculo accesible tipo checkbox en esquina que recuerda títulos/resúmenes en localStorage. Sin selector ni botón Pausar externo. Hover/foco/diálogo pausan; reduced-motion detiene animación. Click conserva la lista completa. Barra distribuye acciones, margen/disponible, mensajes, noticias y saldo/conexión.
- Prueba Electron scripts/smoke-portability.cjs cubre seis rutas trasladadas, Unicode, corchetes y porcentajes, con IPC real y sin claves. Validación autenticada en la otra computadora sigue pendiente.


### Actualización 1.1.2
React/MUI mantiene los paneles laterales ligados a `layout.top`. La altura `notice` de la franja informativa se valida y guarda en `fs-workspace-layout` (localStorage). NewsTicker repite suficientes filas para cubrir el viewport durante todo el ciclo CSS. El historial recibe `historyUpdated` por IPC después de persistir la caché; ese aviso no dispara otra consulta de cuenta. ExecutionMarkers carga primero `cachedOnly`, después concilia REST y aplica fills del WebSocket, preservando precio y timestamp. El trailing despierta con el flujo de precios y conserva el sondeo de respaldo; la cancelación de reentradas limita la concurrencia a tres y mantiene las verificaciones de identidad y estado terminal.


Historial 1.1.3: closedHistory acepta limit=15/offset opcionales; historyPage recorta la respuesta IPC, sin borrar la caché. Statistics sigue recibiendo todos los ciclos. getAll informa refreshing solo para lecturas de Binance en curso, no por iniciar un recorrido de caché. RealHistory renderiza 15 filas; respaldo de consulta de 10 s, 2 s al refrescar, y avisos historyUpdated conservados.

## Mantenimiento 1.1.4

La rueda usa Material UI (SettingsOutlined, Dialog, Switch). La preferencia `executions` vive en `fs-chart-preferences-v1` de localStorage; desactivar desmonta ExecutionMarkers y conserva su caché. Tamaño USDT se calcula en PositionCells, para REAL y simulación.

native-grid reutiliza el snapshot fresco inicial cuando no hay fills ni rebase pendiente. Conserva la consulta adicional ante cambios. binance-demo distingue rechazos explícitos -1003/-1015 y bloqueos locales no despachados de respuestas de resultado incierto. No reintenta escrituras automáticamente. demo-protection recupera solamente piernas PLANNED, con identidad de posición y precio vigentes; UNKNOWN, REJECTED y canceladas no se reenvían.

## Conciliación de ausencia 1.1.5

`demo-orders.reconcileEntry` comparte recuperación entre monitor y verificación manual. Conserva `notFoundAt/notFoundRevision` en el journal y vincula nuevas entradas a `credentialRevision`. Solo libera una entrada OPEN con -2013 reiterado tras expirar su ventana de envío, historial allOrders de menos de 1000 filas sin el clientOrderId, cero órdenes abiertas y ausencia de posición del símbolo. Guarda REJECTED con motivo `resolution`; no borra el historial ni vuelve a enviar la entrada. Timeouts, respuestas parciales, cambio de cuenta, cierres y entradas antiguas permanecen bloqueados.

## Sincronización externa 1.1.6

native-grid.query valida una copia candidata con el precio devuelto por Binance antes de adoptar una modificación. Conserva validación de clientOrderId, orderId, símbolo, cantidad, lado, tipo y ejecuciones. reconcileClosed incluye grids EXCHANGE: confirmar posición cerrada y cancelar/conciliar sus niveles antes de liberar el par.

demo-protection.query acepta triggerPrice externo solo con identidad y closePosition verificados; move revalida expectedTriggerPrice después de consultar para evitar sobrescribir cambios concurrentes. Un reemplazo UNKNOWN con -2013 reiterado durante al menos60s y sin coincidencia en openAlgoOrders termina FAILED sin nuevo POST. No se considera prueba de ejecución; únicamente deja de tratar ese reemplazo como abierto. Las reglas de Binance siguen aplicando a arrastres.

## Activación 1.1.7

AutomaticTradingContext expone activationError; AutomaticNotice prioriza el rechazo sobre el mensaje genérico de automático apagado. La cuenta se verifica en backend en vez de rechazar por una copia antigua del renderer. verifyAutomaticReady usa foreground para esperar mantenimiento y validar un snapshot fresco con el motor ocupado durante la comprobación.

Tras resolver -2013 de un reemplazo, demo-protection admite una única orden externa NEW, de mismo símbolo/tipo/lado/BOTH/closePosition, workingType válido y trigger positivo. Preserva ese trigger en gridRebase; cero o múltiples candidatos no se adoptan. No se modifica el backtesting en esta entrega.


### 1.1.8: recuperación limitada y caché de historial
`binance-demo` propaga `retryAt` de HTTP 429/418. `demo-orders.prepareGridWithCooldown` admite únicamente 429/RATE_LIMIT durante preparación sin grid persistido; conserva el identificador de entrada y rehace preview/validación antes de activar. Máximo dos reintentos, deadline de 180 segundos, guard de sesión/cuenta en cada espera. No reintenta POST ambiguos ni grids registrados. Durante sleep libera busy y lo readquiere después de tareas urgentes/manuales; automaticWaiting mantiene diferidas las lecturas de fondo.
`real-history` diferencia TTL de pares activos (5 minutos) y archivos sin actividad (24 horas), con invalidación por eventos. `main` usa entradas recientes y posiciones actuales para refresco frecuente e invalida solo grids cambiados. Persistencia existente electron-store; sin nueva base de datos.
React `createPortal` coloca los controles de paginación de RealHistory en el contenedor de pestañas de RealActivity, manteniendo estado y handlers del componente. Sin nueva librería.


### 1.1.10: reemplazos posteriores a cambios FAILED
`demo-protection.monitor` concilia legs CANCELED contra openAlgoOrders cuando no hay cambio incierto. Adopta solo un candidato NEW del mismo símbolo/tipo/lado, BOTH, closePosition verdadero y workingType válido. Revalida cantidad/promedio/dirección/version de posición después de la consulta. Archiva el leg anterior y conserva precio externo en gridRebase. Sin POST/DELETE durante adopción. Diagnóstico CAPUSDT con copia en memoria confirmó SL/TP NEW y cero escrituras remotas/locales.

## Backtesting de investigación · 1.2.0

- `backtest-engine.js`: simulador puro, señales causales, presupuesto fijo y dos recorridos OHLC. Supuestos explícitos, sin llamadas de trading.
- `backtest-data.js`: descarga HTTPS de `data.binance.vision/data/futures/um/monthly`, ZIP con `fflate` 0.8.3, límite de tamaño y SHA-256 publicado por Binance. Caché en userData/backtesting/archives. Funding tolera desfase de hasta un minuto al validar intervalos publicados.
- `backtest-worker.js`: worker_threads separado, sin variables de entorno heredadas; cálculo y descompresión fuera del hilo principal. Cancelación termina el worker y conserva archivos completos.
- `backtest-service.js`: IPC fijo `futura-backtest:*`, validación de origen existente, una tarea concurrente, límite de memoria 768 MiB, catálogo público cacheado 30 minutos. `electron-store` independiente `backtesting-research` guarda perfiles (máximo 100) y últimos ocho resultados. Cada escenario conserva 1.500 operaciones detalladas, métricas sobre todas.
- React/MUI: ruta `/backtesting`, formulario localStorage `fs-backtest-draft-v1`, polling de estado a 1 s mientras la página está abierta, gráficos con Lightweight Charts 5.2 existente. La tarea continúa si se cambia de pestaña; se cancela al cerrar aplicación.
- Guía `BacktestingHelp.js` integrada en Ayuda. No se acopla a alertas reales ni al motor automático. Guardar perfiles no implementa detección de lateralización ni búsqueda de parámetros.

Fuentes: https://github.com/binance/binance-public-data · https://nodejs.org/api/worker_threads.html · https://github.com/101arrowz/fflate

### Historial 1.2.1
`reconstructObservedHistory` reconstruye saldo inicial desde la posición final estable y los fills completos. Divide reversiones con BigInt de 18 decimales para cantidades, reparte comisión proporcionalmente y asigna PnL realizado al tramo de cierre. `historyPositions(symbol)` usa solo GET positionRisk; historial completo pagina por subdivisión temporal hasta 16 lecturas y no acepta ventanas truncadas. La caché mantiene cola de pares llegados durante una consulta y un fill esperado por WebSocket durante 15 s; reintenta cuando el historial REST se atrasa. El programador coalesce eventos sin posponer indefinidamente la consulta y respeta prioridad de órdenes. Notificación historyUpdated actualiza tanto Historial como Estadísticas. Identidad económica de ciclo evita duplicados app/Binance. La animación CSS de cinco segundos respeta prefers-reduced-motion.
Backtesting conserva los mismos parámetros y motor; pestañas internas separan formulario, resultados y perfiles para compactar el espacio.

### Destellos 1.2.2
`historyHighlight.js` conserva identificadores de ciclos mostrados en `fs-history-highlight-seen-v1` (localStorage, máximo5.000, respaldo en memoria si falla). RealHistory reclama el aviso al recibir su primera página mientras está montado; nunca desde el motor en segundo plano. El timeout y CSS existentes duran cinco segundos; desmontar no reinicia avisos consumidos. No guarda importes ni credenciales.

### Búsqueda robusta y cobertura 1.3.0
`backtest-search.js` valida rangos acotados (máximo101 valores por eje, producto1e12, hasta256 combinaciones muestreadas; hasta512 variantes al comparar regímenes). Muestreo reproducible sin reemplazo, seed20261027, extremos incluidos; normaliza ejes inactivos y descarta combinaciones inválidas/equivalentes. Pondera peor retorno OHLC/OLHC menos 0.5×mayor drawdown, priorizando elegibilidad de ajuste. Hasta cinco finalistas validan; congelación del seleccionado antes de holdout. Vecinos ±1paso por eje, estrés fee/slippage×2, neto positivo/minTrades/DD/no-margin-exhaustion por ambos recorridos. Criterios exploratorios, no estimación de probabilidad. Reinicia cartera en cada corte50/25/25 y usa24h anteriores para indicadores; no hace walk-forward continuo.
IPC `futura-backtest:optimize` comparte exclusión y cancelación con start. Worker carga datos una vez, crea vistas por segmento, cachea el último vector de señales y usa simulate collect:false para ranking, manteniendo exactamente las métricas del cálculo detallado. Devuelve detalles solo de holdout y resumen/ranking/rangos de búsqueda. Límite1096d en motor; no cambia resolución1m ni inventa archivos faltantes.
React `BacktestSearch` compacta rangos en Entrada/Ventanas/Grid/Salidas. `BacktestSearchResults` explica selección y carga parámetros solo al formulario de investigación. Rangos guardados en localStorage `fs-backtest-search-v1`; borrador `fs-backtest-draft-v1` mantiene minVolume absoluto y la vista lo divide/multiplica por1e6, sin migrar o reinterpretar perfiles previos. No se añaden dependencias ni almacenamiento de claves.
Originales CSV comprimidos ZIP + .sha256 en userData/backtesting/archives; el resto en backtesting-research.json. No se usa Parquet ni JSON para las velas originales.

### Interfaz guiada 1.3.1
`backtestGuidance.js` centraliza definiciones, recuperación validada de pestañas y ejemplo BTC con fechas UTC de36meses terminados. No modifica borradores al montar: solo al pulsar el botón explícito. `fs-backtest-view-v1` y `fs-backtest-search-group-v1` preservan navegación; se conserva el almacenamiento y unidades de parámetros previos.
`searchPayload` informa autoLimit; validateSearch calcula maxCandidates=min(256,producto) cuando está activado, conservando límites anteriores cuando autoLimit=false. Conteo UI inclusivo, tolerancia decimal igual al motor, sin incluir ejes inactivos. Constantes seleccionadas usan paso normalizado sin campo visible. minTrades y DD siguen siendo criterios de evaluación posteriores; no cambian simulate ni señales. No se añade dependencia.

### Borradores de backtesting 1.3.3
React/MUI conserva fs-backtest-draft-v1 para datos comunes/manual y fs-backtest-automatic-v1 para parámetros independientes de búsqueda. Al iniciar desde una versión anterior se copian una vez los parámetros de estrategia. searchFields define las claves que sobreescriben exclusivamente la estrategia automática; los datos comunes se combinan al ejecutar. fs-backtest-search-v1 conserva rangos y criterios. No cambia el motor ni los formatos CSV/ZIP ni backtesting-research.json.

### Distancia progresiva 1.3.4
GridDistanceFields centraliza la interfaz. Campos settings gridInitialStepPercent/gridDistanceMultiplier se serializan como initialStepPercent/distanceMultiplier para REAL; ausencia o vacío conserva stepPercent. gridDistancePercents en dca-plan.js calcula sumas geométricas con BigInt (36 decimales), reutilizadas por la planificación y validación automática previa a G1. grid-execution conserva el plan revisado y su input; activación nativa usa los mismos precios. gridMath refleja el cálculo en simulación, sin cambiar el reparto nominal por factor. No hay migración destructiva ni cambios a órdenes existentes.

### Actualización 1.3.5
`alertProfiles.scanRule` y `automatic-trading.signal` interpretan whitelist como excepción solo a minPrice/minVolume. `demo-orders.reconcileEntry` archiva OPEN antiguos sin resultado histórico inventado mediante RECONCILED_FLAT + historicalOutcome UNKNOWN, preservando el journal. Consulta allOrders en una ventana máxima de seis días; requiere ausencia actual y dos not-found separados. `automaticSettings` limita exposición futura SHORT con el extremo acumulado de gridDistancePercents usando decimales BigInt.
Backtesting usa thresholdOnly:true en nuevas solicitudes UI; el motor mantiene la banda legacy cuando no está presente. Los formularios envían minPrice/cooldown=0. fixedSearchStep reemplaza pasos persistidos antes de contar o enviar combinaciones. No cambia órdenes reales ni reinterpreta resultados guardados.

### 1.3.7
GridDistanceFields conserva su comportamiento anterior de edición. createOperationalStore expone closedHistoryKeys/getClosedHistoryEntry con copias aisladas por clave; main y createHistoryCache aprovechan lecturas selectivas. Nuevas solicitudes de backtesting llevan signalMode WINDOW_CHANGE: el motor calcula cambio directamente por fastHours/slowHours y moveMin; sin modo conserva simulaciones históricas. La búsqueda descarta surge/moveMax en este modo.


#### Revisión 1.3.9
`scannerWarmup.js` coordina dos precargas públicas de velas de un minuto por vez, por pares elegibles y la mayor ventana habilitada. Si hay varios perfiles comparte la descarga; las colas monotónicas del escáner siguen evaluando los extremos por ventana. Se usa una generación/AbortController para invalidar respuestas tras stop, cambios o desconexión; la última señal limita la referencia al reconectar. El escáner nunca emite mientras reproduce velas: emite solo con un precio actual vigente. Diagnóstico agregado se publica con el pulso React de 1 segundo. La precarga tiene prioridad sobre referencias decorativas 1h/4h/12h, respeta el limitador REST compartido y cubre hasta 24h. Velas cerradas, borde inicial redondeado hacia arriba a un minuto; no simula ticks intravela. No se persiste el histórico de arranque.

El journal nuevo guarda huella SHA-256 de la API junto con revisión de credenciales antes de despachar. La recuperación CLOSE no permite deducir rechazo ni ejecución de una ausencia: después de consultas separadas y evidencia de par plano archiva resultado desconocido. Para registros legacy sin revisión solo se admite el vínculo inicial de credenciales (0/1, sin archivos de migración), huella actual igual a la vinculada e historial del mismo envío. No equivalemos una revisión numérica entre dos instalaciones a identidad de cuenta. Si el vínculo no se puede demostrar se conserva bloqueo. No se cambian claves ni se borran registros en lote.

Búsqueda automática usa borradores `formVersion:2` en localStorage: cada parámetro tiene mínimo/máximo, sin enabled. La migración convierte los anteriores valores fijos o rangos sin cambiar su valor efectivo. Opcionales vacíos se traducen a ausencia de filtro (volumen=0) o salida desactivada (TP/trailing=0); los obligatorios vacíos bloquean el inicio. La prueba manual no recibe estos cambios. El procesamiento robusto sigue en worker y solo usa datos públicos.


#### Revisión 1.3.10: protecciones inexistentes de posiciones terminadas
`demo-protection.monitor` antes abortaba ante -2013 antes de consultar la posición. Ahora ese error lleva a reconciliación sin mutaciones en Binance: snapshot autenticado, openOrders y openAlgoOrders vacíos para el símbolo y nuevo snapshot plano. Un envío reciente o un reemplazo heredado sin fecha de envío conserva la espera. Se guardan `submittedAt` en legs/change; el ciclo verificado se marca `closed`, `resolution: RECONCILED_FLAT`, `historicalOutcome: UNKNOWN` sin alterar sus órdenes históricas. El mismo recorrido se utiliza al activar Automático y en mantenimiento; no requiere borrar JSON ni suprimir verificaciones de cuenta. La prueba integrada reproduce AINUSDT con SL UNKNOWN y TP PLANNED y verifica que arm quede habilitado usando solo GET.

## Actualización 1.3.11 · preferencias, accesibilidad y audio

Statistics usa fs-statistics-view en localStorage (period/date), calendario local y periodBounds para impedir avanzar más allá del período actual. MovableDialog usa Pointer Events sobre DialogTitle y acota su desplazamiento al viewport; no incorpora una dependencia de arrastre.

La voz femenina usa Microsoft Helena Desktop/SAPI, WAV mono 22.05 kHz procesados por process-robot-tokens.py con el mismo efecto Androide. Los 40 tokens viven en src/public/sounds/robot-female y se incluyen en src/build. voiceStyle male/female se normaliza por perfil; Web Audio conserva colas y prioridad sobre noticias, sin modificar reglas de señales.

futura-news:article valida trustedFrame y URL HTTPS de los dos dominios originales (sin credenciales, puertos alternativos ni redirecciones), timeout 10 s y máximo 2 MB de HTML. articleText analiza DOM inerte, elimina navegación/scripts y extrae bloques del cuerpo reconocido. No renderiza HTML externo. Limita texto a 50.000 caracteres, lo sintetiza en fragmentos de hasta 1.700 para no truncarlo; detener o audio prioritario invalida la generación y cancela la secuencia. readFullArticle del ticker se guarda en fs-news-settings. El modo automático article es explícito. Sin base de datos ni servicio TTS remoto nuevo.

## 1.3.12 · 2 de noviembre de 2026

- Voicebox de 171 × 48 px (ancho anterior 114 × 1,5), transparente en silencio; cursor grab/grabbing en el título de Configuración del gráfico.
- Búsqueda automática sin campos de mínimo de cierres ni caída máxima. validateSearch normaliza referencias informativas 20 cierres /20% independientemente de borradores anteriores; evaluationPolicy PROFIT_WITH_WARNINGS y resultado version 2. qualifies exige net>0, sin agotamiento de margen y sin caída total. Los filtros de rentabilidad por tramos, vecinos, costos duplicados y holdout se conservan.
- Resultados muestran advertencias por tramo y cierres/caída en candidatos, sin presentar un resultado con advertencias como robustez demostrada. No cambia datos históricos guardados ni estrategia de señales.
- Cinco muestras de Helena natural generadas fuera del portable para elegir; voz de noticias y alertas permanece sin cambios hasta elección. Celebración del león solo propuesta, no implementada.


### 1.3.13 · Señales por ventana y dirección

- Investigación nueva: `DIRECTIONAL_WINDOW`, ventana de 1–1440 minutos (30 iniciales), dirección LONG tras bajada, SHORT tras subida o BOTH con un único capital y una posición simultánea por escenario. Variación es cambio entre cierres, no rango máximo/mínimo.
- Manual y búsqueda automática mantienen estrategias independientes y comparten dirección, par, fechas y capital. Búsqueda explora minutos enteros; desaparece el grupo rápida/lenta. Resultados antiguos siguen usando sus reglas originales; al cargar perfiles antiguos se informa la adaptación a 30 minutos.
- Cierres y caída del capital son advertencias informativas, no filtros configurables. Se mantienen validación, prueba final, vecinos, costos y dos recorridos de vela.
- Voicebox SVG ocupa el ancho disponible del espacio central de navegación; LEDs transparentes al estar en silencio.
- Muestras femeninas latinoamericanas externas para elegir; todavía no integradas. Sidebar y animación del león pendientes de aprobación/diseño.


### 1.3.14 · Panel de órdenes y voz Dalia

- Voicebox utiliza la mitad del espacio libre de navegación, pegado a Ayuda con separación discreta.
- Tickets REAL y SIM: cabecera y acciones fijas, controles centrales en pestañas independientes de la estrategia. Plantillas solo Grid; parámetros completos, sin enviar al cargar. Verificar última orden trasladado a Conexión Binance. Diagnóstico SIM en ventana.
- Dalia México natural: 40 audios PCM locales para alertas y cierres, generados con edge-tts rate -10%, sin filtro robótico. Noticias por `msedge-tts@2.1.1`, voz es-MX-DaliaNeural, rate 0.9, escape XML, límites de texto/audio y tiempo; alternativa Windows local. No requiere Python en el portable.
- No se implementaron promoción de candidatos a alertas ni visualizador del escáner: pendientes de definición. No modificar whitelist para exclusividad, su semántica sigue siendo omitir filtros de precio/volumen.


## 1.3.15 · Sidebar de cuatro pestañas y noticias en español
- Orden única/Grid seleccionan la estrategia; TP/Trailing/SL conserva la elección. Plantillas carga grids completos; Guardar está dentro de Grid. Entrada fija arriba, acciones abajo y centro con scroll independiente. Mercado oculta precio; Límite requiere precio. Motivo de bloqueo de cuenta visible.
- Diseño compartido React/MUI, margen CROSS/ISOLATED con botones. Se conserva el contrato de envío al motor; pruebas de BUY/SELL, MARKET/LIMIT, SINGLE/GRID con exchange simulado, sin órdenes reales.
- Indicador de escaneo: pares recibidos, elegibles, rotación visual y tiempo desde último tick real; no agrega consultas de red.
- Lectura de todas las noticias en cola, prioridad para alertas. Traducción inglés→español antes de voz mediante @vitalets/google-translate-api (Google Translate público, no API oficial Cloud); caché RAM limitada, timeout y aviso al fallar, sin fallback a inglés. Solo se envía texto público de noticias. Dalia requiere Internet para texto nuevo.


## 1.3.16 · Apalancamiento manual
- Orden única y Grid manual consultan los tramos de Binance antes de aplicar el apalancamiento. Se calcula la exposición de todas las reentradas, incluyendo crecimiento de precio SHORT. Se utiliza un valor admitido no superior al solicitado, sin aumentar el presupuesto; se verifica el ajuste y se conserva en el formulario por par.
- No se cambia configuración con posición, órdenes o ciclo activo; no se reenvían órdenes ante respuesta ambigua. -4028 ahora explica apalancamiento inválido en lugar de sugerir un problema genérico de conexión.


## 1.3.17 — Alertas exclusivas desde candidatos
- Grid manual: eliminados los controles duplicados de reentradas; una sola configuración para enviar y guardar plantilla. Rangos de búsqueda compactos.
- Candidato aprobado: Crear alerta para este par en Búsqueda automática/Resultados. Guardado OFF en Config. alertas; reserva el símbolo también apagada. Eliminar libera el par. No activa trading.
- Perfiles en localStorage fs-alert-profiles-v1 conservan strategy y research. Backend valida la estrategia por perfil y bloquea señales generales para símbolos reservados. Presupuesto fijo USDT, CROSS, grid/salidas propias; máximo de posiciones global.
- closedWindowScanner usa WebSocket kline_1m confirmado y precarga REST 1441 velas; compara cierres y volumen cotizado 24h. No reproduce cruces históricos. Las generales mantienen extremos.
- Duración máxima guardada en settings de protección; cierre del ciclo verificado por monitor del motor, con registro previo al envío, sin duplicar órdenes ambiguas. Requiere app abierta. SIM aplica parámetros y duración propios.


## 1.3.18 — Panel manual compacto
TP/SL en una fila, casilla Trailing TP y Back (%) debajo, sin sustituir el formulario por controles de una posición existente. Configurar de la tabla mantiene la edición de posiciones. Se conserva la activación de trailing guardada (visible al pasar el cursor por Trailing TP); esta modificación no la altera. TP/SL en cero desactivan esas protecciones. Par dentro del encabezado ENTRADA, sin franja superior independiente. Campos, pestañas, márgenes y separación de filas más compactos en REAL y SIM.


## 1.3.21 — entrega backtesting, puntos 1 y 2
- Motor 2, `CROSS_ACCOUNT_V1`. Presupuesto distribuye el nocional del grid; capital respalda la cuenta completa. Saldo incorpora PnL realizado, fees y funding; patrimonio = saldo + PnL flotante. Mantenimiento = nocional actual × tasa configurada. Salida `CROSS_LIQUIDATION` al alcanzar mantenimiento, con precio disponible si hay gap. Sin recortar pérdidas negativas artificialmente.
- Margen inicial = nocional actual / leverage; reserva = asignaciones pendientes / leverage. Disponible = patrimonio − inicial − reserva. Si una reentrada no cabe con su comisión se cancelan las reentradas restantes del modelo, se registra `rejectedDca` y se conserva la posición. Esto no equivale a liquidación.
- Trailing: activación sobre promedio vigente, mejor máximo LONG/mínimo SHORT, callback sobre ese extremo. Seguimiento ya activado no se reinicia con DCA. Detalle guarda activación, extremo, stop, salida y cuenta antes del cierre. Se mantienen TP, SL y salidas TIME/END existentes; puntos 3–10 quedan pendientes.
- Búsqueda robusta usa el mismo simulador corregido; cualquier agotamiento de margen invalida la aprobación incluso si el neto final fuese positivo. Resultados previos no se migran ni recalculan; aviso visible del modelo anterior.
- Auditoría de operativa real (sin cambios): `futures-trailing.js/evaluateTrailing` ya sigue el extremo favorable y callback porcentual; estados REVIEW, verificación de posición y órdenes pertenecen al flujo real y no se alteran con esta entrega. No se enviaron órdenes reales.
- Límites: una posición simulada a la vez, precio de velas en lugar de Mark Price, mantenimiento constante sin tramos históricos ni deducciones, sin cartera concurrente, colas, parciales, comisiones especiales de liquidación ni ADL. Reservas y cancelación de DCA son aproximaciones explícitas. No es una réplica exacta de Binance.
- Referencia: https://www.binance.com/en/support/faq/detail/360033525271 y https://www.binance.com/en/support/faq/detail/b3c689c1f50a44cabb3a84e663b81d93
- Tecnología: simulador Node.js puro, interfaz React/MUI; resultados JSON existentes de electron-store guardan modelo y detalle. No añade servicio, base ni biblioteca.


## 1.3.22 — entrega local: puntos 3, 4 y 5 del documento
- Resultados: botón Eliminar por prueba en el selector, confirmación con par/período/fecha de ejecución. IPC `futura-backtest:deleteResult` valida origen y elimina solo el id de `backtesting-research.results`; no toca perfiles, alertas ni archivos en caché. La lista se actualiza inmediatamente; se limpia la selección eliminada y el estado DONE que apuntaba a ella. Cancelar no borra nada.
- Peor pérdida flotante: tooltip y Ayuda; pérdida no realizada máxima de cada simulación en USDT y % del capital inicial. Se distingue del neto realizado de ciclos cerrados.
- Motor 3: se ignora y elimina `maxHours` de nuevas configuraciones y rangos; ya no hay salidas TIME ni END. TP, trailing, SL y CROSS siguen vigentes. Configuraciones/resultados antiguos almacenados no se reescriben; al repetirlos se usa el motor nuevo.
- Fin de muestra: `openPosition` separado de `trades`, estado OPEN/OPEN_END, precio/fecha de valoración, sin exit, closedAt ni net realizado. No cobra comisión ficticia de salida ni cuenta como cierre/acierto. Tabla seleccionable y gráfico solo muestran flechas de entradas, sin inventar una salida.
- Contabilidad: metrics.net = neto de ciclos cerrados; finalWallet = saldo tras fees/funding pagados; unrealizedPnl = flotante bruto abierto; finalCapital = patrimonio (saldo + flotante); totalNet = patrimonio final menos capital inicial. En la posición abierta, netContribution = flotante − fees + funding, para reconciliar totalNet = net + netContribution. Equity final y drawdown incluyen exposición abierta.
- Búsqueda: cada tramo empieza independiente, no arrastra posiciones; las abiertas se valoran, no se cierran. Se exigen neto realizado positivo, cambio total del patrimonio positivo y cero agotamientos en ambos recorridos. Posiciones pendientes añaden advertencia; no inflan aciertos.
- Dependencia de exportación: candidatos nuevos sin maxHours omiten el campo opcional para no generar NaN. Candidatos antiguos y alertas existentes mantienen sus valores. No se modificó motor de operaciones reales, credenciales ni sesiones de trading.
- Punto 6: solo referencia visual recibida, pendiente de implementar; no se compactó la cabecera ni se movió el resumen. No publicar en GitHub esta entrega.
- Tecnología: React/MUI (confirmación y tooltip), puente IPC Electron con origen validado, simulador Node.js; persiste en el JSON existente de electron-store. No agrega dependencias.


## 1.3.23 — Resultados compactos (puntos 6 y 7, local)
Selector de prueba a la izquierda y parámetros exactos de result.config a la derecha, con distribución adaptable. Se eliminan cabeceras y explicaciones repetidas; Ayuda reúne la guía. Gráficos en paralelo en escritorio y tabla con scroll propio. React/MUI y CSS Grid; sin cambios en el motor, cálculos ni operación real. Sin publicación en GitHub.


## 1.3.24 — Backtesting, puntos 8–10 (local)
Límite editable 2–2048 combinaciones, total/proporción y muestreo reproducible, confirmación de carga >256. Worker con heap 768 MB, cancelación por terminate y plazo técnico 2 h. Rangos con máximo vacío toman mínimo; paso fijo no se exige al valor único. Navegación persistida en fs-backtest-navigation-v1 (localStorage): resultado, escenario, paginación y scroll, sin relanzar pruebas. Polling distingue nueva finalización de resultado histórico seleccionado. No cambia órdenes reales ni credenciales. Sin GitHub.


## 1.3.25 — Confirmación de reentradas (local)
Native grid deriva precio medio solo de cumQuote/ejecutedQty confirmados cuando avgPrice falta o es cero. Si POST aceptado no incluye esa evidencia, consulta GET por el mismo clientOrderId antes de pausar; nunca repite POST ni inventa precio de ejecución con el límite solicitado. Pruebas de lotes completos, consulta por id y falta de evidencia. Rechazo -2015 de Binance sigue requiriendo revisar clave/IP/permisos; no se elude autenticación. Sin GitHub.

El despliegue nativo ya no depende de la disponibilidad inmediata de userTrades después de una entrada. Mantiene las comprobaciones de identidad de posición, cuenta, protección, fondos y órdenes pendientes, y concilia cada nivel por clientOrderId. El modo local anterior conserva su comprobación de última ejecución.

### 1.3.26 — Conciliación previa al aporte
`demo-orders` consulta las protecciones del símbolo antes de ADD y vuelve a comprobar las órdenes abiertas. `futures-trailing` recupera únicamente revisiones por identidad transitoria cuando el mismo ciclo vuelve a coincidir, conservando bestPrice/stopPrice; no libera cierres pendientes. `grid-execution` acepta ACTIVE asociado a la posición del grid. Pruebas con clientes simulados, sin llamadas de trading real.

### Planificación previa de apalancamiento
`leverage-plan.js` toma una instantánea autenticada de tramos, filtros, comisión, modo y precio. Evalúa candidatos localmente con el mismo `sizeBudget`, `buildDcaPlan`, `assessEntry` y `addDcaCosts` de ejecución. Incluye la distribución del remanente usada por el grid nativo. Usa BigInt con 36 decimales para los cálculos monetarios.
`demo-orders.automaticSettings` empieza en el máximo solicitado y confirma las configuraciones por GET, incluso después de timeout. No repite POST de configuración ni de órdenes ambiguas. La validación previa al envío vuelve a leer límites y estado, conservando bloqueos de posiciones, órdenes, grids y conciliación. No cambia los parámetros del grid; fija el presupuesto porcentual al importe calculado al iniciar esa evaluación.
Electron guarda `symbolLeveragePreferences` y `leverageDiagnostics` en el registro operativo local del entorno (electron-store/JSON). Los valores efectivos guardados son informativos: `symbolSettings` siempre consulta Binance. El formulario conserva borradores de máximo/margen con claves por símbolo en localStorage; no confunde el máximo solicitado con el confirmado.
Referencias oficiales: https://developers.binance.com/docs/derivatives/usds-margined-futures/account/rest-api/Notional-and-Leverage-Brackets y https://developers.binance.com/docs/derivatives/usds-margined-futures/trade/rest-api/Change-Initial-Leverage . Los tramos autenticados son específicos de cuenta; no se multiplica nuevamente notionalCoef.


## 1.3.28 — Configuración con guardado manual e interfaz
- Cuatro tarjetas siempre abiertas y navegación Estrategia / Sonidos / Conexión y diagnóstico / Apariencia.
- Borrador React en memoria: GUARDAR valida y persiste; navegar fuera exige Guardar / Descartar / Cancelar. El motor recibe exclusivamente los valores confirmados; conserva cambios concurrentes de modo/automático. No se importan valores de la referencia visual.
- Noticias y credenciales se editan en el mismo borrador; credenciales se verifican al confirmar y conservan el almacenamiento cifrado existente. Pruebas de audio no guardan ajustes.
- EditableField agrega botones ▲▼ con coma/punto decimal, límites, incrementos y teclado. Binance sigue suministrando saldo de solo lectura.
- Paneles de Operar se ocultan completos mediante CSS Grid, opacidad e inert, sin desmontar gráfico ni ticket. Configuración: 190 ms; paneles: 230 ms; respeta prefers-reduced-motion.
- Validación y pruebas en configurationValidation, OperationsSettings, EditableField y TradingLayout. Sin cambios al envío de órdenes de Binance.


## 1.3.29 — Visibilidad compacta y gráficos ampliables
- Tres puntos accesibles en la esquina superior derecha alternan Mercado, Órdenes y Posiciones, con tooltip y estado pulsado. Se retiraron los tres botones de texto.
- Saldo REAL mostrado sin decimales (solo formato). Ojito compartido oculta saldo, disponible y margen agregado, incluida Configuración y vista de cuenta. Preferencia de sesión en memoria; no modifica importes, estrategias, cálculos ni resultados por operación. Los capitales del backtesting son simulados y siguen visibles para investigar.
- ChartFrame compartido amplía en vivo dentro de toda la ventana, sin portales ni duplicar/desmontar gráficos. Volver/Escape, foco y bloqueo de scroll. Aplicado a Operar, precio/patrimonio del backtesting, Estadísticas y gráfico de protecciones.
- Lightweight Charts mantiene el rango visible al redimensionar; ambos hosts del backtesting tienen ResizeObserver. Selección e inspección de operaciones disponible en pantalla completa; cambiar la operación ya no recrea ambas instancias.
- Archivos principales: BalanceVisibility.js, ChartFrame.js, Trading.js, OperationsSettings.js, BinanceDemo.js, CandleChart.js, BacktestCharts.js, Backtesting.js, Statistics.js, ProtectionChart.js; pruebas de visibilidad, expansión y continuidad de instancia. Sin órdenes de prueba reales.

## Autocompletado estadístico (1.3.30)
`backtest-recommend.js`: recommendationConfig conserva datos comunes y valida un esquema neutral; trainingConfig reutiliza splitPeriods; recommendRanges filtra a ajuste antes de validar/calcular. Percentil 20 de volumen 24h y 80 de variación direccional para ventanas 5/15/30/60/120/240m, observadas cada 5m. Elige escala próxima a movimiento objetivo relativo a costos, no por ganancia. Muestrea hasta 240 señales espaciadas y observa desde apertura siguiente sus máximos favorables/adversos en hasta 24h, sin cruzar fin de ajuste; horizonte adaptado al P75 del tiempo de recuperación del 50% del movimiento. Usa P50 favorable/P80 adverso, restricciones grid/SL y callback/activación; genera vecindarios acotados con los incrementos actuales. Simulación central completa OHLC/OLHC con motor y funding existentes, solo diagnóstico de factibilidad: no hay nuevo ranking.
IPC futura-backtest:recommend usa el mismo trustedFrame, bloqueo, worker de 768MB, timeout2h y cancelación; respuesta RECOMMENDED transitoria, no se agrega a resultados. Worker carga trainingConfig antes de loadData: no requiere archivos futuros salvo que compartan el mismo archivo mensual, cuyos registros se filtran antes del cálculo. UI coteja id y snapshot de configuración/rangos, aplica atómicamente, divide minVolume por1e6. Borrador de búsqueda localStorage existente; no toca configuración de trading. Horizonte analítico24h no es maxHours ni un cierre forzado. Limitación: eventos superpuestos, extremos futuros no anticipables y vecindario local, no garantía de rentabilidad.

## Estrategias de investigación (1.3.31, etapa 1)
Autocompletar de 1.3.30 queda retirado, incluido backtest-recommend y el método IPC recommend. Se mantienen sus mejoras de límites guardados. backtest-strategies.js define IDs VOLATILITY_REVERSAL y VOLATILITY_CONTINUATION, versión 1, valida compatibilidad y resuelve el lado. backtest-engine conserva sus cálculos y solo delega la dirección para DIRECTIONAL_WINDOW. Continuación requiere ese modo; configuraciones antiguas sin identidad conservan Reversión. No migra resultados almacenados.
BacktestSearch y Backtesting usan React/MUI existentes; selector común, borradores en las claves localStorage actuales y configuraciones numéricas independientes. electron-store conserva perfiles/resultados a través del servicio y Worker Node existentes. La caché de señales incluye identidad/versión de estrategia. El modelo de riesgo sigue CROSS_ACCOUNT_V1 y engineVersion 3. candidateAlert valida compatibilidad además del botón, sin habilitar ejecución real de Continuación. Indicadores y temporalidad no tienen controles ficticios en esta etapa.

### Revalidación y cancelación 1.3.32
`leverage-plan.evaluate` devuelve la evaluación de entrada junto con la cantidad final. `demo-orders.submit` consume esa evaluación antes de persistir el envío, sin aumentar la cantidad revisada. `cancelChartOrder` coordina `configureLeg` con `grid.protectionMove` para conservar consistencia de protecciones tras DCA. Pruebas de mercado variable LONG/SHORT, cancelación con grid y respuestas ambiguas en `automatic-workflow.test.js`.

### Carrera DCA/cierre trailing
`runTrailing` entrega la identidad observada a `submit(CLOSE)`; la prueba `ownFillsDuringCancel` se aplica también al trailing. Se basa en reentradas confirmadas del grid cancelado y coincidencia de cantidad/precio medio, sin omitir validación de identidad ni reenviar cierres ambiguos. `native-grid` registra `cancelReason` y `cancelRequestedAt`; trailing conserva `lastClosePreparationError`.

## Filtros técnicos de investigación — modelo1 (1.3.34)
`backtest-indicators.js`: validateFilters, warmupMs, emaState, rsiState, technicalMask. technicalFilters={version:1,timeframe,ema,rsi}; timeframe en minutos. Máscara Uint8Array (bit1LONG,bit2SHORT), incremental, solo cierres completos UTC. EMA semilla SMA; RSI Wilder, neutral50 si suma ganancia/pérdida=0. El engine filtra señales antes de simular, sin cambiar grid/salidas ni ranking. Search incluye los filtros en clave de señales y cada tramo tiene warmup propio (historia pasada, sin simulación previa al tramo). Data carga archivos previos suficientes usando la misma caché. No depende de TA-Lib; referencia matemática: https://github.com/TA-Lib/ta-lib/blob/main/src/ta_func/ta_RSI.c .
`BacktestTechnicalFilters.js` extiende Datos comunes; EditableField existente conserva comas decimales. BacktestParameters/SearchResults identifican filtros. candidateAlert bloquea promoción de filtros aún no implementados en vivo. La alerta especial de Continuación sigue pospuesta.

### Etapa 3 — indicadores de investigación (1.3.35)
`backtest-indicators.js` extiende `technicalFilters` version1 mediante claves opcionales stochastic/atr/bollinger. Objetos anteriores sin esas claves no se migran ni reescriben. `enabled`, `validateFilters`, `warmupMs` cubren todos los filtros. `technicalMask` agrega máximos/mínimos de todos los minutos del bloque UTC completo y aplica los filtros habilitados en intersección. Cruces y retornos solo confirman en el instante de cierre de esa vela; las otras condiciones se mantienen hasta el siguiente cierre. No se dibujan series nuevas sobre los gráficos en esta etapa.
Estados incrementales acotados: `stochasticState(period,smooth,d)` extremos móviles y dos SMA; rango cero50. `atrState(period)` omite primera vela sin cierre previo, promedia primeros period TR y aplica Wilder; normalización100*ATR/cierre. `bollingerState(period,deviations)` ventana circular, sumas centradas y recentrado por ventana para estabilidad numérica; varianza poblacional, anchura100*(upper-lower)/media. ATR y amplitud Bollinger no seleccionan lado. Bollinger REENTRY exige cierre previo fuera y actual dentro de ambas bandas; BREAKOUT/REVERSION usan fuera de bandas, EXPANSION/CONTRACTION comparan amplitud porcentual con la previa.
Calentamiento existente se amplía según período + suavizados del Estocástico o ATR; mínimo cinco períodos redondeados a días, sin operaciones durante el prefijo. Cada tramo de robustez conserva su propio prefijo causal; las reglas y su ranking no cambian. Los estados solo consumen velas ya cerradas. Validación y prueba final nunca determinan parámetros de indicadores.
UI React/MUI `BacktestTechnicalFilters`, `backtestStrategies` (resumen/bloqueo de alertas), guía; persistencia existente localStorage para borrador y electron-store backtesting-research.json para perfiles/resultados. Sin bibliotecas nuevas, llamadas de trading ni IA externa. Fórmulas contrastadas con referencias primarias TA-Lib (implementación propia, no dependencia ni garantía de paridad bit a bit): https://github.com/TA-Lib/ta-lib/blob/main/src/ta_func/ta_STOCH.c ; https://github.com/TA-Lib/ta-lib/blob/main/src/ta_func/ta_ATR.c ; https://github.com/TA-Lib/ta-lib/blob/main/src/ta_func/ta_BBANDS.c . Convención plana Estocástico50 es explícita y puede diferir de otras plataformas.

### Combinaciones técnicas locales (1.3.36)
backtest-service incorpora indicatorPresets, indicatorPreset, saveIndicatorPreset y deleteIndicatorPreset; preload expone únicamente estos métodos de investigación, protegidos por trustedFrame. Colección separada indicatorPresets dentro del mismo backtesting-research.json; perfiles/resultados se mantienen independientes. Preset={id,name,filters,createdAt,version:1}. No actualiza por ID ni nombre; duplicados rechazan sin escribir. Validación de parámetros inactivos conservados reutiliza validateFilters habilitando temporalmente solo el validador, sin simular ni activar la estrategia. Datos retornados/almacenados son copias JSON para evitar alias con resultados históricos. Guardado local electron-store, máximo100 y nombre1..80.
IndicatorPresets React/MUI se integra en BacktestTechnicalFilters; cargar invoca únicamente el setter de technicalFilters ya existente. Rechaza campos numéricos con edición inválida, informa estados/errores, confirma borrado y controla concurrencia/respuestas tras desmontaje. No dependencias nuevas; no cambios de señales, cálculos, búsqueda, trading, credenciales o alertas. Comparador futuro podrá usar snapshots sin referenciar presets mutables.

### Comparador de estrategias (1.3.37)
`backtest-comparator.js` valida variantes y límites, reutiliza `searchRobust` en modo interno `prepareOnly` para obtener ajuste/validación/sensibilidad/estrés sin abrir holdout. La búsqueda individual usa por defecto su calificador original y su mismo flujo; el comparador inyecta un calificador con máximo drawdown. Selección global por score de validación (retorno mínimo menos 0.5 × caída máxima), desempate por orden de variante, seguida de una única prueba final. Nunca selecciona mediante holdout ni prueba candidatos alternativos tras fallar.
`backtest-worker.js` carga una vez los históricos usando el mayor calentamiento técnico de las variantes. `backtest-service.js` expone IPC `compare` bajo el mismo control de origen, lock, tiempo y memoria de investigación. Checkpoints de variantes completas permiten guardar resultados `STRATEGY_COMPARISON` / `INCOMPLETE` al cancelar o fallar. No hay importaciones de servicios de ejecución ni envíos Binance autenticados.
React/MUI `BacktestComparator.js` presenta selección explícita de presets, límites por variante, máximo drawdown y ranking. Usa formulario de rangos existente con confirmación por carga total. Borradores locales `fs-backtest-comparator-v1`, `fs-backtest-comparison-search-v1`, `fs-backtest-search-mode`; resultados y snapshots en el almacén de investigación existente, máximo ocho resultados. Los presets y la búsqueda individual conservan sus propios datos. Cargar una variante solo modifica el borrador de investigación; no hay creación de alerta desde el comparador en esta etapa.

### Disparador independiente EMA (1.3.38)
ID `INDICATORS_EMA_CROSS`, versión1. `validateStrategy` exige EMA activada con regla CROSS; `validateFilters` conserva validación de períodos/temporalidad. `signals` reutiliza `technicalMask` causal de velas cerradas y sus filtros AND; interpreta bits LONG/SHORT directamente, sin requisito de variación. El motor de ejecución, grid, costos, funding y salidas simuladas no cambia. Rangos moveMin/windowMinutes/legacy omitidos por validateSearch para este ID; campos irrelevantes se normalizan sin modificar borradores UI. Search cache incluye ID/filtros como antes. Comparador agrega variante solo a presets CROSS activos; hasta302 variantes posibles (100presets×3+2sinindicadores), siempre worker único y2h global.
React/MUI añade selector, bloquea desactivar EMA/cambiar regla en modo independiente, permite editar períodos/timeframe y filtros extra. Preset incompatible falla sin cambiar formulario. No dependencias nuevas; backend Node/worker y almacén local de investigación existentes. `canCreateLiveAlert` mantiene prohibición para IDs distintos de Reversión, incluso si se quitaran filtros. Datos de trading y servicios autenticados no se modifican.

### Interfaz de investigación 1.3.42
SectionNavigation comparte la presentación de Configuración sin asumir rutas ni datos. BacktestStrategyGuide es una proyección SVG del borrador técnico: sin históricos, IPC, precios, cálculos de indicadores o estado de configuración propio. fs-backtest-guide-visible-v1 conserva únicamente la preferencia visual. Los resultados se montan al visitarlos y permanecen ocultos entre secciones para conservar gráficos; ResizeObserver omite tamaños cero. El borrador de nombre/selección de presets permanece en un ref de interfaz mientras se navega. Reglas y persistencia del motor se mantienen.

### Almacenamiento y observabilidad 1.3.44
backtest-storage mantiene archivesDirectory en el almacén de investigación, con ruta original como fallback. Las mutaciones comparten exclusión con el worker y su terminación. Rechaza enlaces en toda la ruta, prueba lectura/escritura y espacio antes de copiar, verifica hashes y nunca elimina el origen. Limpieza usa selección estricta ZIP/comprobante, token temporal de confirmación y revalidación previa; no recorre subcarpetas. IPC conserva control de origen y expone selector nativo/apertura de carpeta; Configuración conserva borradores hasta GUARDAR.

El worker publica metadatos de progreso independientes del texto y de nombres de presets. progressSnapshot valida contadores; la interfaz no estima porcentajes temporales. Los cambios en búsqueda/comparador agregan solo instrumentación.

recentExecutions mantiene una proyección limitada a veinte fills por entorno e ID/símbolo. REAL consume onAccountChanged sin nuevas consultas y resuelve niveles mediante IDs de órdenes del Grid; SIMULACIÓN proyecta fills confirmados y cierres existentes. La lista es independiente del historial persistido y nunca ejecuta comandos. NewsContext cancela su espera entre artículos con el mismo ciclo de cancelación de lectura; los fragmentos de un artículo siguen contiguos.


## Entrega 1.3.45 — vigilancia informativa y contabilidad realizada

- Avisos independientes de alta volatilidad con tres niveles, subidas/bajadas separadas, ventanas compartidas, supresión diaria argentina, luces persistentes acotadas y siete recursos Dalia. Sin rutas de ejecución real.
- Un único volumen de alertas tras GUARDAR; temas Azul nocturno y Verde esmeralda con previsualización.
- Historial por ejecución además de ciclos: PnL parcial/externo y comisiones conocidas sin duplicaciones; paginación incremental de descubrimiento de pares. Caché aislada por cuenta.
- Mercados: calendarios oficiales acotados, análisis histórico en worker reutilizando ZIP y anuncios oficiales WebSocket opcionales. Sin recuperación retroactiva garantizada de anuncios ni fechas efectivas inventadas.
- Módulos nuevos: realized-ledger.js, history-discovery.js, market-activity.js, market-activity-worker.js, binance-announcements.js, information-ipc.js; contextos VolatilityWatch/Announcements; componentes Markets, MarketSessions, MarketActivity, ActivityChart, BinanceAnnouncements y VolatilityWatch; servicios marketSessions, volatilityWatch, appearance y chartAppearance.
- Integración: main/preload, real-history/operational-store, backtest-service (solo worker de actividad), MarketContext, App/Navigation/Trading, OperationsSettings/Settings/News, Statistics/RealHistory y gráficos existentes.
- Límites: API reciente de ejecuciones de siete días más caché retenida; comisiones no USDT o recuperaciones parciales marcadas pendientes; calendarios 2026–2027 (LSE desde 31/08/2026); anuncios en vivo sin garantía de identidad ante cambios de título/fecha.
- Pruebas añadidas: market-information.test.js, MarketInformation.test.js, volatilityWatch.test.js y casos de servicio, interfaz y guardado manual. No se envían órdenes reales.


## Entrega 1.3.46 — indicadores, resultado abierto y Telegram

- RSI y Estocástico: límites numéricos y líneas arrastrables; ancho configurable. Solo visual, sin cambiar señales.
- Total flotante de posiciones alineado con Resultado / ROE, sin sumar porcentajes; sesiones cada cuatro horas.
- Anuncios oficiales: categorías independientes para mostrar/escuchar en Configuración; diagnóstico de recepción y filtros. Fuente en vivo, no descarga el historial de la web.
- Telegram: token cifrado en Windows, canal privado existente, guardado manual, opciones independientes de señales, volatilidad y ejecuciones REAL/SIM confirmadas. Cola acotada, deduplicación local y sin reenvío de resultados ambiguos. No modifica órdenes. Requiere vincular el bot desde Configuración → Telegram; no se publica nada durante las pruebas.
- Icono del canal disponible en branding/futurasignals-channel.png. No se cambia automáticamente la cuenta de Telegram.
- Módulos nuevos: telegram-service/ipc/executions, TelegramSettings/Bridge, AnnouncementSettings, OscillatorSettings, PositionSummaryBar y oscillatorLevels; integración main/preload, contextos y componentes existentes.
