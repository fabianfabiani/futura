> Especificación vigente y guía detallada de reconstrucción (07/12/2026): [PROMPT-RECONSTRUCCION.md](PROMPT-RECONSTRUCCION.md). Los apartados antiguos siguientes son históricos.

# FuturaSignals · estado actual

Las funciones vigentes están en [FEATURES.md](FEATURES.md). La actualización del 19/10/2026 amplía texto y barras de posiciones, restaura el porcentaje de progreso, actualiza liquidación sin esperar órdenes, añade sonido de entrada REAL confirmada, organiza las pantallas de configuración y anima Escaneando en ambos sentidos. Ayuda explica la diferencia entre activación del trailing y cierre.

Las secciones siguientes son el registro histórico de desarrollo: describen el comportamiento de cada entrega en su fecha y pueden haber sido reemplazadas por cambios posteriores.

# Posiciones compactas y configuración por posición (18/10/2026)

Operar usa filas de 36 px con Posición, PAR, Cantidad, Entrada, Marca, Distancia, Liquidación, Margen, Resultado/ROE y Riesgo. SHORT rojo, LONG verde y pares blancos. Los iconos de monedas se distribuyen localmente; cuando no hay logo se muestran iniciales. Se retira Entradas/comisiones de la tabla principal. La cruz roja conserva el cierre completo; Configurar abre los ajustes de esa posición, independientemente del par mostrado en el gráfico.

Configurar permite activar/desactivar y ajustar TP, SL y trailing. También muestra equilibrio, margen, liquidación, riesgo y resultado bruto estimado por protección. Solo se envían los campos modificados; no se cambia la cantidad ni las reentradas. Cambios en la posición o las órdenes obligan a reabrir el formulario. Ante un envío incierto se conserva el estado para conciliar y no se repite el envío. El trailing activo conserva su mejor precio al modificar sus porcentajes. Las protecciones externas mantienen sus atributos y cantidad mediante el motor de edición existente.

El gráfico acompaña la altura del divisor principal. Historial y Ejecuciones mantienen encabezados fijos, sin leyendas ni botones de refresco; los avisos de error o datos incompletos se conservan. Ejecuciones se actualiza con eventos de cuenta y consulta de respaldo cada 15 segundos mientras la pestaña está abierta. El puente de Electron ahora entrega el contenido normalizado de los eventos privados al renderer, además del estado de conexión.

# Optimización del motor y WebSocket (18/10/2026)

Se mantiene un solo programa. Los eventos privados confirmados de órdenes y posiciones actualizan la pantalla sin esperar al refresco REST. Se deduplican ejecuciones y se conservan los eventos que llegan durante una consulta; al reconectar se reconcilia con Binance. Disponible, margen y liquidación siguen dependiendo de los datos completos de la cuenta, sin inventar valores a partir de eventos parciales.

El registro operativo se lee desde memoria; intenciones de orden y cambios de estado críticos conservan escritura atómica antes del envío. El historial cerrado pasa a un archivo independiente, importado al primer inicio. No se cambian ni borran órdenes existentes. Las consultas de historial se hacen en secuencia y ceden prioridad a las operaciones. El trailing persiste activación, máximo/mínimo favorable y disparo, pero no escribe por cada precio sin cambios.

Las reentradas del grid se envían en grupos de hasta tres solicitudes independientes, cada una con su intención guardada. Ante una respuesta incierta no se repite el envío: se esperan las respuestas del grupo y se concilian/cancelan por identificador. El mantenimiento utiliza observaciones WebSocket recientes, conserva consultas de verificación para modificaciones y cancela la caché al desconectarse.

El automático tolera hasta 30 segundos sin heartbeat de interfaz; cierre de aplicación, cambio de cuenta o una operación incierta conservan su parada. automaticSessionEvents registra el motivo (hasta 100 eventos/10 días). automaticHistory incluye alertAt y timings preparedAt, sentAt, acknowledgedAt para separar espera, preparación y respuesta. La vigencia de la señal sigue siendo 15 segundos.

Medición sintética local: scripts/benchmark-runtime.js, sin datos privados ni conexión a Binance. Esta medición no representa latencia de ejecución real. La entrega requiere comprobar la respuesta autenticada durante el uso; las pruebas automatizadas no envían órdenes.

# Barra compacta y alertas omitidas (15/10/2026)

Operar muestra margen ocupado, disponible y restablecer distribucion, conservando controles de mercado/conexion. Se quitan resultado cerrado, patrimonio, reserva, PnL y saldo de esa barra. El motivo de la ultima alerta automatica omitida o en revision ocupa el espacio libre; una nueva alerta reemplaza el aviso y una entrada exitosa lo limpia.
Nueva pestana Alertas no ejecutadas: fecha, par, perfil, direccion, estado y motivo de SKIPPED/REVIEW del registro persistente de los ultimos 500 intentos REAL. REVIEW no significa que no hubo entrada: puede haber ejecucion con protecciones/grid pendientes. Alertas con automatico desactivado solo muestran estado en barra, no se inventan intentos en Binance.
Las alertas que vencen en la cola se registran SKIPPED sin enviar orden y sin apagar la sesion; ya no se descartan silenciosamente. Tooltips de rectangulos y cruces del grafico retirados, se mantienen nombres accesibles.
AGTUSDT: el mensaje reportado proviene del bloqueo foreground de una accion concurrente. No se encontro ese intento exacto en automaticHistory; no se elimina el bloqueo ni se afirma identificada la accion que lo ocupo.

# Estadisticas y etiquetas compactas (15/10/2026)

Nueva pestana Estadisticas: periodos de calendario diario, semanal (lunes) y mensual; selector de fecha y par; curva acumulada neta, ganancias/perdidas, cierres, aciertos, comisiones USDT y caida maxima por cierre. REAL y SIM separados. Usa cierres verificados guardados; no incluye funding ni PnL abierto. El historial REAL remoto recupera los ultimos 7 dias y conserva cache previa: periodos anteriores pueden estar incompletos. Actualizacion cada 5 segundos mediante cache existente.
Etiquetas del grafico de 18px: nombre, distancia al precio actual y cantidad; TP/SL conservan PnL estimado. Precio en tooltip y eje. Separacion vertical y columnas adicionales cuando no caben; arrastre relativo conserva desplazamiento incluso con etiquetas apartadas de la linea. No se cambia cantidad al arrastrar.
Diagnostico local: alertas STBLUSDT y WALUSDT omitidas por diferencia de apalancamiento/margen con Config. operaciones, sin modificar automaticamente la cuenta.

# Correccion local: conciliacion de reentradas (15/10/2026)

Los errores al ajustar TP/SL conservan las ejecuciones y el ajuste pendiente del grid, en vez de restaurar un registro anterior. Esto permite recuperar las protecciones y vincular el trailing al nuevo promedio cuando se ejecutan mas reentradas durante un reemplazo de SL.
Una respuesta atrasada no revierte una cantidad ejecutada ni una orden completada. Las diferencias temporales entre lecturas de ordenes y posicion se vuelven a consultar antes de cancelar la escalera por un cambio externo.
Pruebas integradas LONG y SHORT con ejecuciones durante la cancelacion del SL: conservan las ordenes completadas, recuperan TP/SL y verifican activacion y disparo del trailing. Validacion automatizada sin enviar operaciones reales.

# Actualización local: sonido de grid y omisión de pares ocupados

Las reentradas REAL emiten un tono sinusoidal discreto de 85 ms al detectar su primera cantidad ejecutada confirmada. Las actualizaciones repetidas, el resto de una ejecución parcial y la carga inicial del historial no repiten el sonido.
El automático distingue motor ocupado de envío incierto: una tarea en curso omite esa alerta sin desactivar la sesión; un journal pendiente conserva la detención. Un par con posición abierta se omite antes de revisar las protecciones y configuración.
No se modifican automáticamente el apalancamiento ni el margen del par; incompatibilidades previas al envío siguen figurando como alertas omitidas.

# Actualización local: automático directo (15/10/2026)

El botón Automático REAL activa con un clic, sin cuadro de confirmación adicional. Otro clic lo detiene. No se activa solo al iniciar.
Los rechazos de validación o consulta previos al envío, después de comprobar que no hay operaciones pendientes, omiten la alerta y conservan la sesión automática. No cambian el apalancamiento ni el margen del par.
Las entradas incompletas, envíos inciertos y protecciones pendientes conservan la detención para revisión. El cambio explícito de configuración/perfiles, modo o escaneo también mantiene el comportamiento de desactivación anterior.
Prueba integrada: rechazo por apalancamiento sin POST, sesión activa y ejecución de la siguiente alerta compatible. Sin operaciones reales durante las pruebas.

# Actualización local 15/10/2026

- Las operaciones sobre un mismo grid se serializan desde el despliegue hasta la sincronización y el arrastre, recargando el registro vigente al ejecutar cada tarea. Mover conserva la cantidad original.
- Historial REAL agregado de todos los pares guardados de la cuenta; continúa la consulta periódica de cierres y conserva el aislamiento entre cuentas. La recuperación remota mantiene su ventana de siete días y límite por consulta; no implica descargar toda la historia de Binance.
- El nivel violeta del trailing permanece visible en ACTIVE, TRIGGERED y CLOSING, en LONG y SHORT. No se dibuja como activo en REVIEW.
- 497 pruebas automatizadas aprobadas (251 Node y 246 React). Sin operaciones reales de prueba. No publicada en GitHub.

# futura

Código de FuturaSignals. El nombre del repositorio es `futura`; la aplicación conserva su nombre y su carpeta de datos.

## Versión conservada

FuturaSignals 1.1.0, entrega KHvHqq del 14/10/2026. Portable Windows x64.
SHA-256 del ejecutable: `31e60c0ce5580f9717ea653b73208febf5085c1ea728d45004277d6f940969d9`.
La entrega pasó 492 pruebas automatizadas (248 Node y 244 React); no equivalen a una prueba con órdenes reales.

