# FuturaSignals — Prompt de reconstrucción y mantenimiento

Versión de referencia 1.3.76 · [Repositorio principal](https://github.com/fabianfabiani/futura) · rama main.

## Instrucción para la IA que reciba este documento

Actuá como desarrollador responsable de FuturaSignals. Si existe el repositorio, estudiá su código y sus pruebas antes de cambiarlo. No reconstruyas desde cero una función que ya funciona. Si se perdió el proyecto, utilizá esta especificación para reconstruirlo por etapas, empezando por simulación, persistencia y conciliación, y habilitando operaciones reales únicamente después de validarlas. Este documento describe el producto y las invariantes necesarias; no sustituye el código, los archivos multimedia, las dependencias bloqueadas ni los datos del usuario. No es posible reproducir exactamente el ejecutable o el historial con este texto solamente.

Este documento reemplaza como especificación vigente al texto histórico anterior, conservado únicamente como respaldo local. README.md resume la instalación y el uso. FEATURES y ARQUITECTURA contienen entradas históricas que pueden describir comportamientos superados. Ante contradicciones, contrastá el código actual, sus pruebas y las instrucciones más recientes del usuario; no combines algoritmos antiguos y nuevos.

## Comportamiento vigente que debe reproducirse

Este apartado tiene prioridad sobre descripciones históricas. Verificá cada flujo contra las pruebas de la rama entregada y conservá las claves de almacenamiento que ya usan las instalaciones.

### Capital · primera etapa

- Implementá una pestaña Capital con Resumen, Configuración e Historial. La integración usa Capital.js y CapitalRate.js, el puente restringido capitalPulse, capitalState y capitalSave en preload.js y main.js, y los módulos capital.js y capital-service.js en el proceso principal. Conservá las pruebas de capital.test.js y Capital.test.js. No envíes claves al renderer.
- Estado por identidad verificada de Binance y por instalación. Empezá pausado. Antes de habilitar la regla recurrente, obtené la confirmación del usuario en la app. Solo REAL con interfaz activa. La autorización persiste al reiniciar. La pausa no sube porcentajes ni abandona un envío incierto. No supongas sincronización entre PC.
- Base inicial con cuenta libre, resultados realizados desde el último objetivo y conciliación exacta en unidades de 10⁻⁸ USDT. Consultá el historial de ingresos de Futuros en intervalos cerrados sin solapamiento. Separá costos, funding, PnL, transferencias y otros movimientos. Conservá el déficit neto hasta su recuperación. Exigí igualdad entre saldo conciliado y billetera. Ante costos en otra moneda o datos incompletos, evitá distribuir y permití una nueva referencia con revisión expresa estando pausado y sin envíos pendientes.
- Valores iniciales configurables de meta 5 %, reserva 30 % sobre la ganancia efectiva acumulada, reducción 0,1 puntos por meta confirmada y mínimo 3 %. Por defecto elegí solo la estrategia general si es porcentual. Trasladá el porcentaje efectivo a la entrada automática después de esperar al motor, sin alterar órdenes abiertas, manuales, importes fijos o riesgo fijo. Permitir edición manual y presupuestos independientes por perfil. No agregar límites de pérdida diaria.
- Usá exclusivamente la ruta firmada de Binance para transferencia universal de USDT UMFUTURE_MAIN. Verificá permisos, identidad, saldo transferible, posiciones, órdenes convencionales y condicionales, y diario local. Compartí el bloqueo de mantenimiento con las entradas. Persistí la intención antes del POST. Nunca repitas un envío dudoso. Consultá el historial por ID, tipo, monto y tiempo, conservando enteros grandes. Registrá la reserva y la reducción una sola vez y conciliá el débito en la siguiente lectura. Una salida externa requiere revisión.
- Gráficos con mediciones reales de billetera y reservas históricas, sin inventar puntos previos. El historial muestra la reserva efectuada, sin atribuirle el saldo actual de Spot. La autorización de transferencia nunca autoriza una compra.

### Capital · oportunidades y compra Spot

- Integrá Spot.js en Capital.js con dos vistas y pausa independiente. Exponé solo spotState, spotSearch y spotSave sobre IPC confiable. El pulso de Capital informa si la app está abierta en REAL. El servicio principal spot-service.js conserva por identidad de cuenta el permiso recurrente, configuración, topes y gasto por fuente, intención pendiente e historial. Empezá sin pares, importes ni compras activas. Exigí autorización explícita para cada activación y para cambiar la fuente.
- spot-market.js analiza pares TRADING Spot USDT con LIMIT, 30 candidatos por volumen tras filtrar y hasta 12 pares elegidos. Para la compra analizá exclusivamente los autorizados. Elegí recuperación desde máximo de 24 h o impulso por variación de 24 h. Pedí suba y volumen USDT de la última vela cerrada de 15 min respecto del promedio de las 20 anteriores, datos continuos y precio que sostenga el cierre. La búsqueda no envía órdenes.
- spot-client.js limita el transporte a datos de mercado, cuenta, permisos, consulta por origClientOrderId y BUY LIMIT IOC Spot USDT. Verificá cuenta, reloj, saldo libre, permiso, capital reservado si corresponde, tope acumulado, espera por símbolo, lote, precio y nocional. No confundir reservas históricas con fondos segregados. Usá unidades enteras de 10⁻⁸. Un solo envío por nuevo cierre, vigencia de 150 s y desvío máximo sobre el cierre. No habilitar ventas, margen ni retiros.
- Persistí antes del POST. Conciliá resultados inciertos incluso al pausar o reiniciar, sin reenvío. Actualizá el gasto bruto por fuente solo con ejecuciones confirmadas, incluidas parciales. Mantené spot.test.js y Spot.test.js, el empaquetado y la validación de los tres módulos. No agregues datos de demostración a la aplicación.

### Reloj y terminal

- Usá `src/src/services/chartTime.js` en CandleChart, ambos gráficos de BacktestCharts y RadarObservation. Conservá los segundos Unix de series, eventos y marcadores. Aplicá Intl.DateTimeFormat con la zona predeterminada del sistema al eje y al cursor. Respetá segundos en observación y los cambios históricos de horario. Radar agrupa por medianoches locales, incluso en días de 23 o 25 horas. Las velas, los datos UTC de investigación y las firmas mantienen su tiempo original.
- Panel compacto con importe manual fijo expresado en nominal total para Orden única y Grid. Porcentajes y presupuestos automáticos conservan sus unidades. En Simular, G1 a mercado sigue el precio y los niveles arrastrados se fijan. Respetá exclusiones y eliminaciones al enviar. Revalidá saldo, límites, apalancamiento y contrato sin duplicar niveles ante respuestas lentas.
- Guardar protecciones cierra el editor tras validar. Mostrá inmediatamente los niveles solicitados diferenciando la confirmación de Binance. Conciliá en segundo plano y conservá la intención pendiente ante demoras. Validá tick de precio, identidad de posición y órdenes antes de sustituir una protección. TRAIL aparece solo cuando está activo y su stop protege ganancia estimada.
- En renovación de API validá permisos y cuenta antes de sustituir las claves locales. Usá credential-vault y account-recovery. Conservá cierres por conciliar, revisá pendientes en segundo plano y mostrá el diagnóstico. Las claves son independientes por PC.

### Alertas y control por par

- El scanner admite 1 h, 4 h, 12 h, 1 d, 2 d, 3 d y 4 d con cachés independientes. El menú contextual comparte reglas con Config. alertas. Solo LONG y Solo SHORT se excluyen por perfil. Lista blanca omite mínimos de precio y volumen. No automático bloquea entradas automáticas globalmente. Respetá reservas exclusivas aunque estén apagadas.
- Reversión y Momentum LONG usan estrategias por alerta. Al elegir Momentum precargá subida del 10 % desde el mínimo en 5 min, precio mínimo 0,001 USDT, volumen 24 h de 10 a 15 M USDT, relativo 2×, compras agresivas 55 %, desvío máximo 0,5 %, vigencia 8 s y ruptura del máximo anterior. Respetá perfiles guardados. El editor debe señalar en rojo cada error, mostrar el rango y enfocar el primero. Verificá vigencia entera de 1 a 15 s y ventana de 1 a 60 min, incluidos los límites.
- Conservá la prioridad de pares exclusivos y luego las reservas Momentum explícitas o por filtros. Validá la señal con momentum.js antes del envío. Las alertas nuevas Momentum o convertidas quedan apagadas. Exigí estrategia propia, presupuesto y SL. Valores iniciales de estrategia en strategyProfiles.js, con margen aislado, 1x, un puesto, sin grid y bloqueo tras cierre. No habilites un presupuesto de riesgo con grid. Conservá el límite de posiciones general.
- Reducción defensiva REAL en DefenseSettings.js desde Estrategia y por posición. Apagada por defecto. Permití B, C o ambas, tres pasos editables por modalidad y un límite conjunto editable del 60 %. Por defecto esperá el llenado y la conciliación de todas las reentradas vigentes, ignorando niveles cancelados confirmados. Si se desmarca, cancelá el grid administrado ante una señal y verificá cancelaciones, identidad, promedio y nueva marca antes de recortar. Ante incertidumbre, esperá.
- B sigue el extremo adverso y reduce en retrocesos configurados mientras el precio siga en contra. Mantené el cálculo anterior sobre el remanente para B ya activa sin el nuevo esquema hasta editar. Para las reglas nuevas fijá la cantidad previa al primer cierre. Cada paso de B cierra un porcentaje de esa referencia. C usa objetivos acumulados sobre la misma referencia. Umbrales iniciales del 1 %, 2 % y 3 % del saldo USDT de Futuros al habilitar C en la posición, cierres del 20 % por paso. Descontá lo ya ejecutado por ambas modalidades. Ante coincidencias tomá el mayor objetivo y limitá el total antes de redondear al lote.
- En defense-loss.js reconstruí la posición en One-way desde la última apertura con userTrades y funding del par en USDT. Resultado neto = realizado menos comisiones más funding más PnL abierto según precio de marca. Si faltan datos, suspendé C sin bloquear B. En defensive-reduction.js registrá intención, pasos confirmados, saldo y cantidad por cuenta y ciclo. En demo-orders.js usá la ruta MARKET reduceOnly, actualizá TP, SL y trailing, verificá parciales e incertidumbre sin reenvío. Ejecutá defensive-reduction.test.js y PositionConfiguration.test.js.

### Intercambio de alertas y recuperación de noticias

- Implementá el contrato JSON `FuturaSignals.backtest-alerts` versión 1 en portableAlerts.js. Exportá desde Config. alertas una selección de exclusivas con presupuesto editado, sonidos y restricciones de dirección. Un candidato aprobado compatible también se exporta directamente con el presupuesto original. Excluí credenciales, IDs de cuenta, estados activos, sesiones, historiales y resultados.
- Al importar, validá el archivo completo (hasta 2 MB y 1000 pares), reconstruí mediante candidateAlert y exclusiveBudget y rechazá reglas incompatibles. Presentá una vista previa. Tras confirmación agregá solo pares elegidos sin exclusiva previa, con IDs locales nuevos y enabled en falso. Persistí una vez mediante MarketContext. No emitas órdenes ni actives escaneo. Mantené las preferencias globales de destino.
- Radar usa radar-worker.js y radar-engine.js para separar seguimiento y estadísticas de la operatoria. Cubrí listados de futuros, Spot y Pre-Market, agenda, exposición, máximos, retrocesos y exportación CSV. Los gráficos utilizan exclusivamente observaciones disponibles. Diferenciá los contratos sin anuncio verificado.
- Combiná el WebSocket oficial con el directorio público de Binance al iniciar y periódicamente. Recuperá hasta diez artículos por categoría, deduplicá por código o fecha y título, conservá enlaces y consultá el cuerpo antes de inferir eventos. No reproduzcas avisos antiguos. Mostrá las tres publicaciones recientes en Resumen y el historial filtrable en Anuncios.

### Entrega y comprobación

Conservá un README.md único, sin historial de actualizaciones. Incluí PROMPT-RECONSTRUCCION.md en Git y en la carpeta y ZIP de Windows. Probá el cruce de medianoche local, la importación con pares repetidos, presupuesto modificado y archivo inválido, la ausencia de activación y el comportamiento de Radar sin credenciales. Revisá que los archivos empaquetados coincidan con las fuentes. No confundas las pruebas automáticas con una validación en cuenta real.

## Propósito y límites

Aplicación de escritorio Windows x64 para observar Binance USD-M Futures, detectar alertas, operar manualmente o con automatización, analizar operaciones, investigar estrategias por backtesting y recibir noticias. Interfaz en español, compacta, adaptable, con temas oscuros y variantes de apariencia. No utiliza IA externa para decidir entradas o seleccionar candidatos. No promete rentabilidad, ejecución inmediata ni disponibilidad continua de servicios externos.

Operar, Alertas, Estadísticas, Alertas no ejecutadas, Config. alertas, Configuración, Backtesting, Mercados y Ayuda son secciones independientes. Mantener parámetros reales, preferencias, plantillas, historial y compatibilidad de datos. No sustituir configuraciones por valores ilustrativos ni activar automatización al migrar datos.

## Tecnología y arranque

- Proceso principal Electron/Node: `main.js`. Ventana con `nodeIntegration:false`, `contextIsolation:true`, `sandbox:true`. El renderer no recibe secretos ni acceso arbitrario a archivos.
- Puente IPC permitido explícitamente: `preload.js`. Validación del origen con `trusted-interface.js`. No crear un IPC genérico para ejecutar comandos o solicitar URLs arbitrarias.
- React 18, React Router 6, Material UI 5, Emotion y react-scripts 5 en `src/`; aplicación React dentro de `src/src/`, recursos en `src/public/` y salida en `src/build/`.
- Gráficos interactivos Lightweight Charts 5.2.0. Conservar adaptación, intervalos, indicadores, marcadores, líneas y rango visible; no reemplazar un gráfico ampliado por una captura estática.
- Electron 44.4.3, electron-builder 24.9.1 declarado (resolución exacta en package-lock), electron-store 8 y ws 8. Los lockfiles son la fuente de versiones reproducibles: no instalar automáticamente las últimas versiones.
- Datos numéricos monetarios: emplear las funciones existentes con enteros escalados BigInt para riesgo, cantidades y redondeos, respetando tickSize/stepSize. No introducir conversiones flotantes que modifiquen envíos financieros.
- Voces: Web Audio y grabaciones locales para alertas. Noticias utilizan servicios existentes de traducción/síntesis; algunas funciones requieren red. La voz aprobada es Microsoft es-MX-DaliaNeural, llamada Dalia en el código.

Instalación en un checkout limpio: `npm ci` en raíz y `npm ci --prefix src`. Desarrollo: `npm run dev`; el proceso REAL debe usar recursos locales empaquetados. `npm test` ejecuta pruebas Node; las pruebas React se ejecutan con react-scripts, CI=true, sin watch. `npm run release:win` ejecuta pruebas backend, frontend, build y empaquetado Windows. No compilar utilizando claves reales en variables de entorno. `scripts/release-windows.js` limpia variables FUTURASIGNALS_ de su entorno de construcción.

## Mapa de módulos

| Área | Archivos principales |
| --- | --- |
| Red y cuenta Futures | binance-demo.js, futures-environment.js, futures-user-stream.js, futures-price-feed.js, futures-account-events.js |
| Órdenes y conciliación | demo-orders.js, demo-risk.js, leverage-plan.js, demo-diagnostics.js |
| TP/SL, trailing y ediciones | demo-protection.js, futures-trailing.js, external-order-edits.js |
| Grid | dca-plan.js, dca-state.js, grid-execution.js, native-grid.js |
| Automatización | automatic-trading.js, context/AutomaticTradingContext.js, context/MarketContext.js |
| Almacenamiento y claves | operational-store.js, credential-vault.js |
| Historial y ejecuciones | real-history.js, realized-ledger.js, history-discovery.js, chart-executions.js |
| Simulación | context/TradingContext.js, servicios de contabilidad y grid en src/src/services |
| Backtesting | backtest-engine.js, backtest-data.js, backtest-search.js, backtest-worker.js, backtest-service.js, backtest-storage.js |
| Estrategias e indicadores | backtest-strategies.js, backtest-indicators.js, backtest-comparator.js |
| Interfaz de investigación | Backtesting.js, BacktestSearch.js, BacktestComparator.js, BacktestCharts.js, BacktestDiagnostics.js |
| Noticias y anuncios | news-service.js, news-ipc.js, binance-announcements.js, information-ipc.js |
| Avisos externos | email-service.js, telegram-service.js, telegram-ipc.js, telegram-executions.js, cycle-notifications.js |
| Celebraciones | celebration-service.js y recursos configurados por el usuario |
| Iconos | asset-icons.js, components/PairLabel.js, services/coinIcons.json, public/coin-icons/ |

Los paths de componentes y contexts de la tabla son relativos a `src/src/`. Consultar imports actuales para reconstruir sus dependencias; no asumir que un nombre histórico es una API vigente.

## REAL, SIM y credenciales

Distinguir operación simulada en la interfaz, cuenta real y entorno de pruebas de Binance. `futures-environment.js` determina endpoints y nombres de journals. Las claves se guardan cifradas por `safeStorage` de Electron para el usuario de Windows. No incluir claves, contraseñas Gmail, tokens Telegram, journals privados ni secretos en GitHub, logs o archivos de prueba. Copiar el ejecutable a otra PC no garantiza poder descifrar las claves de la anterior.

`credential-vault.js` valida y vincula credenciales a una huella y revisión; cambiar de cuenta no puede mezclar órdenes, posiciones, historial ni consultas en vuelo. La autenticación se comprueba contra Binance: un saldo viejo visible no demuestra conexión actual. Los errores -2015 requieren revisar permisos de Futures/IP/clave, no suprimir validaciones.

Almacenamiento habitual: `app.getPath('userData')`, normalmente `%APPDATA%\futurasignals` en Windows. La instalación portable no necesita administrador, pero portable significa ejecutable transportable, no que todo el estado se escriba junto al EXE. El usuario conserva JSON, caches y claves en su perfil. Respetar cualquier ruta configurable de históricos de backtesting.

## Invariantes del motor real

1. Persistir identificador e intención antes de cada envío. Un timeout o respuesta ambigua NO autoriza repetir un POST. Consultar el identificador original.
2. Mantener exclusión entre mutaciones de cuenta y reservas. No paralelizar entradas de distintos pares sin rediseñar y probar la coordinación de presupuesto y journals.
3. Las lecturas independientes pueden solaparse, pero todas las validaciones necesarias deben terminar antes de enviar órdenes. Respetar pausa de Binance, Retry-After, 429/418 y rechazos definitivos; no usar bucles agresivos.
4. Revalidar posición, saldo, modo de cuenta, contrato, cantidad, precios, comisiones, apalancamiento, margen y exposición completa del grid antes de entrar. Mantener el presupuesto elegido y número de órdenes; no reducirlos silenciosamente para forzar una operación.
5. El apalancamiento máximo solicitado y el efectivo confirmado son valores distintos, persistidos por símbolo junto al margen. Evaluar descendiendo desde el máximo solicitado hasta 1x según tramos y exposición, incluyendo reentradas y movimiento adverso SHORT. No probar apalancamientos enviando órdenes. Confirmar los cambios en Binance antes de continuar. No cambiar apalancamiento en símbolos con exposición/órdenes/grid activo.
6. Presupuesto de grid es TOTAL: entrada G1 más todas las reentradas. USDT fija importe; PERCENT toma el saldo disponible REAL o SIM una vez al abrir cada ciclo y lo reparte según factor. No recalcular ese presupuesto en cada reentrada.
7. TP y SL son opcionales cuando el usuario los desactiva. No imponer un SL por defecto durante validación ni cambiar su lógica al activar trailing. Distinguir TP fijo, activación de trailing y callback.
8. Una entrada confirmada con protecciones o grid incompletos conserva trabajo de recuperación duradero. Nunca anunciar un grid completo si faltan niveles; tampoco volver a enviar G1 para recuperarlo.
9. Una modificación de precio conserva la cantidad de la orden. Ediciones condicionales pueden necesitar cancelar/reemplazar, con identidad y estado del reemplazo verificados. Un resultado incierto bloquea la repetición de esa mutación.
10. La disponibilidad de red y los límites de Binance impiden garantizar latencia cero o ejecución de cada alerta. Mostrar motivos y tiempos de aceptación, cola, preparación, envío, confirmación y despliegue de grid.

### Estados y recuperación

`demo-orders.js` mantiene un pendiente global para envíos inciertos y registros históricos. `FILLED`, `CANCELED`, `EXPIRED` y rechazos definitivos requieren evidencia coherente. Los IDs, símbolo, lado, tipo, reduceOnly y cantidades deben coincidir al conciliar. Las respuestas de otra cuenta/orden no sirven.

Un envío no encontrado (-2013) no se borra inmediatamente. La recuperación existente requiere consultas separadas, antigüedad mínima, identidad de credenciales, historial verificable y ausencia de posición y órdenes normales/condicionales. Un cierre archivado como `RECONCILED_FLAT` conserva `historicalOutcome:UNKNOWN`: se conoce que ya no hay exposición pendiente, no cómo se ejecutó históricamente.

Corrección 1.3.58: conciliar el envío pendiente antes de ceder prioridad a señales o trailing que están bloqueados por ese mismo pendiente. La preparación automática consulta el pendiente en lugar de rechazarlo indefinidamente con un mensaje genérico.

Corrección 1.3.59: un trailing `CLOSING/REVIEW` cuyo closeId corresponde a un `CLOSE RECONCILED_FLAT` puede finalizar solamente si coinciden ciclo, par, cuenta, revisión, dirección y cantidad, no hay posición actual y su protección está cerrada. No atribuir un fill ni beneficio al cierre desconocido. Debe reparar también registros antiguos al monitorizar/reconciliar. Mantener pruebas del caso UAIUSDT.

### Grid y trailing

Los grids nuevos de ejecución EXCHANGE colocan LIMIT GTC nativas en Binance después de confirmar G1 y sus protecciones. Niveles independientes prepresupuestados se envían en lotes limitados; cada nivel conserva clientOrderId y estado. Ante un envío desconocido se consulta; no se duplica. No convertir automáticamente antiguos grids locales ni borrar sus registros.

Los fills, incluidos parciales o varios simultáneos, se concilian con la posición y actualizan TP/SL/trailing del ciclo. Al cerrar deben cancelarse reentradas restantes. Binance no liga automáticamente estas LIMIT al cierre de posición: la limpieza y trailing local requieren app abierta y conexión. Documentar esa limitación; no ocultarla.

Trailing almacena ciclo, dirección, cantidad, promedio, versión de posición, activación, callback, mejor precio y estados WAITING/ACTIVE/TRIGGERED/CLOSING/REVIEW/FINISHED/STOPPED. Un mejor precio no se pierde en una edición compatible. Una posición nueva no hereda un cierre incierto del ciclo anterior.

## Operar e interfaz

- Scanner con búsqueda y borrado por X; filas de pares seleccionables, cotización, variación y filtros existentes.
- Gráfico interactivo con velas, intervalos, volumen, RSI, Estocástico y herramientas. Ajustes de indicadores editables; diálogo arrastrable. Pantalla completa conserva herramientas y estado, salida con Escape.
- Vista por par/intervalo: recuperar rango exacto si sigue siendo del mismo día local y fue visto en las últimas dos horas. Vista vieja/sin fecha abre en última vela conservando zoom horizontal y autoescala vertical. Espacio derecho aproximado de 17%, adaptable a etiquetas. Datos nuevos no deben sacar al usuario del historial.
- Panel manual: Entrada arriba, cuatro pestañas Orden única / Grid / TP–Trailing–SL / Plantillas, botones LONG/SHORT y cierres abajo. Orden única parte de Mercado y USDT pero permite cambio manual posterior a porcentaje. Precio de entrada oculto para Mercado.
- Plantillas guardan configuración completa de grids: entrada, cantidades, separación, factor, TP/SL/trailing; no crear plantillas de orden única. Lista visible seleccionable y borrado individual.
- Configuración de posición abierta permite TP por precio o ganancia USDT BRUTA. Convertir objetivo con cantidad y promedio actuales, lado y tick del contrato. No confundir bruto con neto tras comisiones/funding. Revalidar cambios de posición sin perder la intención editada; reintentar solo errores preenvío conocidos, nunca un POST ambiguo.
- Última alerta incluye LONG/SHORT y par; pulsar cambia el gráfico. Éxitos del ticket desaparecen aproximadamente a los tres segundos. Errores de operaciones deben seguir accesibles en diagnóstico.
- Controles discretos de visibilidad para paneles; ocultarlos incluye todos sus botones. Ojo de saldo oculta equivalentes sensibles, incluido Disponible, sin ocultar PnL operativo necesario. Formato de saldo no cambia cálculos.
- Estadísticas conservan período elegido, no navegan al futuro y ofrecen medición independiente desde reset sin destruir historial.
- Historial distingue fills, ciclos y resultados realizados internamente, sin doble contabilización. Mostrar tamaño cerrado, comisiones, dirección, cantidades, tiempos y datos faltantes. Actualizar por eventos con respaldo de fondo, sin bloquear órdenes ni afirmar completitud cuando faltan ejecuciones.

## Alertas y automatización

MarketContext y servicios de mercado detectan señales con reglas actuales de ventana/dirección/precio/volumen, precarga y diagnóstico de elegibilidad. Conservar la estrategia de reversión o el tipo explícitamente soportado. No cambiar de estrategia para producir más operaciones.

El volumen mínimo común se aplica a las alertas según la configuración vigente. Alertas exclusivas por símbolo tienen prioridad sobre generales para ese símbolo. Una alerta promovida desde candidato conserva estrategia y referencias de investigación; la modificación de presupuesto se aplica a posiciones nuevas, no reescribe el backtesting original.

La lista `No automático` permite señales y operación manual, pero excluye envíos automáticos del par. Al anunciarla, pronunciar con Dalia: `LONG AZTECUSDT, MANUAL` o `SHORT ... , MANUAL`. La implementación local deletrea el ticker para evitar ambigüedad; usa tokens Dalia y `sounds/information/manual-short.mp3`. No agregar `Alerta` ni `operar en forma manual`. Respetar sonido/volumen del usuario.

Las alertas de alta volatilidad son informativas, con porcentajes distintos para subidas/bajadas y niveles 1/2/3. Deben persistir en Alertas, tener indicadores claros y avisos configurables, sin convertirse por sí mismas en órdenes.

El automático conserva cola limitada, deduplicación por señal/par, límites de antigüedad y controles de exposición. Todo intento aceptado debe terminar registrado como ejecutado, omitido o revisión con motivo. Un fallo de símbolo no revoca por sí mismo toda la sesión, pero un envío ambiguo no se ignora para operar a ciegas. La conciliación de incertidumbres debe tener prioridad para evitar bloqueos circulares.

## Configuración y persistencia

Secciones de Estrategia, Sonidos, Conexión y diagnóstico, Apariencia y extensiones existentes (noticias/anuncios, email, Telegram, fuentes). Mantener los nombres reales del código. La edición de formularios permanece en borrador y se confirma con GUARDAR; cambiar de subsección no pierde cambios, salir con pendientes ofrece guardar/descartar/cancelar. Acciones explícitas de verificación/conexión son distintas de editar una preferencia.

Controles numéricos aceptan coma/punto decimal y flechas con pasos apropiados sin truncar 0,65 o 0,02. No colocar steppers en saldo de solo lectura. Mantener cuatro tarjetas de estrategia siempre abiertas y un botón de guardar, sin copiar valores de capturas. Respetar `prefers-reduced-motion` en animaciones.

No cambiar parámetros reales ni aplicar migraciones destructivas al abrir una versión. La migración anterior de máximo solicitado a 10x ya tiene marcador persistido: no volver a imponerla en cada inicio ni modificar apalancamiento efectivo de posiciones abiertas.

## Backtesting e investigación

Los módulos de investigación están separados del motor REAL. No usan claves ni envían órdenes. `backtest-service` coordina trabajos y worker_threads. El worker de backtesting tiene límite de heap configurado de 768 MB y entorno sin credenciales; el de actividad de mercado usa 512 MB. Estos límites no describen el consumo total de Electron ni garantizan ausencia de carga CPU.

Flujo: Datos comunes (par, rango, dirección, capital, presupuesto fijo o porcentaje, apalancamiento y costos), Prueba manual, Búsqueda automática, Resultados y Perfiles/presets. Estrategias existentes: volatilidad con Reversión, volatilidad con Continuación e indicadores independientes con cruce EMA como primer disparador. RSI, Estocástico, ATR y Bollinger se configuran según el rol implementado; ATR no debe convertirse en disparador direccional por accidente. Temporalidad seleccionable, sin mirar datos futuros.

- Históricos Binance vía `backtest-data`, cache reutilizable, validación de archivos y períodos. Faltantes o descargas fallidas deben mostrarse, no rellenarse con precios inventados.
- Presupuesto PERCENT usa capital disponible al comenzar cada ciclo, permitiendo composición de resultados; reentradas del mismo ciclo comparten presupuesto fijado. USDT fijo mantiene el modo anterior.
- Búsqueda reproducible con máximo manual 2.048 y predeterminado de nuevas búsquedas 1.024. Conservar valores guardados. Confirmación adicional sobre 256 no es un límite oculto de búsqueda.
- Autocompletar usa estadística determinista del período de ajuste únicamente. Nunca estudiar validación/prueba final para recomendar rangos. Campos actuales: minVolume, moveMin, windowMinutes, orders, step, factor, tp, sl, trailing, callback. Volumen UI en millones USDT versus motor en unidades debe convertirse exactamente una vez. No reintroducir maxHours eliminado del formulario de búsqueda.
- Comparador Reversión/Continuación y variantes de indicadores conserva búsqueda individual. Límite obligatorio de caída del comparador no cambia los criterios de la búsqueda individual. No sumar resultados de simulaciones independientes como una cartera real.
- Separar ajuste, validación y prueba final. Mantener recorridos/modelos conservadores para ambigüedad intravela. Un candidato que pasa controles no es garantía de ganancias futuras.
- Resultados persistentes identifican candidatos aprobados, parámetros, costos, capital/presupuesto original, métricas y gráficos de precio/patrimonio. Diagnóstico agrupa pérdidas/ganancias, dirección, motivo y nivel grid, evitando contar reentradas como ciclos independientes.
- Presets de indicadores: guardar, cargar y eliminar. Cancelación y concurrencia respetan el coordinador de trabajos; ningún trabajo se inicia automáticamente al autocompletar.
- Promover candidato a alerta solo para estrategias soportadas por `canCreateLiveAlert`; no activar en REAL una estrategia experimental porque exista en simulación. Continuación/indicadores independientes no se habilitan implícitamente por este documento.

## Noticias, voz y comunicaciones

Noticias de CriptoNoticias, Reserva Federal y anuncios Binance según selección del usuario. Filtrar categorías, traducir al español donde corresponda, conservar lectura continua y espera configurable entre noticias. Noticias nuevas de Binance pueden anunciarse con frase corta. No leer backlog antiguo como noticia nueva al iniciar. Las alertas operativas tienen prioridad sobre lectura de noticias; no deben cortarse ni mezclarse arbitrariamente.

Email para alta volatilidad: Gmail/SMTP con configuración del usuario, credenciales protegidas, par, porcentaje, nivel y hora. Registrar tiempo de evento/envío y respuesta. Aceptación SMTP no equivale a entrega final: rebotes/timeout del servidor destinatario pueden demorar o impedir recepción.

Telegram separa destino de señales y destino de cierres (canales configurados, potencialmente privados por invitación). Un bot con permisos publica; no crear otro bot solo porque haya dos canales. Configurar destinos independientemente y deduplicar mensajes. Cierres incluyen par, dirección, porcentaje, resultado y símbolo verde/rojo según neto. No publicar información privada accidentalmente.

Celebraciones: archivos de video del usuario asociados G3…G8; usar G8 para superiores. Solo al cerrar completamente un ciclo con ganancia neta y nivel ejecutado correspondiente; no por tocar un precio ni por cierre parcial. La animación nunca bloquea red u órdenes. Video de introducción existente como recurso empaquetado.

## Iconos de activos, implementación 1.3.60

Reutilizar PairLabel, 20 px, alineado, espacio reservado, símbolo visible y colores heredados del tema. Usar iniciales si no existe identidad fiable o falla la imagen. Mostrar en scanner/listas, alertas, gráfico Operar, posiciones, historial, ejecuciones y resultados/perfiles de backtesting donde corresponda.

La URL sugerida `/bapi/asset/v1/public/asset-service/product/currency` fue evaluada: devuelve catálogo principalmente fiduciario, con `pair`, `symbol`, `fullName`, `imageUrl`, `displayName`; no proporciona un catálogo completo de contratos Futures. No asignar imágenes de divisas a criptoactivos por coincidencia textual.

Fuente usada: `https://www.binance.com/bapi/asset/v2/public/asset/asset/get-all-asset`, campos `assetCode`, `logoUrl`, combinados con `baseAsset` de `/fapi/v1/exchangeInfo`. Es un endpoint web no contractual y la cobertura es parcial. Duplicados con URLs diferentes se descartan. `ALIASES` contiene equivalencias explícitas para multiplicadores conocidos; nunca quitar números indiscriminadamente. Activos nuevos sin coincidencia quedan en iniciales.

Respaldo CoinGecko: IDs explícitos en `GECKO` y `/api/v3/coins/markets` solo cuando falta logo Binance; no resolver por símbolo ambiguo. Actualmente se intenta acceso público sin clave, sujeto a límites y disponibilidad. No exigir ni incrustar credenciales. El catálogo local `coinIcons.json` y SVG empaquetados siguen siendo respaldo para activos conocidos.

`asset-icons.js` ejecuta consultas y descargas Node; IPC `futura-icons:get` acepta solamente símbolo validado y verifica origen. URLs de imágenes HTTPS con hosts permitidos; rechazar redirecciones, HTML y SVG remotos, limitar a 512 KiB e identificar PNG/JPEG/WebP por firma. Los SVG locales siguen permitidos porque son recursos distribuidos y revisados.

Cache `%APPDATA%\futurasignals\asset-icons-v1`: catalog.json y archivos .img con nombre SHA-256 del símbolo. IO asíncrono, actualizaciones por archivo temporal/rename, imagen persistente reutilizable sin red. Catálogo como máximo cada 24 horas; consulta de metadatos para símbolos nuevos limitada a una cada 15 minutos. Dos tareas simultáneas como máximo, deduplicación por símbolo, timeout 8 s, un reintento de transporte y sin insistir en HTTP 429. La red de iconos cede mientras `orders.isPriorityBusy()`. El renderer solicita solo etiquetas visibles, comparte solicitudes y reserva dimensiones. No requiere pantalla de configuración y no toca cálculo ni ejecución financiera.

## Recursos, rendimiento y recuperación de instalación

La app mantiene renderer, main, GPU y workers: consumo de RAM de Electron no equivale a fuga. Medir CPU/RAM, frecuencia de snapshots, tamaño de journals, cache y renderizados antes de atribuir lentitud al hardware. Backtesting activo consume recursos; no crear workers ni recalcular búsquedas al permanecer inactivo. Operaciones, cierres y conciliación deben preceder descargas decorativas/historial masivo.

Respaldar código, ambos lockfiles, src/public (sonidos/iconos/video), scripts, documentación y datos del usuario por separado. No subir backups privados a GitHub. Detener coordinadamente la app antes de restaurar journals; nunca sobrescribirlos mientras una instancia opera. No borrar `pending` para desbloquear: conciliar contra el exchange con identidad de cuenta. En máquina nueva, reconectar API localmente y verificar posiciones/órdenes antes de activar.

Un prompt no recupera claves, contratos eliminados, fills ya fuera de retención, archivos multimedia perdidos ni valores privados. No inventar información ausente. Si se perdió un journal, reconstrucción de exposición exige confirmar cuenta, posiciones y órdenes reales; no reenviar la estrategia anterior.

## Validación y entrega obligatorias

1. Inspeccionar rama, diff y versión; conservar cambios del usuario. No tocar userdata para hacer pasar pruebas.
2. Pruebas Node con clientes simulados: cantidades y redondeos, presupuesto USDT/PERCENT, LONG/SHORT, mínimos, tramos, cambio de precio/saldo, posiciones existentes, grid parcial, red/429/-2013, cambio de credenciales, cierres ambiguos y conciliación sin reenvío.
3. React: formularios, cambios pendientes, navegación de alertas, rango de gráficos, iconos/fallback/cambio de símbolo, sonido manual exacto, temas y accesibilidad básica.
4. Backtesting: determinismo, separación temporal, límites 1.024/2.048, cancelación, presets, comparador y compatibilidad de resultados guardados. Una mejora visual no cambia métricas.
5. Iconos: catálogo parcial, ambigüedad, multiplicadores, símbolo desconocido, red fallida, caché tras reinicio, tamaño/tipo de imagen, concurrencia y prioridad de trading.
6. Ejecutar release:win con tests y build estricto. Verificar hashes del ZIP/manifest y contenido del app.asar frente a fuentes y recursos. Nunca afirmar validación autenticada si solo se usaron mocks.
7. Incrementar versión raíz/lockfile, documentar cambios, mantener módulos nuevos en package.build.files y runtimeFiles de release. El portable resultante es FuturaSignals.exe dentro de la entrega versionada; aquí se copia como `D:\FuturaSignals-<versión>-portable.exe` y se actualiza el acceso directo existente sin abrir/cerrar sesiones operativas.
8. Subir cambios a GitHub cuando el usuario lo autorice. Informar archivos, pruebas, limitaciones, si necesita reiniciar y qué no se comprobó en vivo. No presentar una prueba automatizada como garantía de ausencia de fallas financieras.

## Orden recomendado si se reconstruye desde cero

Primero persistencia, modelos y pruebas; después cliente público y UI solo lectura; luego SIM, gráfico y alertas; después cliente autenticado solo lectura y conciliación; posteriormente órdenes manuales y protecciones con exchange simulado; luego grids y automático; finalmente investigación, noticias, canales y elementos visuales. No habilitar todas las funciones reales de golpe. Comparar cada etapa contra las invariantes anteriores y casos de regresión incluidos en el repositorio.

### 1.3.61 — Estadísticas por período
- Rentabilidad sobre capital actual: resultado realizado neto del día/semana/mes dividido por wallet USDT REAL o saldo SIM actual; sin denominador válido se muestra —. No confundir con retorno sobre capital inicial histórico.
- Operaciones cerradas cuenta ciclos completos, sin duplicar fills, reentradas ni reducciones parciales. Conserva curva y métricas existentes.
- Regresión de elegibilidad: precio mínimo y volumen se aplican conjuntamente; bajar precio no agrega pares que no superen volumen.