## Desarrollo

```powershell
npm ci
npm --prefix src ci
npm run dev
```

Para producir una entrega verificada: `npm run release:win`.
Las dependencias, perfiles locales, datos de cuenta, claves y compilaciones no forman parte del repositorio.
El portable se distribuye por separado y no incluye la configuración ni las claves de la cuenta.

## Cambios de esta entrega

- Las órdenes previstas SHORT aparecen a la derecha desde el principio, con los colores de las órdenes finales.
- La alerta porcentual usa una ventana móvil de precios observados mientras el escáner está activo, sin reconstruir precios anteriores al inicio.
- La incidencia histórica de la alerta WALUSDT no fue reproducida; la nueva semántica de ventana móvil sigue pendiente de validación por el usuario.

Los apartados siguientes documentan la evolución del proyecto; las descripciones anteriores pueden haber sido reemplazadas por cambios posteriores.

# Actualización 13/10/2026: grid alojado en Binance y actividad persistente

Los grids NUEVOS colocan todas las reentradas como LIMIT GTC en Binance después de confirmar la entrada y sus protecciones. G1 identifica la entrada original; G2…Gn las reentradas. Cada envío persiste su identificador antes del POST. No se repiten envíos inciertos. Las ejecuciones parciales siguen pendientes por su cantidad restante; las simultáneas se concilian conjuntamente con la posición autenticada y actualizan TP/SL y trailing. La cantidad original permanece fija al mover una orden (PUT de precio, misma cantidad).

Al cerrar desde la app se cancelan las reentradas antes de enviar el cierre. Ante cierre externo se cancelan al recibir el evento o en la consulta de respaldo. IMPORTANTE: Binance no vincula estas LIMIT con el cierre de la posición; la limpieza tras TP/SL o cierre externo requiere la app abierta y conectada. Las LIMIT pueden ejecutarse mientras la app está cerrada; no se promete cancelación instantánea durante una desconexión. Los grids locales de versiones anteriores conservan su registro y conciliación; no se convierten ni se reenvían automáticamente.

Arrastre: ubicación visual inmediata, cursor y cruces persistentes, cola de ediciones y cancelaciones; confirma asincrónicamente o revierte con error. No cambia cantidades. La confirmación de Binance sigue dependiendo de la red. Se muestran estimaciones TP/SL/trailing para la cantidad abierta, netas de comisiones conocidas y salida estimada; si faltan datos se identifican como bruto. No incluye funding ni reentradas sin ejecutar.

Historial persistente con actualización de fondo tras eventos y respaldo periódico, retención de datos sin conexión, aislamiento por cuenta y reconstrucción externa solo con límites de posición plana verificables. Ventana consultada: 7 días, hasta 1.000 ejecuciones; conserva cierres previos guardados. Se agrupan fills por orden y muestran G1…Gn / Manual / Cierre, BUY/SELL, tipo real cuando se conoce, cantidades, porcentaje, comisiones y hora. No inventar ciclos truncados, tipos de orden o comisiones no disponibles.

Validación automatizada con clientes simulados, incluyendo integración real del motor de protecciones. Sin usar claves ni enviar operaciones a cuentas reales durante el desarrollo.

## Corrección 12/10/2026: arrastre del grid, edición exclusiva de precio

Requisito explícito del usuario: mover una orden modifica solo su precio, sin recalcular cantidad, presupuesto, configuración ni tamaño del grid. MOVE_LEVEL guarda únicamente price en el nivel WAITING. Comprueba paso/rango de contrato, identidad, ausencia de envíos en conciliación, SL y precios duplicados. Puede cruzar niveles vecinos: el motor elige el siguiente por precio, manteniendo los identificadores y cantidades originales. Los controles de fondos y presupuesto al ejecutar siguen vigentes; no se amplía automáticamente el presupuesto durante el arrastre.

El gráfico calcula el precio con la coordenada final de pointerup y una referencia inmediata del arrastre, sin depender de un render del último pointermove. La confirmación visual se vincula al identificador exacto. Los rechazos revierten la línea y muestran su causa en un aviso pequeño descartable dentro del gráfico, sin diálogo adicional. Las órdenes GTC ya enviadas continúan conciliándose por el motor; este cambio se aplica a niveles locales WAITING.

## Corrección 12/10/2026: ciclo de grid cerrado que bloqueaba nuevas entradas

Un grid PAUSED sin posición conservaba su reserva y seguía computando como par ocupado. reconcileClosed verifica snapshot autenticado sin posición, ausencia de órdenes normales y condicionales del par, estado terminal por identificador de cualquier envío sin conciliar y un segundo snapshot antes de retirar el ciclo local. Libera remainingBudget y marca FINISHED/SKIPPED las reentradas locales restantes, conservando los registros de ejecución. No cancela ni reenvía órdenes reales. Si falla una consulta, persiste una orden o no puede verificarse un envío, no libera ese registro.

Esta conciliación se ejecuta en mantenimiento y antes de las entradas manuales/automáticas y cambios de configuración. Una nueva entrada no depende de abrir manualmente el panel de grids antiguos. El bloqueo distingue posición Binance, órdenes Binance y grid local pendiente de conciliación; no llama posición abierta a una reserva local ni muestra “alerta omitida” en ese caso manual.

Prueba de regresión de flujo completo: abrir con grid, pausar, cierre externo confirmado, abrir nuevamente el mismo par; reserva antigua cero y un único grid nuevo activo. También se prueban órdenes remotas pendientes, corte de red, envío desconocido y reapertura concurrente. No se modifica el journal real durante desarrollo.

## Corrección 12/10/2026: ejecución y arrastre del grid

El dimensionado de las reentradas usa la misma cotización para cantidad y costos, ajusta los redondeos dentro del presupuesto con ambas comisiones y consulta en paralelo los datos independientes. Un cambio de marca entre consultas ya no infla el nominal del plan. La revalidación previa a activar conserva las cantidades revisadas.

Los grids nuevos usan disparo local por precio de marca WebSocket y LIMIT GTC al alcanzar cada nivel, con conciliación por clientOrderId. Si no hay ejecución inmediata, la orden permanece pendiente en Binance en vez de expirar por IOC y pausar la escalera. No se colocan todos los niveles simultáneamente en Binance: se procesa uno por vez y se actualizan TP/SL antes del siguiente. El sondeo de respaldo continúa. Una ejecución parcial cancela el resto, concilia lo ejecutado y pausa para revisión; un envío incierto jamás se repite. Al cerrar la posición se cancela el remanente GTC detectado. La cancelación o cierre desde la app exige confirmar la terminación de la orden pendiente. La app abierta y conectada sigue siendo necesaria; no se garantiza latencia cero ni que cada vela que toca un nivel produzca un fill.

Las reentradas locales WAITING se arrastran con validación de paso, presupuesto, orden entre niveles y SL. TP/SL se pueden mover con un grid activo y sus nuevas distancias se conservan para los siguientes fills; deben mantener las reentradas antes del SL y ambos niveles a lados opuestos del promedio. Los envíos sin conciliar bloquean esas modificaciones. La línea se mueve visualmente al soltar y revierte si se rechaza; no representa confirmación de Binance. Una reentrada GTC ya enviada se gestiona mediante Cancelar reentradas, no mediante el editor genérico de órdenes externas.

Se borra el error antiguo de activación cuando el grid ya está ACTIVE. La tabla distingue Sin ejecución/Cancelada/Por verificar; nunca muestra un promedio teórico como precio de ejecución de un nivel sin fills. Los registros antiguos sin timeInForce siguen conciliándose como IOC. Reanudar grid explícitamente cambia los niveles futuros a GTC, sin repetir los históricos EXPIRED; al reiniciar permanecen pausados. Esta versión no modifica claves ni journals reales durante desarrollo y requiere validación autenticada por el usuario.

Referencia de API: https://developers.binance.com/docs/derivatives/usds-margined-futures/trade/rest-api/New-Order

Los apartados fechados siguientes son el historial técnico; prevalece la corrección más reciente.

## Corrección 12/10/2026: grid y cierre confirmado

La activación de grid conserva el primer nominal calculado en su revisión; recalcula fondos, comisiones, filtros, posición y protecciones sin redimensionar niveles por un cambio de marca. Antes, un movimiento mínimo podía invalidar todas las reentradas después de la entrada. Se prueba apertura SHORT con marca variable y tres reentradas activadas.

El cierre valida identificador, lado, tipo, reduceOnly y cantidades de la respuesta. FILLED completo transmite la identidad cerrada al proveedor de cuenta, que retira solo esa posición y descarta consultas anteriores al cierre; parciales/ambiguos no se ocultan. El cierre confirmado también cancela intenciones grid anteriores sin activar. Errores y confirmaciones quedan junto a los botones, sin banners adicionales. No se modifican posiciones reales durante desarrollo.

## Actualización 11/10/2026: posición, gráfico y aportes

La cifra ROE sigue siendo PnL dividido por margen y nunca cambia por mover TP/SL. La barra compartida SIM/REAL usa distancia desde promedio hasta marca, ajustada al lado y normalizada al TP/SL vigente; centro cero. Con trailing, la activación reemplaza al TP como objetivo positivo; la barra permanece completa tras activarse sin limitar ganancias ni garantizar ejecución.

La vista horizontal y el zoom se guardan por par/temporalidad mediante ancla temporal; se conserva escala vertical manual. LIQ usa amarillo oscuro #b3a044.

Con posición abierta, Orden única permite aportar a mercado o LIMIT GTC en el mismo sentido. Cada parcial se concilia por orderId y cantidad acumulada y actualiza identidad de TP/SL y trailing sin duplicar envíos. TP/SL mantienen sus precios. El lado opuesto reduce a mercado; reducción LIMIT no está disponible en este formulario. Grid dedica el importe a reentradas de la posición existente mediante el motor compartido, sin aporte inmediato. Sigue usando disparo local/IOC; Límite con Grid sobre posición existente se rechaza explícitamente.

## Historial persistente y órdenes LIMIT — 11/10/2026

Historial cacheado en el proceso principal por cuenta/revisión y par, persistido en el journal local. Devuelve lo guardado inmediatamente, conserva datos ante fallos y refresca en segundo plano tras eventos privados u operaciones, con TTL de cinco minutos y reintentos limitados. Fusiona ciclos verificados por id; el fetch de Binance continúa limitado a siete días. Nuevas entradas guardan orderId confirmado para evitar consultas individuales repetidas. No mezclar registros de cuentas distintas.

Los trailing REVIEW huérfanos finalizan tras snapshot autenticado sin posición o con ciclo cerrado; CLOSING pendiente no se libera sin verificar la orden. Manual grid no debe bloquear otros pares por un ciclo anterior ya finalizado.

Entrada manual LIMIT GTC para posición nueva, sola o con grid. Precio explícito persistente, cantidad con presupuesto y comisiones, reglas de precio/cantidad verificadas. Journal antes del POST, sin repetición ante timeout; NEW/PARTIALLY_FILLED reconocidos se guardan como workingLimit sin bloquear toda la cuenta. El monitor consulta por clientOrderId; parciales reciben TP/SL y el grid/trailing se activan al completar. Si la posición parcial se cierra, el monitor cancela el remanente pendiente para evitar una reapertura. Los registros vivos no se recortan con el historial. Las modificaciones de una posición existente desde LONG/SHORT continúan siendo a mercado.

Órdenes LIMIT GTC/GTX de Binance se editan/cancelan desde el gráfico mediante consulta de identidad actual y PUT/DELETE /fapi/v1/order. PUT mantiene cantidad total, lado y reduceOnly, también en parciales; no cancela/recrea y no se reintenta automáticamente. Soporte con o sin posición abierta. Los cambios de precio se muestran al soltar, línea y etiqueta, sin texto Actualizando; un rechazo revierte y presenta el error. La latencia real de confirmación depende de Binance/red y no se declara instantánea.

Documentación API: https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade#modify-order

Continúa la limitación previa de mover/quitar TP/SL con grid activo y LIMIT para aportar/reducir desde los botones de una posición existente. No se enviaron órdenes reales en pruebas ni se reinició la aplicación del usuario.

## Conciliación REAL y recuperación de grid — 11/10/2026

Un ADD confirmado se concilia por orderId de Binance, sin depender del cursor de la última operación del par. Si falla la actualización posterior de protecciones, se guarda reconciliationPending/confirmedOrder en el historial y se libera el bloqueo global de envío; se impiden nuevos aportes al mismo par hasta resolverlo. El monitor vuelve a consultar sin repetir POST. Si la posición o sus protecciones cambiaron externamente, se requiere revisión de ese ciclo y no se reactiva su trailing a ciegas.

El grid manual guarda su intención con presupuesto y revisión de credenciales antes de la entrada. Tras una confirmación tardía, vuelve a validar posición, protecciones y fondos, y activa las reentradas una sola vez vinculadas a sourceEntryId. Una entrada parcial no activa el grid. Los grids existentes siguen pausados después de reiniciar y deben reanudarse desde su control.

Trailing usa el reloj sincronizado de Binance para aceptar ticks. Snapshot incluye su estado local y la tabla muestra espera/activo/revisión; el gráfico incluye el stop móvil activo. Una acción explícita de gráfico permite adoptar un TP/SL full-position reemplazado en Binance dentro de un ciclo existente: valida posición, lado, tipo, identificador y que la protección anterior ya terminó. No reactiva trailing ni adopta órdenes parciales. Los controles de grid activo sobre cambios/cancelación de TP/SL permanecen vigentes.

Validación mediante pruebas aisladas con respuestas Binance simuladas; no se enviaron órdenes reales ni se reinició la aplicación que estaba operando. La paridad completa de REAL (incluida LIMIT inicial) sigue pendiente.

## Panel compacto y gestión desde el gráfico — 10/10/2026

REAL conserva importe y LONG/SHORT con posición abierta: mismo lado llama ADD; opuesto reduce sin reversión (USDT se interpreta como margen, convertido a proporción del margen actual de la posición; % disponible usa el disponible). Si alcanza la posición completa se usa CLOSE reduceOnly. Las selecciones 25/50/75/100 % más Cerrar envían directamente una reducción/cierre sin segundo diálogo. Conserva preflight y expectedPosition del motor compartido. Se quitaron bloques Revisar aporte/reducción, sus leyendas y Gestionar.

Cruces en el gráfico: posición completa, TP/SL propios y niveles locales WAITING. IPC cancelChartOrder validado por origen; cancelación de protección comprueba identidad, ownership y estado, persiste CANCELING antes de DELETE y no repite envíos ambiguos. No recrea la protección cancelada. Una reentrada WAITING se marca SKIPPED; su presupuesto se conserva reservado hasta fin/cancelación del grid. Órdenes externas continúan solo consulta. Quitar TP/SL con grid activo requiere antes cancelar las reentradas; sumar/reducir parcial conserva el bloqueo de grid activo. El cierre completo cancela el grid.

Arrastrar mantiene un nivel pendiente visible hasta respuesta/sincronización, restaura al fallar; no presenta ese nivel como confirmado antes de Binance. Gestionar fue retirado. LIMIT inicial y paridad funcional completa siguen pendientes. No se enviaron órdenes reales para validar esta entrega.

## Recuperación automática y límite nominal — 10/10/2026

Las consultas GET fallidas por red o HTTP 5xx se reintentan una sola vez; no se repiten escrituras ni solicitudes con rate limit. IPC conserva código y estado HTTP sin credenciales. La interfaz distingue fallos temporales de rechazos de acceso: una cuenta previamente autenticada mantiene disponibles las acciones durante fallos temporales; el motor vuelve a verificar cuenta, fondos, órdenes y filtros antes de enviar. No se omite ninguna validación de envío. La recuperación sigue automáticamente cada 10 segundos y mediante eventos privados. No hay botón Reconectar ni Actualizar cuenta para operar. Tras dos minutos sin cuenta actualizada muestra Restableciendo conexión; un rechazo de permisos muestra Revisar acceso Binance. Las consultas secundarias fallidas no descartan una cuenta obtenida correctamente. El WebSocket privado conserva renovación y reconexión automática y usa la hora sincronizada de Binance para validar eventos. El PnL continúa por WebSocket de marca.

Si symbolConfig devuelve maxNotionalValue cero o ausente, se consulta GET /fapi/v1/leverageBracket autenticado, se valida símbolo/tramos y se aplica el cap compatible con el apalancamiento a la exposición total. No se convierte cero en ilimitado ni se multiplica dos veces notionalCoef. Referencia: https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/account .

Validación automatizada con respuestas simuladas; no se enviaron órdenes ni se accedió a claves. Queda pendiente comprobar estabilidad de esta versión en la sesión real del usuario. Ninguna implementación puede garantizar conectividad ininterrumpida frente a caídas de red o del servicio.

## Sincronización, gestión y cierres REAL — 10/10/2026

El cliente comparte una hora de servidor durante 60 segundos usando un reloj monotónico: evita repetir GET /fapi/v1/time en cada consulta y no depende de saltos del reloj de Windows. Firma con recvWindow=10000. Solo un rechazo explícito -1021 permite resincronizar y repetir una vez con el mismo clientOrderId; nunca se repite por timeout/respuesta ambigua. Cuenta/posiciones, órdenes normales/condicionales y preflight de entrada se consultan en paralelo conservando todas las validaciones. Referencia de errores: https://developers.binance.com/docs/derivatives/usds-margined-futures/error-code .

El estado visible muestra Conectado a Binance mientras la cuenta está disponible, sin alternar etiquetas por el polling. Una consulta en segundo plano conserva la última cuenta utilizable; un fallo real sí se comunica y bloquea nuevos envíos. Se elimina el vencimiento local de 30 s como requisito de la UI: el motor consulta Binance nuevamente antes de operar. Precio de marca por WebSocket a 1 s para todos los pares con posición, no solo los que tienen trailing. Actualiza precio/PnL/ROE visual sin alterar cantidades, saldo disponible, identidad de posición ni las reservas usadas para enviar órdenes. IPC de precios proyectado y sin credenciales. Referencia WS: https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams/market .

Arrastrar TP/SL propios desde el gráfico llama directamente a moveProtection, sin diálogo adicional; las comprobaciones de identidad y exclusión de solicitudes siguen activas. Gestionar selecciona el par, abre TP/SL y desplaza el panel a esos controles. Se pueden instalar o completar protecciones pendientes de una posición. Órdenes externas siguen siendo de consulta; el cambio con grid activo sigue bloqueado porque el grid conserva su configuración de protección para los siguientes fills.

Historial ahora concilia cierres del par seleccionado, últimos 7 días, para entradas OPEN registradas por esta app. Comprueba el clientOrderId en Binance, exige que las ejecuciones iniciales estén completas y reconstruye entradas/reentradas/reducciones/cierre. Usa medias ponderadas de ejecución, distancia de cierre, PnL realizado y comisiones; neto excluye funding. Comisiones no-USDT no se convierten por suposición: neto queda —. No inventa ciclos desconocidos, abiertos, reversados ni ventanas truncadas (1000 ejecuciones). Detalle desplegable de fills. Módulo real-history.js; método IPC closedHistory. No es todavía un historial integral de toda la cuenta ni persistencia de estadísticas de largo plazo.

No se accedió a claves ni se enviaron operaciones autenticadas durante estas verificaciones. La apertura/cierre REAL ya fue comprobada por el usuario; falta comprobar esta versión en su sesión. LIMIT inicial continúa pendiente.

## Envío manual REAL y formulario persistente — 10/10/2026

LONG/SHORT envía con un solo clic mediante executeManual (IPC restringido al origen local). No necesita una revisión previa ni el segundo botón naranja. El motor verifica posición/órdenes existentes, presupuesto con comisiones, filtros, límites, modo de cuenta y protecciones; registra el identificador antes del POST y nunca reenvía automáticamente un resultado ambiguo. El cliente bloquea doble clic. No se enviaron operaciones autenticadas durante el desarrollo.

El borrador REAL se guarda en localStorage, separado de SIM, sin claves ni tokens de revisión. Apalancamiento y margen se consultan por símbolo; los valores elegidos se aplican y verifican en Binance al pulsar LONG/SHORT, solo si el par no tiene posiciones, órdenes ni ciclos activos. Se usan POST /fapi/v1/leverage y /fapi/v1/marginType según la documentación oficial de Binance: https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade .

La entrada manual espera a que termine el mantenimiento en curso en vez de confundirlo con una posición abierta. El presupuesto y su comprobación utilizan una misma muestra de precio, comisión y configuración. El límite de nominal por apalancamiento se sigue respetando y el error muestra el máximo. La revisión antigua de estrategia solo vence antes de aceptar el envío, no durante sus comprobaciones internas; la identidad de credenciales se sigue verificando.

Pendiente explícito: entrada inicial LIMIT/GTC (incluyendo ejecución parcial, cancelación, vencimiento y recuperación), first-price inicial, historial completo REAL/comisiones/funding y validación autenticada de esta versión. TP y SL siguen obligatorios para nuevas entradas REAL; trailing y grid local necesitan la app abierta. Aporte, reducción, cierre y modificación de TP/SL conservan su revisión propia. No declarar paridad funcional completa con SIM. Los apartados anteriores de revisión y controles de solo lectura quedan sustituidos por este apartado para nuevas entradas manuales.

## Corrección de pantalla Operar y consultas — 09/10/2026

Se retiran los banners permanentes de automático/errores REAL y el componente BinanceDemo legado de Operar. El estado de automático está en el botón y su detalle al pasar el mouse; los fallos de cuenta en Reconectar, sin habilitar envíos cuando no hay cuenta válida. Las claves se configuran en Config. operaciones > Conexión Binance. El formulario se ajusta al ancho y envuelve los botones; se eliminan textos redundantes y controles de entrada que REAL no admite. Las nuevas entradas manuales usan LONG/SHORT con validación y envío directo.

RealAccountContext reutiliza la consulta activa ante refrescos manuales/focus: agrupa nuevas solicitudes y hace una posterior al terminar. El reset de credenciales sigue invalidando la generación anterior. Se elimina el refresco paralelo del panel legado. Esto corrige problemas locales de concurrencia; no demuestra que un timeout de red Binance se haya resuelto en la cuenta del usuario. No hubo acceso a claves ni envío de órdenes.

Validación: 178 pruebas Node y 207 React, más compilación correcta. El generador admite --single-process-tests para entornos que bloquean forks de Node; ejecuta las mismas pruebas, sin saltar validaciones. Entrega vigente: consultar CONTINUAR_AQUI.md.

## Interfaz compartida SIM / REAL — 09/10/2026

TicketFrame, TicketGrid y TicketSection comparten la distribución compacta del formulario. PositionCells define columnas y formatos comunes: cantidad/importe, entrada/equilibrio, marca/distancia, liquidación, margen/riesgo, entradas/comisiones, TP/SL/trailing y resultado/ROE. Misma barra simétrica, pestañas, tamaño, altura ajustable y desplazamiento. Pendientes agrupa por par; solo la flecha despliega OrderDetails. REAL adapta órdenes externas y reentradas locales sin inventar cantidades de cierre completo. La gestión avanzada de Binance se encuentra en el panel derecho.

Plantillas REAL separadas en fs-real-manual-presets-v1: guardar/cargar nunca envía órdenes. El borrador persiste y la nueva entrada se envía con un clic; apalancamiento/margen se consultan y pueden elegirse antes de enviar. REAL aún no admite entrada limitada, desplazamiento ni vencimiento inicial. Los valores no disponibles se muestran como —: SIM no reproduce liquidación/equilibrio de Binance. SIM muestra resultado neto estimado y REAL PnL abierto sin comisiones. Historial completo REAL y atribución de comisiones/funding siguen pendientes; la pestaña Historial lo explica y permite consultar Ejecuciones.

Validación: 205 pruebas React aprobadas y captura offline con datos ficticios/red bloqueada. No se abrió la aplicación autenticada ni se enviaron órdenes reales. Entrega final y pruebas completas: ver CONTINUAR_AQUI.md y parity-release.log.

# FuturaSignals

Terminal de escritorio para Windows que reúne alertas de movimiento, gráficos, simulación y conexión a Binance USDⓈ-M Futures. Interfaz en español, orientada a contratos perpetuos cotizados en USDT. Proyecto activo: `D:\Chatgpt Proyecto\FuturaSignals-current`. Revisión: 07/10/2026.

**Estado:** REAL dispone de entrada manual MARKET, cierre y reducción, TP/SL, trailing, grid local y automático por perfiles ON con activación explícita. Reutiliza los motores de órdenes y protecciones existentes. Todavía no hay paridad completa con SIM: falta historial completo y validación integral de los nuevos flujos. El usuario confirmó conexión y una entrada real previa; el nuevo automático y el ciclo completo de grid requieren validación autenticada. Las pruebas automatizadas usan clientes simulados.

## Funciones y alcance

| Área | Implementado | Límite relevante |
|---|---|---|
| Mercado | Scanner, búsqueda, cambios 1/4/12/24 h, contratos activos | Depende de precios públicos actuales y límites de Binance |
| Alertas | Perfiles guardados, ON/OFF, dirección, umbral, ventana, filtros y sonidos por perfil | Arranca vacío, escaneo detenido; no reconstruye alertas durante el cierre |
| Operar SIM | Manual, automático por alertas, grid/DCA, TP/SL, trailing, sumar/reducir/cerrar, plantillas | Modelo local, sin funding ni liquidaciones |
| Gráfico | Velas, volumen, RSI, estocástico, regla, etiquetas, distancia %, arrastre SIM | Lightweight Charts, no es el terminal completo de TradingView |
| Actividad SIM | Posiciones, pendientes, ejecuciones e historial, detalle expandible | Historial retenido hasta 200 registros; no es contabilidad fiscal |
| Cuenta REAL | Saldo USDT, disponible, PnL, posiciones, pendientes normales y condicionales | Polling de cuenta; error conserva datos anteriores identificados |
| Ejecuciones REAL | Consulta por par de últimos 7 días; hasta 1.000 ejecuciones, comisión/moneda y resultado realizado | Lectura al abrir pestaña y actualizar; advierte truncamiento; no historial completo por posición |
| Motor REAL/DEMO | Previsualización, entrada MARKET, cierre reduceOnly, TP/SL y trailing | One-way, Single-Asset; no modifica estos modos; validación completa del ciclo pendiente |
| Panel compartido REAL | Cuenta, gráfico, tablas; revisión y entrada MARKET por USDT/% disponible, cierre completo con confirmación | Usa apalancamiento/margen actuales de Binance; edición TP/SL propio y reducción parcial disponibles; sumar y arrastre TP/SL propios disponibles |
| Grid REAL | Reentradas locales LIMIT IOC en posición propia protegida, presupuesto reservado, pausa/reanudación/cancelación | Aplicación abierta; entrada integrada en manual y automático; también activación separada sobre posición propia protegida |

### Operativa que debe conservarse

La estrategia es de reversión: una subida detectada produce señal **SHORT**; una bajada produce **LONG**. El selector Alcista/Bajista/Ambas filtra el movimiento del mercado. No cambiar esta relación por una estrategia de seguimiento sin instrucción del usuario.

El escaneo trabaja con una referencia por perfil/par. Al iniciar o vencer la ventana se toma una nueva referencia. Al alcanzar el umbral dentro de la ventana se emite la alerta y se renueva la referencia. No confundirlo con el cambio de una vela fija de 30 minutos ni con la variación de 24 horas. Solo perfiles ON generan nuevas alertas; el automático SIM comprueba también que el perfil continúe ON.

## Arquitectura

```mermaid
flowchart TD
    UI[React: terminal común] --> PORT[useTradingEngine / adaptadores]
    PORT --> SIM[TradingContext: simulación]
    PORT --> REAL[RealWorkspace: consultas REAL]
    UI --> PUBLIC[Servicios públicos de mercado]
    REAL --> BRIDGE[preload: operaciones IPC permitidas]
    BRIDGE --> MAIN[Electron main: origen y entorno]
    MAIN --> CLIENT[Cliente firmado y motores]
    CLIENT --> BINANCE[Binance Futures]
    MAIN --> VAULT[safeStorage y electron-store]
    PUBLIC --> BINANCE
```

Separación práctica mediante adaptadores/puertos: la vista consume cuenta, posiciones, selección, capacidades y acciones. `simulationAdapter` delega en el motor existente; `realAdapter` normaliza respuestas del exchange y rechaza acciones aún no conectadas. No existe fallback REAL→SIM. Los callbacks SIM comprueban el modo vigente al invocarse. La migración es incremental: todavía quedan controles y lógica acoplados a SIM y el panel anterior `BinanceDemo`, cuyo nombre histórico no garantiza que opere en DEMO; el entorno explícito determina el destino.

### Mapa del código activo

- `main.js`: proceso Electron principal, ventana, confianza IPC, monitores, instancia única y recuperación de interfaz.
- `preload.js`: puente explícito; no expone IPC arbitrario, filesystem, función de firma ni lectura de secretos.
- `binance-demo.js`: cliente REST REAL/DEMO; firma HMAC, reloj de servidor, timeouts, cooldown, snapshots, órdenes abiertas y ejecuciones.
- `futures-environment.js`: hosts, variables y separación de registros por entorno.
- `credential-vault.js`: cifrado de credenciales y verificación de identidad de clave.
- `demo-orders.js`, `demo-risk.js`, `demo-protection.js`: envío, conciliación, comprobaciones de margen y TP/SL.
- `futures-trailing.js`, `futures-price-feed.js`: estado persistido de trailing y flujo de precios de marca validado.
- `dca-plan.js`, `dca-state.js`: planificación/observación DCA; no implican ejecución real completa.
- **`src/src/`**: raíz React real. No editar por equivocación las copias antiguas de `src/`.
- `src/src/context/MarketContext.js`: mercado, perfiles, escaneo y alertas.
- `src/src/context/TradingContext.js`: contabilidad y ejecución SIM, ajustes y automatización SIM.
- `src/src/services/`: reglas de contratos, grid, contabilidad, adaptadores, formatos, feeds, caché y sonidos.
- `src/src/components/`: terminal, formularios, gráfico, regla, detalles y consultas REAL.
- `scripts/release-windows.js`: pruebas, compilación y portable verificable.

### Tecnologías

JavaScript, React 18, Material UI 5 + Emotion, React Router 6 con HashRouter, Lightweight Charts **5.2.0**, react-scripts 5.0.1. Electron **44.4.3**, electron-builder 24, electron-store 8, ws 8. Node usado para desarrollar: **22.16.0 x64**, npm 10.9.2. Las versiones exactas de dependencias se resuelven mediante los dos `package-lock.json`; `package.json` incluye algunas dependencias heredadas que no equivalen a servicios activos.

No hay servidor propio remoto, base SQL, inicio de sesión multiusuario ni servicio cloud de estrategia. La vista web local sirve para SIM/previsualización; las consultas privadas requieren el puente del ejecutable.

## APIs y comunicaciones

Hosts del código: REST producción `https://fapi.binance.com`; DEMO `https://demo-fapi.binance.com`. WebSocket público producción `wss://fstream.binance.com`; feed backend DEMO `wss://demo-fstream.binance.com`.

| Uso | Rutas empleadas |
|---|---|
| Contratos y velas | GET `/fapi/v1/exchangeInfo`, `/fapi/v1/klines` |
| Hora y marca | GET `/fapi/v1/time`, `/fapi/v1/premiumIndex` |
| Cuenta/posiciones | GET firmado `/fapi/v3/account`, `/fapi/v3/positionRisk` |
| Órdenes abiertas | GET firmado `/fapi/v1/openOrders`, `/fapi/v1/openAlgoOrders` |
| Ejecuciones | GET firmado `/fapi/v1/userTrades`, por símbolo, ventana 7 días, limit 1000 |
| Validación de cuenta | GET firmado `/fapi/v1/accountConfig`, `/fapi/v1/positionSide/dual`, `/fapi/v1/multiAssetsMargin`, `/fapi/v1/symbolConfig`, `/fapi/v1/commissionRate` |
| Motor de órdenes | `/fapi/v1/order`: creación POST y consulta GET |
| Protecciones | `/fapi/v1/algoOrder`: creación POST, consulta GET y cancelación DELETE |
| Streams públicos | `/market/ws/!ticker@arr`, `/market/ws/<símbolo>@kline_<intervalo>`, `/market/stream?streams=<símbolo>@markPrice@1s` |

La tabla describe lo que usa este código, no garantiza disponibilidad futura. Antes de ampliar operaciones consultar documentación oficial y comprobar los contratos de respuesta. Referencias: [Binance Futures](https://developers.binance.com/docs/derivatives/usds-margined-futures/general-info), [conector oficial y contratos de cuenta](https://github.com/binance/binance-futures-connector-python/blob/main/binance/um_futures/account.py). No se usa la API privada de la web de Binance ni se requiere una API de TradingView.

Lecturas privadas firmadas en main con `timestamp` del servidor, `recvWindow=5000`, HMAC-SHA256 y cabecera `X-MBX-APIKEY`. Timeout privado de 10 segundos; no sigue redirects. 429/418 suspenden peticiones según Retry-After o espera conservadora. Mercado público tiene su propio control de tráfico/caché. No hay todavía presupuesto global preciso de pesos para todos los módulos ni User Data Stream privado integrado en la nueva terminal.

## Seguridad y límites de confianza

- Renderer: `nodeIntegration:false`, `contextIsolation:true`, `sandbox:true`. Ventanas externas denegadas y navegación restringida.
- Cada handler privado verifica frame principal y URL local exacta. REAL no confía en el servidor de desarrollo.
- Entorno fijado al arrancar; el toggle visual SIM/REAL no cambia un backend DEMO en producción. Portable elige backend REAL por defecto; desarrollo, DEMO. Esto no activa entradas automáticas.
- Claves guardadas mediante `safeStorage` de Electron y `electron-store`, separadas por entorno y protegidas por el usuario de Windows. Si el cifrado no está disponible, no se guardan en texto plano.
- Fingerprint SHA256 de API Key evita mezclar registros al cambiar cuenta. No implementa una migración automática de identidad.
- Claves solo se devuelven internamente a main. El formulario las recibe para guardarlas; no se ofrece una API para recuperarlas desde renderer. No guardar secretos en código, capturas, logs, README, localStorage ni repositorios.
- Variables de entorno son una alternativa de ejecución; su contenido existe en memoria del proceso. El lanzador solicita valores ocultos y restaura su entorno al salir.
- El cifrado local no protege frente a malware ejecutándose como el mismo usuario. No hay auditoría de seguridad externa ni garantía de invulnerabilidad. Portable sin firma digital, dependencias a mantener; CSP estricta sigue pendiente.
- Envíos generan clientOrderId y se registran **antes** de enviar. Un timeout/resultado ambiguo bloquea nuevas órdenes hasta consultar y conciliar; no se reenvía ciegamente.
- El motor no toma propiedad de órdenes ajenas ni cambia One-way/Hedge o Multi-Asset por su cuenta. Diagnóstico comprueba límites y comisión real antes de enviar.
- Trailing local requiere aplicación, red y feed reciente. Las protecciones que Binance aceptó viven en el exchange, pero su instalación puede quedar incompleta; un error se muestra y no se declara la posición protegida.
- Build/tests eliminan variables `FUTURASIGNALS_*` del entorno hijo. Tests de exchange usan HTTP/WS simulados. No ejecutar trades reales como parte del CI.

## Contabilidad, precisión y estados

`saldo` es el dinero de cuenta; `margen` es la garantía destinada a sostener exposición. Exposición = margen × apalancamiento; no aumenta el saldo por apalancar. Comisiones se calculan sobre importe ejecutado, no solo margen.

En SIM: saldo = saldo inicial + resultado realizado − comisiones de entrada de posiciones aún abiertas. Patrimonio = saldo inicial + realizado + PnL abierto neto estimado. Disponible = máximo(0, patrimonio − margen ocupado − reserva DCA). La reserva incluye entradas pendientes y costos estimados. El PnL abierto descuenta entrada y cierre estimado; no sumar nuevamente esos costos. Revisar `simulationAccounting` y `TradingContext` al cambiar fórmulas.

Para porcentaje manual con costos incluidos: presupuesto B = disponible × porcentaje/100; exposición X = B / (1/L + 2f), con apalancamiento L y tasa de comisión f por lado. Ejemplo B=500,L=20,f=0,0005: X≈9803,92; margen≈490,20 y costos≈9,80. Se redondean cantidades hacia abajo; filtros pueden impedir una orden demasiado pequeña. Esta fórmula está implementada en el ticket manual SIM y en el nuevo ticket MARKET REAL. En REAL se consulta la comisión y el apalancamiento de Binance, se ajusta la cantidad a los filtros y se revalida el presupuesto antes del envío. No afirmar que el automático REAL está implementado.

Grid: N incluye entrada. Pesos w[i]=factor^i; importe de cada orden = X×w[i]/sum(w). Precios desde entrada base: LONG P0×(1−i×paso/100), SHORT P0×(1+i×paso/100). Promedio = sum(cantidad×precio)/sum(cantidad), nunca promedio simple de precios.

Distancia de etiqueta al precio actual = (precio nivel/precio actual−1)×100. Porcentaje de cierre: (salida/promedio−1)×100, invirtiendo signo en SHORT; es movimiento de precio, no ROE ni PnL neto. ROE SIM = PnL neto/margen×100.

Importes y comisiones: dos decimales. Precio >=1: dos decimales; precios menores usan precisión adaptativa (p.ej. 0,00452). Solo formato visual; cantidades y redondeos contractuales mantienen precisión. Reglas con stepSize/tickSize/minQty/minNotional se aplican con aritmética decimal en validadores; parte del modelo SIM conserva Number, no presentarlo como decimal exacto universal.

## Persistencia y arranque

Configuración, perfiles, plantillas, distribución e historial SIM viven en localStorage del perfil de aplicación. Cada arranque inicia sin posiciones SIM y sin escaneo/automático; mantiene historial/resultado hasta `Reiniciar SIM`. Reiniciar SIM limpia cuenta, órdenes e historial SIM y vuelve al saldo configurado; conserva perfiles/plantillas. No afecta Binance. REAL reconstruye posiciones/órdenes desde Binance y conserva su diario local.

Los journals `real-order-journal` y `demo-order-journal` usan `app.getPath('userData')`, no la carpeta del proyecto. El portable contiene la aplicación; no implica que datos y claves sean portables a otro usuario de Windows. Respaldar datos con la app cerrada y tratar journals/cifrado como información privada.

## Desarrollo y validación

Desde la raíz activa en Windows x64:

```powershell
npm ci
npm --prefix src ci
npm run dev
npm test
npm --prefix src test -- --watchAll=false --runInBand
npm run build:react
npm run release:win
```

`npm run dev` abre Electron DEMO con interfaz local de desarrollo; SIM no necesita claves. Una página servida desde `src/build` no posee el puente privado. Para usar claves REAL abrir el portable, seleccionar REAL y Conexión Binance. No poner claves en comandos copiados ni compartirlas por chat. Los lanzadores `Abrir-REAL.cmd` / `Abrir-DEMO.cmd` son alternativas explícitas de entorno.

Tests: Node test runner para main/motores y Jest/React para interfaz. Cubrir reglas matemáticas, cambios de modo, respuestas tardías, fallos de red, duplicación, firma, ocultamiento de secretos, trailing, reducción y reconciliación. Probar UI y filtros con datos controlados antes de una prueba autenticada de lectura. Una eventual prueba con fondos necesita alcance, importe y validación separados; no declararla aprobada por tests simulados.

Release ejecuta ambas suites, compila React, genera EXE, lanzadores, manifest SHA256 y ZIP. Marca `authenticatedTradingValidated:false`. Tras generar/verificar entrega, elimina únicamente el staging creado por esa ejecución; conserva entregas publicadas y staging de fallos. No elimina las compilaciones históricas existentes.

## Por qué ocupa espacio

Medición anterior a esta entrega: 23 carpetas `dist-build-*` suman aproximadamente **10,6 GiB**; `releases/` ocupa **4,29 GiB** (22 entregas, con carpeta y ZIP); dependencias raíz ~572 MiB, frontend más cachés ~402 MiB, proyecto antiguo `FuturaSignals-main` ~849 MiB. El EXE actual pesa **99,9 MiB**, aproximadamente 104,7 MB decimales. Cada staging incluye Electron descomprimido y otro EXE: no es crecimiento de tus operaciones.

`.gitignore` evita versionar generados; no libera espacio por sí mismo. Las entregas viejas se pueden archivar/eliminar después de elegir cuáles conservar y comprobar respaldo. No borrar indiscriminadamente fuentes, lockfiles, datos de usuario o credenciales. La política de nueva limpieza evita ~475 MiB de staging por build exitoso; releases/ sigue creciendo si se conservan todas las versiones. La carpeta `outputs` de Codex también puede contener copias entregadas fuera del proyecto.

## Próximos hitos reales

1. Completar ajuste de apalancamiento/margen y sumar desde la terminal; reducción parcial disponible. El usuario ya confirmó lectura y entrada REAL.
2. Validar el ciclo autenticado del nuevo grid local; unificar entrada inicial y grid en una revisión, edición individual de niveles y gestión parcial.
3. Integrar automático por perfiles ON, exclusión de duplicados, simultaneidad y reservas verificadas.
4. Conciliar historial por ciclo/posición y funding; paginación de ejecuciones y User Data Stream.
5. Verificar instalación/ajustes de TP/SL/trailing en el mismo ciclo y probar desconexiones.
6. Prueba controlada del ciclo completo con reentradas, TP/SL y recuperación. Todavía no declarar equivalencia REAL/SIM.

Licencia declarada en package.json: ISC. Respetar licencias de dependencias y atribución visible de Lightweight Charts. No afirmar afiliación oficial con Binance, Finandy o TradingView.

## Entrega manual REAL — 01/10/2026

El adaptador REAL delega en `realTradingActions`, que reutiliza el motor del proceso principal, su registro persistente y la reconciliación existente. No copia el motor SIM. La revisión no envía órdenes; caduca en 30 segundos. La confirmación consume la revisión una sola vez, fija el presupuesto revisado y limita la cantidad a la mostrada. Se consulta nuevamente la cuenta y se rechaza un cambio de apalancamiento/margen. Un cierre se rechaza si cambió la identidad de la posición revisada.

TP/SL se solicitan después de la entrada; un fill no confirma la protección. El trailing es local. El precio de mercado puede variar: la estimación de comisiones no elimina deslizamiento ni asegura consumir exactamente el presupuesto. No se han enviado órdenes con dinero real para probar esta entrega.

## Renovar una API y revisar cierres en otra PC · 1.3.66

En cada PC abrí el portable y entrá en **Configuración → Conexión y diagnóstico → Conexión Binance**. Ingresá ambas claves y pulsá **GUARDAR**. Si ya existen claves guardadas, marcá **Reemplazar la clave anterior**. Cada usuario de Windows tiene su propio almacenamiento cifrado. El ejecutable no traslada claves, historial, grids ni trailing locales. Las variables de entorno tienen prioridad y bloquean el guardado desde la interfaz. El reemplazo local no revoca la clave anterior en Binance.

- La app valida las claves nuevas con un cliente independiente y espera a que terminen las consultas en curso antes de guardar. Si la verificación falla o el motor sigue ocupado durante 30 segundos al guardar, conserva las claves anteriores.
- Para renovar con actividad abierta, comprueba la identidad de la cuenta mediante el [UID de Binance](https://developers.binance.com/docs/binance-spot-api-docs/rest-api/account-endpoints) y los [permisos de lectura y Futuros](https://developers.binance.com/docs/wallet/account/api-key-permission). El registro guarda una huella del UID. La renovación conserva la revisión de la cuenta y sus ciclos.
- Si la cuenta cambia o no se puede verificar que sea la misma, detené el automático. La app exige que la cuenta nueva esté sin posiciones ni órdenes, comprueba la anterior si puede acceder y archiva sus registros por separado. La actividad local pendiente impide el cambio. Si la API anterior ya no funciona y solo quedan cierres antiguos aptos, comprobá directamente en Binance que la cuenta anterior esté sin posiciones ni órdenes antes de aceptar archivarlos aparte. El archivo preserva los datos originales y no da por ejecutado el cierre.
- **Diagnóstico y recuperación** muestra la actividad local y los últimos cierres revisados. **Revisar cierres** adelanta la consulta automática. Para un cierre de trailing pendiente durante al menos un minuto, se contrasta la orden por su identificador, se consulta el historial si Binance devuelve -2013 y se comprueba dos veces la ausencia de posición y órdenes normales o condicionales en el par. Si [Binance ya no informa la orden](https://developers.binance.com/docs/derivatives/usds-margined-futures/trade/rest-api/Query-Order), el resultado histórico queda como desconocido. Con errores o datos ambiguos se vuelve a revisar. Esta revisión solo consulta y actualiza el registro local.

El error Binance -2015 significa rechazo de clave, IP o permisos; no permite determinar cuál de las tres causas ocurre. La interfaz indica «Saldo sin actualizar» cuando conserva datos anteriores tras un fallo. Un saldo coincidente no prueba que la nueva API esté conectada. Verificar/guardar y el diagnóstico hacen lecturas; no prueban por sí solos autorización de trading. El diagnóstico comprueba cuenta, modos y pendientes y no envía órdenes.

Referencia oficial: https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/error-code

## Posiciones y volumen — 02/10/2026

El editor de alertas expresa el volumen mínimo en millones de USDT: 50 = 50.000.000 USDT. La persistencia y el filtro mantienen la unidad USDT existente, por lo que las configuraciones antiguas conservan su valor efectivo. El encabezado del gráfico muestra volumen cotizado de 24 h en M USDT, compartido por SIM y REAL; no es volumen de la vela.

REAL conserva de positionRisk V3: precio de equilibrio, liquidación, importe firmado, margen inicial de posición y mantenimiento; configura apalancamiento/margen desde symbolConfig. Tabla compacta con TP/SL actuales y la misma barra simétrica usada en SIM. ROE aproximado = PnL abierto / positionInitialMargin × 100; el PnL abierto de Binance no es el neto de comisiones SIM. Riesgo CROSS = mantenimiento total / garantía total de cuenta; aislado usa garantía aislada con PnL. Datos ausentes aparecen como — y liquidación cero no se grafica. SIM no simula liquidaciones y no se inventa equivalencia.

Las etiquetas de órdenes y liquidación fuera de escala permanecen en el borde con flecha y «Fuera de escala», sin dibujar una línea en un precio falso. Ver todas las órdenes ajusta la escala a las órdenes; excluye LIQ para evitar que una liquidación CROSS muy lejana aplaste las velas. Las órdenes REAL vienen de las consultas vigentes de Binance, incluidas externas y con nuevo identificador, y no de los niveles históricos del ciclo local. Los cambios externos no se adoptan como órdenes propias para edición/cancelación. Actualización por consulta periódica, no User Data Stream privado.

Contrato consultado: https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade


## Saldo, cierre y navegación — 05/10/2026

Volumen 24 h del par en millones USDT sin decimales de presentación. El umbral mantiene precisión interna. Alertas: botón de par selecciona el símbolo compartido y abre Operar, sin enviar operaciones; funciona en SIM y REAL.

RealAccountProvider comparte una consulta autenticada periódica entre todas las rutas REAL. Configuración de operaciones muestra walletBalance USDT de Futures como saldo de solo lectura; al fallar conserva el dato con aviso de desactualizado, nunca inventa cero ni muestra saldo SIM. En SIM se conserva capital configurable.

Sonido de cierre: cinco tonos WebAudio sinusoidales discretos de 0,10 a 0,25 segundos, interruptor, volumen propio y prueba en Config. operaciones. Ajustes closeSoundEnabled/closeSoundVolume/closeSoundChoice persistidos y normalizados. SIM avisa desde recordClosed solo para cierres completos con cantidad ejecutada; no por reducción parcial, vencimiento sin entrada, reset o carga histórica. REAL compara posiciones no nulas de snapshots completos exitosos; avisa una vez al desaparecer una posición observada, incluyendo cierres externos. No avisa al iniciar, cambiar cuenta, recibir errores o repetir snapshot vacío. La detección por polling puede tardar unos 10 segundos y puede omitir operaciones abiertas y cerradas íntegramente entre dos consultas; no sustituye futuros eventos privados de ejecuciones.

El usuario confirmó conexión autenticada y entrada real exitosa, respaldadas por su captura. No debe afirmarse que esa lectura/entrada aún está sin comprobar. Sigue pendiente validar ciclo completo y paridad grid/automático REAL. No se enviaron órdenes desde las herramientas de desarrollo.


## Edición de protecciones REAL — 05/10/2026

Panel principal REAL permite seleccionar TP/SL propio activo, escribir precio, revisar y confirmar cambio. Reutiliza createDemoOrders.moveProtection y el motor persistente de reemplazo existente; no duplica lógica de Binance ni adopta órdenes externas. Main anota editableProtection solo cuando clientAlgoId corresponde al ciclo local activo y el estado remoto/local es NEW, closePosition y no hay cambio incierto. Renderer no decide propiedad por prefijo del identificador. Motor vuelve a verificar identidad y reglas antes de cancelar y antes de crear; respuesta incierta no provoca reenvío ciego. UI invalida confirmación cuando cambia la orden. El reemplazo cancela antes de crear, por tanto existe intervalo sin esa protección; fallo se informa, no se presenta éxito sin CONFIRMED. No habilita aún arrastre REAL, adopción de SL externo, grid automático ni gestión parcial.


## Grid REAL ejecutable local — 06/10/2026

`grid-execution.js` reutiliza `dca-plan`, `demo-risk` y `demo-protection`. `createDemoOrders` serializa comandos, consultas y envío con el diario existente; el vault impide reemplazar credenciales con grids no terminados. No copia el simulador ni sus fills: Binance confirma cada ejecución.

En una posición propia con TP/SL activos, el panel principal permite calcular de 1 a 20 reentradas, separación, factor y presupuesto adicional USDT/% disponible. Revisión caduca en 30 segundos; activar consume el token y revalida cuenta, posición, operaciones previas, reglas y revisión de credenciales. El presupuesto incluye margen y dos comisiones estimadas, se reserva localmente y se descuenta del disponible para otras entradas. Los niveles se muestran en el gráfico como «local» y en una tabla con precio, cantidad, importe, porcentaje ejecutado y estado.

Es un grid LOCAL secuencial, no órdenes GTC depositadas por anticipado: cada consulta de unos 5 segundos comprueba si el precio de marca alcanzó el nivel y envía LIMIT IOC, una reentrada por ciclo. Puede omitir un toque breve entre consultas. El resto no ejecutado se cancela por IOC; una ejecución parcial o vacía pausa el plan y no se reintenta. Reanudar continúa con el siguiente nivel. Es necesario mantener la aplicación abierta; cambiar de pestaña no detiene un grid activado. Reiniciar conserva el plan pausado y exige reanudación explícita; solo se concilian los envíos ya registrados.

Persistir SENDING y clientOrderId antes de POST. Timeout/respuesta incierta pasa a UNKNOWN y solo consulta el mismo id, nunca reenvía. Conciliar cantidad, identidad, orden y ejecuciones posteriores al último trade conocido antes de continuar. Cambios externos, comisión, apalancamiento, reglas o SL alcanzado detienen nuevas entradas. Todos los niveles deben estar antes del SL al activarse. Un mismo par no tiene dos grids locales activos.

Tras un fill confirmado se recalculan TP/SL con el promedio nuevo y las distancias porcentuales de los niveles vigentes al activar el grid, mostradas en la revisión; un TP configurado por precio conserva su precio. No se restauran porcentajes anteriores a una edición de TP/SL. Se reutiliza el reemplazo persistente existente: cancelar y recrear deja un intervalo sin ese nivel; ante fallo se pausa y se informa. Trailing local vuelve a WAITING tras rebase confirmado. No se activa un grid con trailing ya iniciado. Para editar TP/SL desde la app hay que cancelar antes las reentradas.

Cancelar libera la reserva y no cierra la posición ni cancela TP/SL. Si hay un envío incierto, exige comprobar estado terminal en Binance; si no se pudo conciliar la protección, conserva aviso de revisión. Un plan sigue accesible aunque desaparezca la posición. Pausar/cancelar está disponible aun con datos de cuenta desactualizados; reanudar exige datos recientes y validación privada. Pausar no revierte una orden que ya se haya enviado.

Limitaciones: consultar y enviar no es una transacción atómica con Binance. Un cierre externo/SL concurrente con un envío puede alterar la exposición antes de la siguiente conciliación. Las comisiones/funding/margen se estiman; la reserva local no bloquea operaciones hechas fuera de la app. No afirmar operación desatendida ni garantía de no liquidación. Aún faltan entrada inicial+grid en una sola revisión, automático por perfiles ON, sumar/reducir manualmente, edición individual de reentradas y arrastre REAL, eventos privados y contabilidad completa por ciclo. La entrada REAL reportada por el usuario no valida estas nuevas reentradas; pruebas de desarrollo solo con dobles de Binance, sin dinero real.


## Reducción parcial REAL — 06/10/2026

El panel de una posición REAL permite Reducir %, Revisar reducción y Confirmar reducción REAL. Utiliza el mismo comando preview/submit, diario y reconciliación del motor existente, con acción REDUCE; no duplica cliente ni firma. Porcentaje mayor que cero y menor que 100; cierre total mantiene botón separado. Redondea hacia abajo al paso común LOT_SIZE/MARKET_LOT_SIZE y verifica que la cantidad enviada y la restante respeten filtros. La revisión dura 30 segundos, fija la identidad/versión de posición, revisión de credenciales y cantidad máxima. Si cambió la posición se rechaza antes de enviar.

Enviar MARKET reduceOnly y lado contrario a la posición. Un grid local debe cancelarse antes de reducir; no se reactiva automáticamente. Confirmación verifica identificador, par, lado, tipo, cantidad y reduceOnly. Resultado incierto se consulta, no se repite. Tras confirmar ejecución y posición restante, TP/SL closePosition propios conservan precios: solo se actualiza identidad local, sin cancelarlos/recrearlos. Trailing conserva su mejor precio y umbral para la cantidad restante. Ante datos transitorios faltantes se mantiene el registro pendiente para conciliar; un cambio externo verificado deja advertencia y requiere revisar protecciones. No se adopta una protección ajena.

Pruebas de desarrollo con cliente falso, sin operaciones reales. Sumar manualmente, arrastrar órdenes REAL, automático por alertas, integración entrada+grid, eventos privados e historial completo siguen pendientes.


## Automático REAL — 07/10/2026 (estado vigente)

La barra Automático en modo REAL abre una revisión y exige «Activar con dinero REAL». Escanear debe estar activo, la cuenta actualizada y el mercado conectado. Arranca apagado; no recupera autorizaciones tras reiniciar. Solo acepta alertas nuevas de perfiles ON. Conserva subida → SHORT y bajada → LONG.

Configuración soportada: entrada MARKET, First price 0, TP y SL obligatorios, One-way y Single-Asset. El apalancamiento y modo de margen deben coincidir con los configurados en Binance para cada par; la aplicación no los cambia. Todas las reentradas deben quedar antes del SL. El máximo simultáneo cuenta símbolos ocupados por posiciones, órdenes pendientes o grids locales.

El presupuesto USDT o % del disponible cubre entrada, grid y comisiones estimadas de entrada y salida. Se reparte por pesos 1, factor, factor², etc. Por ejemplo, cuatro entradas con factor 2 usan pesos 1+2+4+8=15. Se validan mínimos, pasos, fondos y protecciones antes de enviar. Después de confirmar la entrada y sus TP/SL se activa el grid con el presupuesto restante. Si esto falla, se conserva la posición y sus protecciones confirmadas, se registra el problema y se desarma el automático para revisión. La secuencia no es una transacción atómica de Binance.

`automatic-trading.js` controla autorización temporal, perfiles, antigüedad, deduplicación y auditoría; `AutomaticTradingContext` conecta el scanner existente a los cinco métodos IPC permitidos. `demo-orders.executeAutomatic` reutiliza submit, dimensionamiento, protección y grid; no copia ejecuciones ficticias de SIM. La autorización se renueva cada 2 segundos y vence tras 10 segundos sin comunicación. Cambiar configuración operativa/perfiles, cuenta, modo, detener escaneo o perder conexión desarma nuevas entradas. Cambios cosméticos/sonidos no alteran la estrategia. Se conservan hasta 500 registros; la configuración muestra los últimos 20.

Detener el automático impide nuevos envíos aún no realizados cuando se comprueba la autorización; no revierte una petición ya enviada ni cierra posiciones o cancela grids activos. Las respuestas inciertas se concilian por su identificador, sin repetir la entrada. El grid y trailing requieren la aplicación abierta; suspensión del equipo e interrupciones pueden afectar la gestión. El grid local consulta aproximadamente cada 5 segundos, usa LIMIT IOC y pausa ante ejecución parcial. No equivale a dejar todas las órdenes descansando en Binance.

Pendientes de paridad: sumar a posición REAL, arrastrar niveles desde el gráfico, unificar entrada+grid manual, eventos privados de cuenta e historial completo con contabilidad. Falta la prueba autenticada de este nuevo ciclo automático, incluyendo reconexión y cambios externos. Las secciones fechadas anteriores son historial del desarrollo y pueden describir funciones entonces pendientes.


## Aportes y entrada manual con grid — 07/10/2026 (último avance)

**Sumar REAL:** en una posición con TP/SL propios activos, el importe USDT o % disponible se interpreta como aporte adicional, incluyendo margen y dos comisiones estimadas. Revisar aporte muestra cantidad, presupuesto y protecciones; Confirmar aporte REAL envía MARKET en el mismo sentido. Se comprueba identidad de posición, fondos netos de reservas, límite de apalancamiento de la posición completa, órdenes propias y ausencia de grid activo. Cancelar antes el grid, no basta pausarlo.

Reutiliza submit/sizeBudget/assessEntry y diario de órdenes. Antes del envío guarda la última ejecución del par; después concilia userTrades, identificador, cantidad ejecutada y posición. Respuestas inciertas, fallos transitorios o cambios externos conservan el diario para verificar sin repetir POST. Ejecuciones parciales terminales incorporan solo lo ejecutado. TP/SL closePosition conservan precios e identificadores; adoptResize actualiza su identidad sin cancelar/reemplazar órdenes. El trailing local reinicia WAITING con el nuevo promedio. El cambio del promedio modifica la distancia porcentual a TP/SL, aunque los precios se mantengan.

**Entrada manual con grid:** activar Entrada con grid en el ticket sin posición, elegir órdenes totales, separación, factor y máximo simultáneo. Una sola revisión/confirmación cubre el presupuesto completo. previewStrategy/submitStrategy reutilizan executeAutomatic, el mismo preflight y flujo de entrada→protecciones→grid. El token del proceso principal vence a los 30 segundos, es de un solo uso y queda ligado a la revisión de claves, presupuesto y cantidad máxima inicial. Se revalidan contrato, fondos, apalancamiento, ocupación y grid antes de enviar. No activa el automático ni el scanner.

Si entrada ejecutada pero protección/grid no se completa, se informa y no se repite. Las reentradas son locales y requieren aplicación abierta. La revisión presenta estimaciones: precios y distribución final pueden cambiar con la ejecución y las reglas del contrato. Los tests usan clientes falsos; falta validar estos nuevos flujos contra Binance.

Pendientes vigentes: arrastre de niveles REAL en gráfico, eventos privados y reconstrucción completa de historial/contabilidad; pruebas autenticadas integrales y de reconexión. Sumar e integrar entrada+grid manual ya no están pendientes. Las notas fechadas anteriores son historial.


## Arrastre de protecciones REAL — 07/10/2026 (último avance)

TP/SL propios activos se pueden arrastrar en el gráfico; se ajustan al tick del contrato y al soltar abren una revisión, sin envío inmediato. Confirmar cambio REAL reutiliza moveProtection. La revisión vence a los 30 segundos y se bloquea ante cambio de posición, orden, par, cuenta desactualizada o grid activo. Los niveles de liquidación, promedio, grid y órdenes externas no se arrastran en REAL, ni se muestran botones de cancelación directa desde el gráfico. SIM conserva sus gestos existentes.

La confirmación lleva identidad de posición y precio anterior; el proceso principal los vuelve a comprobar. Si Binance muestra un trigger distinto bajo el mismo identificador, el motor informa cambio externo y no cancela para reemplazarlo. Cambiar un TP/SL sigue siendo cancelación y creación, no modificación atómica: puede existir un intervalo sin esa protección. Cancelar antes el grid para editar niveles.

Al regresar a la ventana o pestaña REAL se solicita una actualización de cuenta y órdenes, con límite de frecuencia. Los identificadores externos reemplazados actualizan sus líneas; ante error se conservan los últimos datos identificados como antiguos. Esto sigue siendo consulta REST/polling; no se implementó todavía el stream privado de eventos.

Pendientes vigentes: eventos privados, reconstrucción completa de historial/contabilidad y validación autenticada integral. El arrastre TP/SL propio REAL ya está conectado; no implica edición de órdenes externas ni niveles locales del grid. Pruebas con clientes falsos, sin órdenes de dinero real enviadas durante desarrollo.


## Eventos privados de cuenta — 07/10/2026 (último avance)

`futures-user-stream.js` conecta User Data Stream después de una lectura autenticada de cuenta. El cliente existente crea/renueva listenKey mediante POST/PUT `/fapi/v1/listenKey`, solo con encabezado API key. WebSocket usa `/private/ws/{listenKey}` en el host correspondiente a REAL/DEMO. La clave temporal queda en memoria de Electron: no se persiste, no se envía a React y los errores de red no se registran con su URL.

Eventos ACCOUNT_UPDATE, ORDER_TRADE_UPDATE, ALGO_UPDATE, ACCOUNT_CONFIG_UPDATE, MARGIN_CALL y rechazo condicional invalidan la vista. El renderer recibe exclusivamente entorno, estado, secuencia y fecha. Agrupa avisos y consulta snapshots/órdenes aproximadamente un segundo después; no calcula saldos aplicando deltas ni ejecuta operaciones a partir del mensaje privado. Si llegan eventos durante una consulta, programa otra al finalizar. Se conservan consultas de respaldo cada 10 segundos y actualización al recuperar foco.

Sesión renovada cada 30 minutos; reconexión con espera creciente hasta 60 segundos, y espera mayor ante rechazo HTTP de límites/restricción. Detecta listenKeyExpired, silencio de transporte prolongado y rotación de conexión. Un cambio de revisión de credenciales invalida sockets anteriores y sus respuestas tardías. El cierre de app termina el socket; no se elimina la listenKey por REST para no invalidar otros consumidores que compartan la sesión. Los pings del servidor mantienen la detección de actividad incluso cuando no hay operaciones.

Estado visible en el panel: Eventos de cuenta conectados o Reconectando eventos; consultas periódicas activas. LIVE indica conexión abierta, no garantiza haber conciliado todos los eventos. No hay registro durable de eventos ni reconstrucción contable a partir de ellos. La reconciliación de órdenes/protecciones continúa en el motor existente; el flujo privado acelera actualización de la interfaz sin sustituir comprobaciones previas a envíos.

Fuentes verificadas: [sesión REST](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/user-data-streams), [rutas privadas vigentes](https://www.binance.com/en-NG/support/announcement/detail/ebf9b0aa9eca4ff3804eef6fb09ba32a). Pruebas de reconexión, expiración, claves, mensajes viejos, keepalive, sanitización y ráfagas usan clientes/sockets falsos. Validación autenticada de este bloque pendiente.

Pendientes vigentes: historial completo y contabilidad (comisiones/funding/cierres parciales), recuperación histórica y validación autenticada integral de los nuevos ciclos. Los eventos privados ya están integrados como invalidación de datos, no como fuente contable única.


## Actualizacion del 20 de octubre de 2026

Ver [FEATURES.md](FEATURES.md) para funciones actuales y [ARQUITECTURA.md](ARQUITECTURA.md) para tecnologia, persistencia, limites del historial visual y propuesta de fuentes informativas. Esta entrega incorpora flechas de ejecuciones, voz de cierre y configuracion de protecciones desplazable con actualizacion de datos.

### Laboratorio de backtesting (1.2.0)
Abrí **Backtesting** y consultá la guía completa en **Ayuda**. Esta primera etapa prueba una configuración fija con archivos históricos públicos; permite comparar regímenes rápido/lento y guardar perfiles de investigación. No crea alertas reales ni modifica el automático. Desde 1.3.0, Búsqueda robusta explora rangos con ajuste/validación/prueba final separados, sensibilidad a parámetros vecinos y costos duplicados. Hasta 1096 días de datos; volumen expresado en millones de USDT. Lateralización y generación de alertas reales siguen pendientes. Los resultados son simulaciones con supuestos explícitos, no probabilidades garantizadas.

## Operar · Grid interactivo (1.3.67)

En Orden única y Grid, el importe manual fijo en USDT es el tamaño nocional solicitado. Para 100 USDT a 10x, el margen inicial teórico es 10 USDT, más la reserva de comisiones. La cantidad final depende de los pasos del contrato y del precio de ejecución. El importe del grid se reparte entre todos sus niveles, incluida G1. Los borradores y plantillas manuales conservan el número guardado con la nueva interpretación. El porcentaje sigue siendo una fracción del disponible para margen y costos. El automático mantiene sus propias unidades.

1. En Grid elegí LONG o SHORT y pulsá **Simular**. Los cambios de precio mueven G1 a mercado y las reentradas libres. Una entrada limitada usa el precio elegido.
2. Arrastrá una etiqueta rosa para fijar ese precio. La casilla excluye temporalmente el nivel y la cruz lo elimina del dibujo. El resto conserva sus importes. **Restablecer** vuelve a generar los niveles con los campos actuales. **Salir** descarta la simulación.
3. La línea PROM se calcula con las cantidades ajustadas. El retroceso indica el regreso al promedio bruto. El cuadro se mueve arrastrándolo. La distancia desde cada extremo se compara con el objetivo personal de esa dirección (inicialmente 200 % para SHORT y 50 % para LONG). El color es informativo.
4. En REAL se puede enviar el plan directamente con **LONG REAL** o **SHORT REAL**. G1 debe estar incluida. Las órdenes excluidas no forman parte del envío. Si ya existe una posición del mismo par, el simulador no abre una segunda entrada. Salí para usar los controles normales de ajuste de posición. SIM permanece local.

El cálculo se basa en la [metodología de liquidación USDⓈ-M de Binance](https://www.binance.com/es-AR/support/faq/detail/b3c689c1f50a44cabb3a84e663b81d93). En One-way con un solo activo se comprueba el tramo correspondiente al nocional al precio de liquidación. CROSS combina la billetera cruzada, la comisión proyectada y el resultado flotante menos el mantenimiento de otras posiciones cruzadas, manteniendo sus precios de marca constantes. ISOLATED considera el margen de la posición. Se revisan los pasos intermedios del grid. El cálculo es una estimación que puede variar con la ejecución, otros contratos, comisiones y financiación. Si faltan los tramos o el saldo necesario se indica «No disponible». SIM no consulta credenciales reales.

Las consultas del simulador REAL son de lectura. El gráfico usa la cotización local y actualiza los datos de cuenta periódicamente. Tras pulsar el botón de ejecución, el motor conserva el plan personalizado en el registro de la entrada para conciliar respuestas tardías. Las órdenes a mercado pueden ejecutarse a otro precio. Si hay cambios incompatibles, se mantienen los controles que impiden duplicar envíos.
