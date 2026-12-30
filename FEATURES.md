# FuturaSignals · funciones actuales

## Capital · Oportunidades Spot y Compras Spot (1.3.75)

- Buscador con filtros de recuperación o impulso, volumen, cambio y confirmación en velas cerradas de 15 minutos. Muestra los criterios faltantes y permite elegir pares.
- Compras reales opcionales en USDT, pausa propia y autorización recurrente. Presupuesto independiente para reservas de Capital o saldo libre de Spot. Protección de saldo, espera por par y límite de precio.
- Historial local por cuenta. Una sola orden limitada de ejecución inmediata por cierre. Las ejecuciones parciales se contabilizan por el gasto confirmado. Un envío incierto bloquea nuevos envíos hasta conciliarlo.

## Capital · primera etapa (1.3.74)

- Gestión opcional de ganancias en REAL. Reserva configurable en Spot USDT por objetivos sobre el resultado neto realizado, con recuperación de pérdidas, revisión de movimientos externos y conciliación en Binance.
- Reducción progresiva del porcentaje de estrategias seleccionadas, edición manual, pausa, gráficos reales e historial local por cuenta. No se agregaron compras ni búsqueda de oportunidades.
- Limitaciones y activación en README.md y en Ayuda → Capital.

## Hora local y alertas portátiles (1.3.73)

- Ejes y cursores de Operar, Backtesting y Radar siguen la zona horaria de Windows. El calendario de Radar agrupa por fecha local.
- Config. alertas exporta e importa alertas exclusivas de backtesting por par. El archivo incluye el presupuesto editado y las protecciones. Un candidato compatible también se puede exportar desde los resultados. Las importadas quedan apagadas y reservan su par. Los duplicados existentes se conservan.
- La entrega de Windows incluye el prompt de reconstrucción.

## Alertas y anuncios de Binance (1.3.72)

- Al guardar una alerta se resalta el campo inválido y se indica el rango permitido. Momentum LONG empieza con 10 % en 5 minutos, mínimo de 0,001 USDT y volumen de 10 a 15 millones de USDT en 24 h. La vigencia inicial es de 8 segundos y admite de 1 a 15.
- Radar muestra los anuncios recientes en Resumen. El directorio público complementa el canal en vivo al inicio y periódicamente con hasta 10 publicaciones por categoría. Los avisos de voz omiten el historial anterior a la conexión.

## Momentum LONG y estrategias REAL por alerta (1.3.71)

- En Config. alertas creá una alerta, elegí Momentum LONG y definí la subida y su ventana de 1 a 60 minutos. Guardar un perfil nuevo de Momentum o cambiar de tipo de entrada lo deja apagado. Reversión conserva la regla histórica.
- En REAL → Configuración → Estrategia seleccioná la alerta y activá Estrategia propia. Elegí el importe, revisá el SL, las salidas y el límite de posiciones. Guardá y activá la alerta en Config. alertas. El automático REAL y el escaneo se activan como antes. Las alertas exclusivas de Backtesting conservan sus propios parámetros.
- Momentum requiere presupuesto propio y SL. Arranca con porcentaje sin completar, 1x, margen aislado, una posición simultánea, sin grid, sin reducción heredada y con bloqueo al cerrar. TP, SL y trailing parten de los valores generales y se editan por alerta. El máximo general de posiciones sigue vigente.
- El modo Riesgo por operación en USDT exige SL y grid apagado. El tamaño usa distancia del SL, dos comisiones taker y un margen estimado por desvío de cada lado (el configurado en Momentum, 0,25% en Reversión). La pérdida real puede superar esa estimación.

### Selección y ejecución

Los filtros de precio y volumen de 24 horas admiten mínimos y máximos. Cero en los máximos los deja abiertos. La lista blanca exime solo los mínimos. Los pares reservados explícitamente limitan el universo y tienen prioridad aunque el par salga de los filtros. Se editan en la alerta y con clic derecho en el scanner seleccionando esa alerta. Si no se indican pares se reserva el universo filtrado. La reserva por filtros se mantiene durante una ventana desde el último dato elegible observado mientras sigue activa. Las reservas exclusivas anteriores tienen prioridad. Entre perfiles Momentum se priorizan los pares explícitos y luego el orden de las alertas. No automático prevalece sobre todas las entradas automáticas.

La subida se mide desde el mínimo de la ventana. Antes de entrar se comprueban el precio, los límites, la ruptura opcional del máximo de los minutos cerrados anteriores, el volumen relativo y las compras agresivas. Se suma el volumen USDT de los últimos N minutos incluyendo el minuto actual sin extrapolarlo. Se compara con el promedio de hasta 12 ventanas anteriores de igual longitud. La proporción compradora es volumen taker comprador sobre el total. Los filtros iniciales son 2×, 55%, ruptura activada, vigencia 8 s y desvío estimado 0,5%. Son editables. Se verifica el libro de órdenes para la cantidad calculada. Una orden de mercado puede ejecutarse a otro precio.

El bloqueo por cierre se guarda localmente por cuenta. Se aplica a entradas confirmadas, se conserva mientras se verifica el cierre y se libera manualmente desde el scanner o Config. alertas. Los cierres parciales no liberan el par. Usá una sola instancia conectada para gestionar la cuenta.

### Scanner y estadísticas

Los botones 1h, 4h, 12h, 1d, 2d, 3d y 4d conservan la misma fila. Los períodos de varios días consultan en segundo plano las velas de un minuto de hace 48, 72 o 96 horas. Se muestra el ranking con las referencias disponibles a medida que llegan, sin sustituir valores ausentes por otros períodos.

En Estadísticas REAL el desglose por alerta usa ciclos cerrados vinculados por identificadores de órdenes. Las observaciones de subidas del 5%, 10%, 15% y 20% desde el mínimo de cinco minutos se registran desde esta versión con cotizaciones en vivo. Cada cruce se mide desde el primer precio observado que alcanzó el umbral. Se cuenta qué ocurrió primero entre un avance adicional del 10% y un retroceso del 5%, o si pasó una hora sin ambos. Las ventanas pueden solaparse entre umbrales. Se descartan seguimientos interrumpidos por desconexión, reinicio o más de 15 segundos sin datos del par. Sin relleno histórico ni operaciones ficticias. Se conservan localmente las últimas 10.000 observaciones completas y hasta 5.000 vínculos de órdenes por cuenta.

## Direcciones por alerta y reducción defensiva REAL (1.3.70)

En Config. alertas, Solo LONG y Solo SHORT restringen las entradas automáticas de cada perfil. Se conserva la señal original y la posibilidad de operar manualmente. Un par no puede figurar en ambas listas del mismo perfil. El clic derecho en Mercado / Scanner permite editar una alerta o todas, restaurar Normal y cambiar la lista blanca. No automático tiene prioridad en todos los perfiles. Si hay direcciones distintas, «por alerta» detalla cada una al pasar el mouse.

En REAL, Configuración → Estrategia permite activar la reducción para nuevas posiciones y, con una casilla adicional, aplicar los valores a todas las abiertas. En Posiciones → Configurar se puede cambiar cada posición. Desactivar la regla general detiene las reducciones heredadas y respeta las individuales. Los ajustes y el seguimiento quedan en esta instalación y cuenta. Usá una sola instancia conectada para gestionar una posición.

La reducción viene apagada. En 1.3.76 se puede activar B, C o ambas con tres etapas editables por modalidad. Por defecto espera la ejecución de todas las reentradas vigentes y la conciliación del promedio. Una cancelación confirmada quita el nivel de la espera. Si se elimina G8, deben completarse las vigentes hasta G7. Si se desmarca la espera, una señal puede cancelar las reentradas restantes del grid antes de volver a evaluar el cierre.

B sigue el máximo en SHORT o el mínimo en LONG al llegar a la activación adversa del 30 % desde el promedio. En rebotes del 5 %, 10 % y 15 % intenta cerrar el 10 %, 15 % y 25 % respectivamente mientras el precio siga en contra. C usa la pérdida neta del ciclo del par sobre el saldo USDT de Futuros registrado al habilitar C para esa posición. Incluye el resultado pendiente a precio de marca, el realizado, comisiones y funding. Si falta información, C espera sin deshabilitar B.

Las nuevas reglas calculan sobre la cantidad previa a la primera reducción. C busca cierres acumulados del 20 %, 40 % y 60 % al perder 1 %, 2 % y 3 %. Descuenta las reducciones anteriores. Si coinciden B y C se cumple el mayor objetivo con una orden. Se aplica un límite conjunto editable del 60 % y se redondea hacia abajo por lote. Las reglas B anteriores mantienen el cálculo sobre el remanente hasta editarlas.

Cada paso usa una orden MARKET reduceOnly y respeta los mínimos y pasos del contrato. Se conserva el progreso al reiniciar. Una respuesta incierta queda pendiente de conciliación y un rechazo requiere revisión. El estado se consulta en Configurar. Es una función local que requiere Futura abierta y conectada. Si solo se activa B, sin retroceso puede no haber ningún cierre. Cada reducción en pérdida realiza parte de esa pérdida y puede generar comisiones. El SL se configura por separado.

## Aportes con TP externo (1.3.41)

La conciliación de una sustituta ausente reconoce un TP de cierre confirmado con precio de contrato aunque la orden anterior usara precio de marca. Consulta además esa protección por su identificador antes de liberar el bloqueo; conserva su configuración. Antes de rechazar un aporte por una modificación UNKNOWN/SENDING, realiza conciliación de solo lectura (nunca avanza READY ni reenvía órdenes). Pruebas de aportes LONG/SHORT conservan el TP externo y envían una sola entrada.

## Conciliación y rendimiento (1.3.40)

Una edición condicional de cierre sin confirmar bloquea su par, no los demás. Las condicionales que pueden abrir exposición conservan el bloqueo general. Se reconoce una sustituta confirmada aunque después haya sido cancelada/expirada/rechazada. Una sustituta de cierre ausente solo se archiva con consultas repetidas, original cancelada, cuenta estable y posición original cambiada/cerrada; si hay posición abierta, exige otra protección equivalente vigente. No se reenvía, no se inventa ejecución y no se eliminan registros.

El historial global pagina antes de copiar los datos, consulta metadatos para omitir archivos frescos y evita copias completas al guardar un par. Los ticks y consultas frecuentes de Grid seleccionan únicamente ciclos activos. Se conservan todas las operaciones archivadas y la persistencia previa al envío. Los errores de preparación manual se conservan en diagnóstico.

## Diagnóstico de resultados (1.3.39)

Resultados incluye un diagnóstico desplegable de todos los ciclos cerrados: ganancias y pérdidas netas, LONG/SHORT, motivo de cierre y máximo nivel Grid ejecutado. Incluye costos y funding en el neto, sin descontarlos dos veces. Las posiciones abiertas y su PnL flotante se muestran aparte. OHLC/OLHC son escenarios alternativos y no se suman.

La búsqueda individual muestra ajuste, validación y costos duplicados del candidato seleccionado; el comparador muestra validación y costos duplicados de cada variante, sin abrir nuevas pruebas finales. Los motivos de descarte siguen siendo los del algoritmo existente. Los resultados guardados antes de esta versión requieren una nueva prueba para obtener el desglose completo.

Actualizado: 20 de octubre de 2026.

Corrección posterior: promedios de Binance con más de 18 decimales ya no interrumpen TP/SL y grid. Selección explícita Voz/Sonido por perfil, audio habilitado en la ventana de escritorio y recuperación de flechas guardadas aunque falle la consulta de respaldo.

## Ejecuciones y avisos

- Flechas pequeñas en el gráfico: BUY verde hacia arriba y SELL roja hacia abajo, en el tiempo y precio de ejecución. Incluyen entradas, reentradas y cierres; las órdenes pendientes no generan flechas.
- En REAL se combinan eventos privados WebSocket y consulta de respaldo, deduplicados por identificador de ejecución. Caché local separado por cuenta y símbolo, hasta 10.000 ejecuciones por símbolo; no representa una descarga ilimitada del historial anterior.
- En Config. alertas se puede elegir la voz Androide digital o los sonidos y probarlos. En Config. operaciones se conservan cinco sonidos de cierre y se agrega la voz «par cerrado».
- La ventana de configuración se mueve desde su título. Ante cambios externos permite actualizar datos conservando los campos editados; una respuesta incierta sigue requiriendo revisión.
- El SL se valida frente a las reentradas pendientes tanto al introducir porcentaje como precio. El gráfico sigue el identificador de reemplazo confirmado al mover protecciones.
- La barra superior da más espacio al último aviso operativo, incluido un resultado exitoso. Las fuentes de noticias están estudiadas en ARQUITECTURA.md; todavía no se descargan noticias.

Última actualización: voz local masculina Androide digital (solo lado y par deletreado), campos de operaciones de 180–210 px, arrastre habilitado para condicionales externos ALGO compatibles. Una pérdida de heartbeat pausa entradas y recupera la misma sesión al volver la comunicación; no reactiva sesiones detenidas ni reenvía señales caducadas. Alertas anteriores a cambios de configuración quedan omitidas con motivo.

## Operar

- Terminal de Binance USD-M Futures, con modos REAL y SIM independientes.
- Entradas manuales a mercado o limitadas; orden única o grid con entrada G1 y reentradas numeradas.
- Eventos privados WebSocket actualizan posiciones y ejecuciones confirmadas sin esperar al refresco de respaldo.
- Grid nativo: reentradas LIMIT alojadas en Binance; despliegue concurrente acotado y conciliación por identificador. Un envío incierto no se repite automáticamente.
- Arrastrar una orden modifica su precio y conserva la cantidad. Las órdenes externas compatibles también se editan conservando sus atributos; no todos los tipos admiten arrastre.
- TP, SL y trailing configurables por posición. El trailing local requiere aplicación abierta y conexión.
- Posiciones compactas con texto de 13 px, lado LONG verde/SHORT rojo, par blanco e iconos locales con iniciales de respaldo.
- Barra de 7 px con porcentaje visible: avance favorable hacia activación del trailing (o TP), adverso hacia SL. El 100% verde no significa cierre; la activación confirmada se indica como activa. Sin objetivo no se inventa progreso.
- Liquidación y margen proceden de Binance. Tras cambios de posición se solicita actualización agrupada a los 500 ms; la respuesta se muestra sin esperar a órdenes pendientes. Es un plazo de consulta, no una garantía de latencia de red.
- Configurar abre TP/SL/trailing y datos de riesgo de la posición elegida. La cruz roja permite cerrar esa posición completamente.
- Gráfico y paneles redimensionables; distribución persistente. Historial y ejecuciones conservan encabezados durante el desplazamiento.

## Alertas y automático

- Perfiles configurables por movimiento, período, dirección, precio, volumen y lista de pares.
- Activación directa de Automático. Una nueva señal sobre un par ocupado se omite.
- Las entradas esperan brevemente al motor ocupado y vuelven a validar vigencia y estado antes del envío. La señal conserva su límite de vigencia; no se ejecuta una señal vencida.
- El apalancamiento automático puede reducirse según el par y sus límites, sin aumentarlo; los cambios confirmados quedan en Binance. La sincronización de margen exige un par sin posición ni órdenes incompatibles.
- Alertas no ejecutadas muestra motivos y permite limpiar la vista sin borrar los registros necesarios para conciliar operaciones.
- Escaneando usa una estela verde de ida y vuelta; respeta la preferencia de movimiento reducido. La animación indica escaneo activo, no ejecución de órdenes.

## Sonidos, configuración y estadísticas

- Sonidos distintos de alerta, entrada confirmada, reentrada y cierre. Volumen e interruptores configurables.
- La entrada REAL suena cuando aparece una posición confirmada, una vez por ciclo; no por enviar una solicitud ni por una limitada sin ejecución. La carga inicial y reconexión se toman como referencia silenciosa.
- El audio de ejecución espera al aviso de alerta, con espera máxima de cinco segundos; nunca retrasa el motor de órdenes.
- Configuración de alertas centrada. Configuración de operaciones organizada en bloques compactos; conserva desplazamiento en ventanas pequeñas. La actividad automática duplicada se retiró de esta pantalla.
- Estadísticas diarias, semanales y mensuales con curva acumulada de resultados cerrados, filtros y métricas de cierres. No incluyen funding ni ganancias abiertas.
- Ayuda integrada con explicación de margen, distancia, progreso, protecciones y sonidos.

## Distribución y validación

`npm test` ejecuta las pruebas del motor; `cd src && npm test -- --watchAll=false --runInBand` ejecuta las de interfaz. `npm run release:win` verifica fuentes, ejecuta ambas suites, compila y genera un portable Windows x64 y un ZIP con documentación y hashes.

Las pruebas automatizadas y las comprobaciones visuales usan datos sintéticos. No implican validación autenticada de operaciones ni garantizan ejecuciones, precios o latencias. No se incluyen credenciales, perfiles locales, capturas privadas ni registros de cuenta en el repositorio.

## Voz KITT y noticias RSS

Panel SVG de tres columnas rojas conectado a Web Audio AnalyserNode: negro en silencio. RSS públicos de CriptoNoticias (https://www.criptonoticias.com/feed/) y Reserva Federal (https://www.federalreserve.gov/feeds/press_monetary.xml), consulta cada 5 minutos configurable a 2/15. Lectura opcional de título o resumen RSS, sin traducir; no reproduce el archivo antiguo al iniciar. Windows SAPI Pablo genera WAV local por IPC restringido, con texto JSON por stdin, sin ejecutar contenido externo. Preferencias y noticias ya vistas en localStorage; feeds en memoria, sin API key. Alertas y ejecuciones interrumpen noticias. No interviene en locks ni envíos del motor de trading.

## 1.1.1 · Portabilidad y noticias (2026-10-22)
- La interfaz se carga con loadURL(pathToFileURL(...).href), sin la recodificación de loadFile que se reprodujo con rutas Windows que contienen [] o %. trusted-interface compara rutas file: normalizadas, ignora solo el hash de HashRouter y conserva la comprobación de frame principal. Misma regla para IPC, noticias, eventos de cuenta/precios y navegación; no se permite otro documento, query, protocolo ni subframe.
- Diagnóstico del portable accesible sin claves: comunicación, ruta, escritura/lectura, cifrado, hora/red pública Binance. Informe copiable con versión y huella de build; no incluye rutas personales, claves ni datos de cuenta. Nunca envía órdenes. Canal de diagnóstico limitado al webContents de la ventana principal.
- Conexión Binance siempre expandida, campos API en dos columnas en pantallas amplias. Aviso de cierre exclusivo: Voz / Sonido / Silencio, conservando preferencias previas.
- Noticias modelo ventana de dos titulares: desplazamiento vertical lento, letra16, círculo accesible tipo checkbox en esquina que recuerda títulos/resúmenes en localStorage. Sin selector ni botón Pausar externo. Hover/foco/diálogo pausan; reduced-motion detiene animación. Click conserva la lista completa. Barra distribuye acciones, margen/disponible, mensajes, noticias y saldo/conexión.
- Prueba Electron scripts/smoke-portability.cjs cubre seis rutas trasladadas, Unicode, corchetes y porcentajes, con IPC real y sin claves. Validación autenticada en la otra computadora sigue pendiente.


## 1.1.2 — Distribución, historial y cierres
- Mercado y ticket acompañan la altura del gráfico y del divisor de posiciones.
- Franja de noticias e información ajustable (56–220 px), persistida en localStorage; divisores finos.
- Noticias en bucle con contenido suficiente para cubrir la altura y conservación ante respuestas vacías temporales.
- Historial: par seleccionable y aviso inmediato al terminar de guardar cierres; consultas deduplicadas.
- Flechas: caché de ejecuciones inmediata, coordenadas por tiempo/precio y recuperación al recrear el gráfico.
- Líneas de órdenes conservan su precio real: las etiquetas con flecha indican niveles fuera de escala; «Ver todas las órdenes» ajusta el gráfico.
- Trailing: despertar por WebSocket, marcas de tiempo de disparo y envío; cancelación del grid en grupos de hasta tres, confirmando cada resultado antes del cierre.


Historial REAL paginado: 15 operaciones por página, carga de detalles solo de esa página y conservación completa de los datos para estadísticas. Se elimina el refresco rápido cuando la caché no tiene consultas pendientes.

## Correcciones 1.1.4 · 23 de octubre de 2026

- Rueda junto a Parámetros: mostrar/ocultar flechas sin borrar ejecuciones. Preferencia persistente.
- Tamaño USDT junto a Margen: valor absoluto de cantidad × precio de marca, sin órdenes pendientes.
- Menos consultas de cuenta al conciliar grids sin nuevas ejecuciones.
- Los rechazos explícitos por límite y la pausa local antes del envío no dejan una modificación incierta bloqueando el motor. Los timeouts siguen requiriendo conciliación.
- El monitor completa protecciones PLANNED nunca enviadas si la identidad de posición y los niveles siguen válidos. No repite envíos UNKNOWN ni reabre posiciones. El automático detenido requiere activación del usuario después de resolver la causa.

## Corrección 1.1.5 · envíos inexistentes

El monitor y Verificar última orden concilian entradas OPEN inexistentes (-2013) sin repetirlas: esperan al menos un minuto desde el envío, dos consultas separadas y verifican historial completo del período, órdenes abiertas y posición. Ante cualquier evidencia incompleta se conserva el bloqueo. No aplica a cierres ni a envíos de más de seis días. El automático detenido se vuelve a activar manualmente.

## Correcciones 1.1.6 · 24 de octubre de 2026

- Los grids aceptan precios modificados desde Binance tras verificar identidad, cantidad y estado. Las cancelaciones externas ya no quedan ocultas por un precio local antiguo.
- Antes de reutilizar un par cerrado, se concilian/cancelan sus reentradas nativas pendientes y se retira el grid solo con confirmación.
- TP/SL sincronizan cambios de precio externos cuando Binance confirma sus atributos. Un reemplazo inexistente se marca fallido tras consultas separadas y ausencia entre órdenes abiertas; no se vuelve a enviar.
- Error -2027 explica el límite de tamaño por apalancamiento y no se confunde con un envío incierto. No se cambia el apalancamiento de una posición activa automáticamente.

## Corrección 1.1.7 · activación automática

La activación muestra su rechazo en el aviso operativo, consulta una cuenta fresca en el motor y espera el mantenimiento antes de la comprobación final. Un aviso antiguo de cuenta en pantalla no impide esa verificación. Los bloqueos reales por órdenes inciertas se conservan.

Si un reemplazo SL/TP resultó inexistente y el usuario restauró una única protección equivalente en Binance, se adopta esa orden de cierre completo tras verificar identidad. Se conserva su precio al finalizar el ajuste del grid, evitando recrear el reemplazo antiguo.


## 1.1.8 · Grid y consultas (24/10/2026)
- Si Binance limita la preparación del grid antes de registrar/enviar reentradas, se respeta Retry-After y se vuelve a revisar la posición. Hasta dos reintentos y tres minutos; apagar Automático cancela la continuación. No repite la entrada ni grids ya registrados, ni respuestas ambiguas.
- La espera libera el motor para cierres manuales y trailing urgente. Los límites de Binance también pueden impedir temporalmente esas solicitudes.
- Los pares antiguos del historial se revisan como respaldo diario, no cada cinco minutos. Los eventos de operaciones siguen invalidando su caché inmediatamente; no se borra el historial.
- Paginación de Historial en la misma fila de las pestañas, a la derecha.


## 1.1.9 · Historial y diagnóstico de activación (25/10/2026)
- LONG verde y SHORT rojo en el historial, conservando el par blanco.
- El bloqueo al activar Automático identifica el par del envío pendiente y dónde verificarlo. Una tarea en curso se informa por separado; no se elimina el registro ni se repite una orden para desbloquear.
- El problema de la PC del trabajo todavía requiere su diagnóstico local; los datos y pendientes de distintas computadoras no se sincronizan entre sí. Backtesting continúa en diseño, sin implementación.


## 1.1.10 · Conciliación de SL/TP reemplazados (26/10/2026)
- El monitor reconoce un único SL/TP externo activo que reemplaza un nivel cancelado, incluso si una modificación anterior terminó FAILED. Verifica símbolo, lado, cierre completo, tipo, precio y posición estable antes/después de consultar.
- Conserva el precio externo y el objetivo del grid; no crea ni cancela órdenes para resolver el registro. Reemplazos ambiguos o posiciones cambiadas continúan en revisión.

## 1.2.0 · Backtesting de investigación (26/10/2026)

Primera etapa del laboratorio: configuración fija, un par por prueba y hasta 366 días completos UTC. Selector de contratos USDT perpetuos activos, candidatos iniciales y botón para agregar siguientes diez por volumen actual (no un ranking de estabilidad). Volumen absoluto USDT, variación en 30 minutos, ventanas rápida/lenta, presupuesto fijo total y parámetros de grid/salidas/costos configurables.

Compara regímenes rápidos y lentos independientemente con dos recorridos intravela OHLC/OLHC; usa archivos públicos mensuales de Binance de velas de un minuto y funding, verifica SHA-256 y reutiliza caché. No atraviesa huecos ni inventa históricos. Señales al cierre y entrada al minuto siguiente, episodios sin repetición continua, comisiones, funding y deslizamiento explícitos.

Dashboard con resultado neto, tasa histórica de aciertos, drawdown con PnL flotante, pérdidas, gráficos y tabla de operaciones seleccionables. Modelo exploratorio de colateral virtual: no reproduce liquidación Binance/CROSS, ticks, mínimos, colas ni llenados parciales. Los recorridos no son límites garantizados de rentabilidad. Se guardan ocho resultados y varios perfiles por par; no se envían órdenes ni se generan alertas reales. Optimización automática, validación fuera de muestra y estrategia lateral quedan para etapas posteriores. Ayuda explica estas diferencias y el procedimiento completo.

## 1.2.1 · Historial externo y espacio de backtesting (27/10/2026)

- Reconstrucción de inversiones de posición hechas en Binance: una ejecución que cierra un lado y abre el contrario se divide por cantidad, asigna el PnL al cierre y distribuye la comisión sin duplicarla. Solo usa ventanas completas y posición final autenticada estable; no inventa aperturas fuera del período consultado. Los ciclos recuperados se deduplican contra los guardados por identidad de ejecución y fechas, conservando el ID local cuando existe.
- Consultas de ejecuciones completas subdividen ventanas saturadas, con máximo 16 peticiones. Recuperación reciente de siete días; archivos locales anteriores se conservan. Los cierres recibidos por WebSocket tienen prioridad y reintentos acotados si REST todavía no publica la ejecución. Consultas de posición por par, sin releer cuenta/configuración completas para el historial. Estadísticas escucha la notificación de persistencia.
- Última fila del historial con destello amarillo claro de cinco segundos al entrar o recibir un cierre nuevo; no se reinicia en cada sondeo. Con movimiento reducido usa un resaltado estático temporal.
- Backtesting con campos y márgenes compactos y vistas Configuración / Resultados / Perfiles. El formulario fue comprobado en ventana 1366×768 sin scroll. Resultados mantienen su área desplazable y tabla para no reducir la legibilidad.

## 1.2.2 · Destello del cierre una sola vez (27/10/2026)
El cierre se marca como visto cuando Historial lo muestra por primera vez. La marca persiste en localStorage (últimos 5.000 identificadores de ciclos) y evita reiniciar el destello al salir y volver a la pestaña o reiniciar la app. Un cierre nuevo, aún no mostrado, destella durante cinco segundos al abrir Historial. No se consumen avisos desde otras pestañas.

## 1.3.0 · Búsqueda automática y tres años de históricos (27/10/2026)
- Búsqueda robusta explora límites Desde/Hasta/Paso de filtros, ventanas, grid y salidas sin alterar capital, presupuesto ni apalancamiento. Máximo configurable de 2 a 256 combinaciones; grilla completa cuando cabe o muestra sin reemplazo con semilla fija y extremos. Informa cobertura, descartes y parámetros de cada candidato.
- División cronológica 50% ajuste, 25% validación, 25% prueba final. Mínimo 120 días para buscar. Selección entre hasta cinco finalistas del ajuste, usando validación; la prueba final no interviene en la selección. Comparar regímenes los considera variantes independientes. Cada tramo comienza sin posiciones y con capital propio.
- Sensibilidad a vecinos de un paso y costos duplicados. Criterios configurables de cantidad mínima de trades y caída máxima, neto positivo en ambos recorridos y cero agotamientos del margen virtual. Al menos 60% de vecinos debe aprobar. Puede no hallar un candidato; nunca lo convierte automáticamente en una alerta ni orden real. No constituye una probabilidad futura ni walk-forward continuo.
- Resultados muestran los tres tramos, estrés, vecinos, candidatos y gráficos/operaciones solo de la prueba final. Botón para cargar el candidato en investigación y guardar su perfil. La muestra final deja de ser independiente si se reutiliza para nuevos ajustes.
- Prueba fija y búsqueda admiten hasta 1096 días completos UTC. Volumen en millones USDT: 100 = 100.000.000; compatibilidad con perfiles y borradores anteriores conservando unidades internas absolutas.
- Históricos originales CSV en ZIP de Binance con SHA-256; caché mensual reutilizable. Resultados/perfiles JSON. Cálculo en worker cancelable de 768 MiB, sin credenciales, y modo de métricas sin retener gráficos por cada candidato.

## 1.3.1 · Backtesting guiado (28/10/2026)
Datos y estrategia centraliza la base compartida; Prueba manual ejecuta valores fijos; Búsqueda automática explora únicamente rangos seleccionados. Pestaña principal y subgrupo persistidos en localStorage. Etiquetas mayores y definiciones en tooltip/Ayuda.
Ejemplo BTC explícito carga tres años terminados, presupuesto ficticio100 USDT/2x, filtros moderados y81combinaciones de cuatro ejes; no opera ni promete beneficios. Criterios30cierres/DD15% son evaluaciones posteriores, no reglas de entrada ni condiciones para detener la simulación.
Cantidad de combinaciones calculada automáticamente desde límites inclusivos/paso; 2..5 ×1..3 de a1 =12. Se exploran todas hasta256 y se informa muestreo por encima. Control manual del límite y criterios de aceptación quedan desplegables. Campos Paso se ocultan sin exploración, en valor único y en cantidad de órdenes con incremento1 implícito. Los parámetros no explorados muestran el valor compartido vigente, evitando rangos grises obsoletos.

## 1.3.2 · Evitar datos repetidos (28/10/2026)
La búsqueda automática muestra solo parámetros seleccionados con rangos. Los demás se agregan desde un selector por grupo; ya no repite etiquetas y valores fijos compartidos. Quitar una selección retira su fila. También se eliminan las copias de par, fechas, régimen y parámetros actuales en las vistas manual/automática. Datos y estrategia es la vista de referencia; Resultados conserva los datos históricos de cada prueba para identificarla.

## 1.3.3 · Posiciones externas y estrategias independientes
Aportes manuales admiten órdenes externas de salida reduce-only o close-position verificadas en el mismo par, lado y modo One-way. No se cancelan ni amplían TP parciales externos. Órdenes de entrada o respuestas incompletas siguen bloqueando. Revalidar la misma API conserva la revisión de credenciales; cambios reales siguen aislando registros. Verificación de ausencia incluye órdenes condicionales y explica diferencias de revisión o antigüedad.
Backtesting separa Datos comunes (mercado, período, régimen, capital y costos), estrategia manual fija y estrategia automática propia con valores fijos o rangos por grupo. Borradores anteriores se migran sin cambiar resultados/perfiles. Perfiles y candidatos cargan la manual; Ejemplo BTC inicializa ambas.

## 1.3.4 · Distancias progresivas opcionales
Grid y entrada separa Factor de importe, Separación fija %, Separación inicial % y Multiplicador de distancia (vacío: fijo; 0,9–1,3: progresivo). Saltos geométricos acumulados respecto de G1, sin alterar pesos ni presupuesto. REAL manual, nuevas reentradas, configuración automática y simulación comparten esta semántica; el backtesting conserva separación fija. El backend usa BigInt decimal, verifica cobertura acumulada antes del SL, ticks y mínimos. Formularios/plantillas conservan ambos modos; grids activos permanecen intactos.

## 1.3.5 · Conciliación y formularios de investigación
- Lista blanca agrega excepciones a precio/volumen; no restringe el universo ni salta la condición de señal. Escáner y motor REAL usan la misma regla.
- Envíos OPEN antiguos no encontrados: dos consultas separadas, mismas credenciales y evidencia de ausencia de posición/órdenes normales/condicionales permiten archivar RECONCILED_FLAT. El resultado histórico permanece UNKNOWN; no se repite el envío. Errores de red, credenciales distintas, estado ambiguo o exposición mantienen el bloqueo.
- Ajuste automático de apalancamiento considera una cota del valor nominal del grid SHORT completo, incluidas distancias progresivas, antes de G1. No modifica apalancamiento de posiciones existentes.
- Backtesting nuevo: variación 30m como porcentaje mínimo (no banda), sin filtro de precio ni pausa adicional. Conserva la condición de subida acumulada del régimen hasta acordar su reemplazo. Resultados antiguos mantienen su configuración.
- Búsqueda automática: Desde/Hasta, incrementos fijos: órdenes/horas/volumen en millones 1; porcentajes/factor 0,1; retroceso trailing 0,01. No se reutiliza un Paso antiguo oculto.

## 1.3.6 · Rangos de búsqueda más claros
- Mínimo/Máximo visibles en parámetros explorados; valores fijos plegados al desmarcar. El checkbox explora un rango, no desactiva una condición.
- Volver a agregar un parámetro conserva sus límites anteriores.
- Subida acumulada en horas reemplaza el nombre Subida del régimen y muestra un ejemplo de su diferencia con la variación de 30 minutos. Ventanas explica los lados y por qué Lento utiliza ambas ventanas.

## 1.3.7 · Rendimiento y señal por ventana
- Separación fija conserva su edición anterior por pedido del usuario. El 27% fue un valor introducido por error, corregido por el usuario a 2,7%; no se migran valores automáticamente.
- Multiplicador vacío (incluidos espacios) ignora la separación progresiva. Error de cobertura indica órdenes y separación para identificar un valor incorrecto.
- Lectura de historial por par en actualizaciones de cuenta y caché; evita copiar todo el archivo por cada posición. No se borra historial.
- Backtesting nuevo usa solo Variación por ventana: Rápido subida -> SHORT; Lento subida -> SHORT / bajada -> LONG, excluyendo Rápido. Elimina la segunda condición de 30 minutos y Subida del régimen. Resultados anteriores mantienen su modelo.

## 1.3.8 · Edición de Separación fija %
- Solo este campo en Config. operaciones conserva el texto mientras se escribe, permite borrarlo y acepta coma o punto decimal. Guarda el número válido al salir o con Enter. Vacío/inválido no sustituye el valor guardado por 1. Multiplicador, separación inicial y estrategia no cambian.


### 1.3.9 · Precarga de alertas, cierre ambiguo y búsqueda unificada
- Escanear recupera la ventana anterior de cada perfil elegible con velas públicas de un minuto. Solo evalúa la señal contra el precio actual; no reproduce cruces históricos. Precarga gradual (dos trabajadores), filtros intactos, diagnóstico de cobertura y reconexiones en Alertas. Las fallas/pausas de REST no desactivan el seguimiento en vivo.
- Cierres MARKET ambiguos: reconciliación de identidad local vinculada a credenciales, orden original, historial acotado y exposición actual normal/condicional. Requiere dos consultas separadas; evidencia incompleta conserva bloqueo. Los registros heredados sin revisión requieren vínculo inicial sin migraciones e historial coincidente. Archivo RECONCILED_FLAT con resultado histórico UNKNOWN, sin reenviar ni inventar ejecución/rechazo.
- Búsqueda automática: Entrada, Ventanas, Grid y Salidas en dos columnas, sin casillas ni pestañas internas. Requeridos con asterisco rojo, opcionales vacíos sin efecto, mínimo=máximo como fijo. Conserva valores efectivos de borradores anteriores. Capital y pruebas manuales independientes no cambian.


### 1.3.10 · Activación con ciclo de protección huérfano
- Corrige el bloqueo AINUSDT: si consultar un SL/TP devuelve -2013, el monitor comprueba posición y órdenes normales/condicionales, vuelve a comprobar posición y archiva el ciclo si el par está vacío y el envío no es reciente. No inventa ejecución/cancelación de las órdenes históricas ni reenvía protecciones.
- Los ciclos archivados no vuelven a gestionarse ni bloquean Automático o nuevas entradas. Si falta evidencia, el bloqueo muestra el motivo concreto de la verificación.
- Se registra el momento de envío de cada protección/reemplazo para distinguir un envío reciente de un ciclo antiguo. Reemplazos heredados ambiguos conservan un período de observación.

## 1.3.11 · 2 de noviembre de 2026

- Estadísticas conserva vista y fecha en localStorage y bloquea fechas/períodos futuros.
- Config. operaciones aprovecha el ancho disponible, compacta controles y mantiene Conexión Binance visible; diagnósticos pueden ampliar el panel. Retira las leyendas solicitadas y traslada la explicación RSS a Ayuda.
- Configuración del gráfico se arrastra desde el título, limitada a la pantalla.
- Noticias: altavoz sobre el titular visible, detener lectura y círculo independiente para leer el artículo público completo. Si no se puede extraer, informa el error; no reemplaza silenciosamente por un resumen. Conserva modal de noticias y enlaces.
- Voicebox transparente sobre el gris de navegación, LEDs de ancho doble. Alertas con voz femenina Androide digital además de masculina y sonidos. Selección por perfil, audios empaquetados offline.
- Sin cambios de estrategia, ejecución de órdenes ni backtesting en esta entrega.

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

## 1.3.19 — Plantillas y claridad del backtesting

- Plantillas Grid visibles en lista, selección directa y eliminación persistente, sin modificar órdenes activas.
- Máximo de posiciones centralizado en Config. operaciones; se elimina el campo duplicado del Grid manual.
- Resultados de búsqueda identifican explícitamente el tramo final reservado y muestran señales y omisiones; los cierres de ajuste y validación siguen separados.

## 1.3.20 — Continuidad automática y recuperación de grid

- Un fallo de ejecución de un par se registra en revisión sin desarmar la sesión automática. Las comprobaciones locales se aplican al par; los envíos ambiguos y cambios de cuenta siguen verificándose.
- Grids nativos conservan órdenes confirmadas ante un fallo parcial. Se concilian los identificadores originales antes de completar únicamente niveles nunca enviados; rechazos definitivos quedan visibles, sin reenvío ciego.
- Motivo original del despliegue preservado. Reentradas confirmadas actualizan protecciones incluso tras despliegue parcial.
- Edición explícita de protección verifica órdenes vivas y actualiza cantidad/promedio; trailing en revisión puede reconfigurarse si no hay un cierre ambiguo.
- Configurar conserva cambios del usuario al recibir nuevas cantidades y niveles, sin exigir actualización manual por cada fill.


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

## 1.3.26 — Grid y aportes con trailing activo
- El grid admite trailing ACTIVE vinculado al mismo ciclo, sin reiniciar su mejor precio. Cierres disparados o ambiguos siguen requiriendo conciliación.
- Antes de sumar una orden se actualizan las protecciones del par desde Binance, incluyendo cancelaciones y reemplazos externos.
- Un REVIEW causado por una lectura transitoria solo se recupera si posición y ciclo coinciden exactamente, sin cierre enviado o disparado.
- Caso AGTUSDT 11/11: entrada 09:45 bloqueada por trailing iniciado; ciclo LONG 10:15 registró siete reentradas posteriormente canceladas. No se enviaron órdenes reales de prueba.

## Corrección de apalancamiento automático — implementación y pruebas locales
- Búsqueda descendente desde el máximo solicitado hasta 1x, independiente del valor anterior en Binance. Candidatos calculados sin escrituras de red.
- Plan completo para LONG/SHORT: G1 y reentradas, distribución por factor, distancias fijas/progresivas, redondeos y cantidades del contrato, comisiones y presupuesto. Se comprueban tanto el plan previo como la distribución nativa del presupuesto restante.
- Comprobación de exposición acumulada a cada precio y del total de cantidades al precio de marca usado por los controles existentes; no se retiran controles de riesgo.
- Solo se aplica el candidato seleccionado y se consulta la configuración después de cada cambio. Timeout confirmado mediante lectura no genera otro POST.
- Relectura de tramos, tope confirmado, contrato, precio, saldo y costos después del cambio y antes de G1. Si dejan de ser válidos se omite; no se reduce el presupuesto ni el número de niveles.
- Preferencias por símbolo: máximo solicitado, efectivo confirmado y margen. Campo de máximo separado de «Binance: Nx». Diagnósticos visibles y registro local acotado a 200 eventos.
- Sin órdenes reales, sin reiniciar la app ni reemplazar portable, sin cambio de rama y sin GitHub.


## 1.3.28 — Configuración con guardado manual e interfaz
- Cuatro tarjetas siempre abiertas y navegación Estrategia / Sonidos / Conexión y diagnóstico / Apariencia.
- Borrador React en memoria: GUARDAR valida y persiste; navegar fuera exige Guardar / Descartar / Cancelar. El motor recibe exclusivamente los valores confirmados; conserva cambios concurrentes de modo/automático. No se importan valores de la referencia visual.
- Noticias y credenciales se editan en el mismo borrador; credenciales se verifican al confirmar y conservan el almacenamiento cifrado existente. Pruebas de audio no guardan ajustes.
- EditableField agrega botones ▲▼ con coma/punto decimal, límites, incrementos y teclado. Binance sigue suministrando saldo de solo lectura.
- Paneles de Operar se ocultan completos mediante CSS Grid, opacidad e inert, sin desmontar gráfico ni ticket. Configuración: 190 ms; paneles: 230 ms; respeta prefers-reduced-motion.
- Validación y pruebas en configurationValidation, OperationsSettings, EditableField y TradingLayout. Sin cambios al envío de órdenes de Binance.

### Archivos de esta entrega y comprobaciones
- Interfaz: `src/src/App.js`, `src/src/components/OperationsSettings.js`, `Navigation.js`, `EditableField.js`, `GridDistanceFields.js`, `Settings.js`, `Trading.js`, `News.js`, `BinanceConnection.js`, `Help.js`.
- Estado y validación: `src/src/components/useConfigurationGuard.js`, `src/src/services/configurationValidation.js`, `src/src/context/TradingContext.js`, `NewsContext.js`.
- Pruebas: `OperationsSettings.test.js`, `EditableField.test.js`, `TradingLayout.test.js`, `Navigation.test.js`, `RealAccountContext.test.js`, `configurationValidation.test.js`.
- Documentación y versión: `FEATURES.md`, `ARQUITECTURA.md`, `package.json`, `package-lock.json`.
- Resultado: 498 pruebas backend + 389 interfaz (887). Compilación de producción y portable correctos. Verificación aislada Electron de GUARDAR, navegación interna, Cancelar, Atrás y Descartar; vistas 760/1366/1920 px sin desbordamiento horizontal. Se cotejaron 157 archivos del ejecutable, manifiesto y SHA256. No se enviaron órdenes reales ni se publicó en GitHub.


## 1.3.29 — Visibilidad compacta y gráficos ampliables
- Tres puntos accesibles en la esquina superior derecha alternan Mercado, Órdenes y Posiciones, con tooltip y estado pulsado. Se retiraron los tres botones de texto.
- Saldo REAL mostrado sin decimales (solo formato). Ojito compartido oculta saldo, disponible y margen agregado, incluida Configuración y vista de cuenta. Preferencia de sesión en memoria; no modifica importes, estrategias, cálculos ni resultados por operación. Los capitales del backtesting son simulados y siguen visibles para investigar.
- ChartFrame compartido amplía en vivo dentro de toda la ventana, sin portales ni duplicar/desmontar gráficos. Volver/Escape, foco y bloqueo de scroll. Aplicado a Operar, precio/patrimonio del backtesting, Estadísticas y gráfico de protecciones.
- Lightweight Charts mantiene el rango visible al redimensionar; ambos hosts del backtesting tienen ResizeObserver. Selección e inspección de operaciones disponible en pantalla completa; cambiar la operación ya no recrea ambas instancias.
- Archivos principales: BalanceVisibility.js, ChartFrame.js, Trading.js, OperationsSettings.js, BinanceDemo.js, CandleChart.js, BacktestCharts.js, Backtesting.js, Statistics.js, ProtectionChart.js; pruebas de visibilidad, expansión y continuidad de instancia. Sin órdenes de prueba reales.

- Validación 1.3.29: 498 pruebas backend + 390 interfaz (888), compilación de producción y revisión visual aislada en Electron. Expansión a 1366×900, inspección de operaciones y Escape conservan el mismo canvas. Sin acceso a Binance en la prueba visual.

## 1.3.30 — Autocompletar parámetros de investigación
- Botón junto a Restablecer rangos, progreso y cancelación mediante el worker compartido. Reutiliza archivos Binance/caché con SHA256. Solo carga la mitad de ajuste y su calentamiento; no calcula con validación/prueba final.
- Diez rangos adaptados al par/dirección, en bloque al terminar. Conversión explícita volumen absoluto → millones en formulario. Errores, cancelación o borradores modificados conservan rangos; no inicia búsqueda ni crea alertas/órdenes.
- Límite nuevo 1024, manual 2–2048. Conserva límite guardado incluso en borradores autoLimit antiguos; elimina tope implícito 256. Confirmación de carga >256, semilla y selección robusta intactas.
- Validación: 505 pruebas backend +395 interfaz (900), build de producción. Prueba aislada Electron→servicio→worker con caché BTC real: 262080 velas de ajuste, 240 eventos y diez rangos aplicados, sin iniciar búsqueda ni tocar trading. Cobertura de errores, cancelación, concurrencia, no uso del holdout, unidades y límites guardados.

## 1.3.31 — Estrategias de investigación, etapa 1
- Retira Autocompletar y su IPC/worker exclusivo; conserva caché, perfiles, resultados y rangos guardados. Límite predeterminado 1024, manual 2–2048.
- Estrategia de entrada en Datos comunes: Volatilidad/Reversión actual y Volatilidad/Continuación experimental sin confirmaciones técnicas. La dirección se filtra después de determinar el lado de la señal; entrada en apertura de minuto siguiente.
- Identidad entryStrategy/strategyVersion en configuraciones nuevas, perfiles, resultados y clave de caché de señales. Resultados históricos sin reescritura.
- Continuación no puede crear una alerta real: botón deshabilitado y conversor rechaza estrategia/versión no soportada. La alerta especial queda pospuesta por decisión del usuario.
- Sin cambios a ejecución real, grid, salidas, ranking, separación 50/25/25 o elección del ganador. Prueba congelada contra versión anterior exige señales y ejecuciones OHLC/OLHC exactamente iguales en Reversión.
- Próximas etapas: EMA/RSI con temporalidad seleccionable y velas cerradas; otros indicadores; comparación de estrategias con presupuesto global; interfaz de comparación. No implementadas en esta entrega.
- Validación: 505 pruebas backend y 394 de interfaz (899), compilación de producción y revisión visual aislada. Electron→servicio→worker con caché BTC de enero de 2025 conserva estrategia/versión y ambos escenarios. Sin órdenes reales.

### 1.3.32 — Entradas con precio variable y cancelación de SL/TP
- Revalidación previa al único envío: adapta la cantidad a la baja al precio actual, dentro del presupuesto y los límites del grid completo. No reenvía resultados ambiguos.
- La cruz del gráfico usa la misma cancelación confirmada que Configurar y actualiza la protección del grid para no recrear un SL desactivado tras una reentrada.
- Se mantienen los límites de consultas de Binance y los bloqueos ante cancelaciones sin confirmar.

### 1.3.33 — Cierre trailing durante ejecuciones del grid
- Un cierre trailing reconoce las reentradas propias ejecutadas durante su cancelación, verificando cantidad y precio medio antes del único cierre reduce-only. Cambios externos no explicados mantienen revisión.
- Diagnóstico conserva el motivo de cancelación del grid y el último error de preparación del cierre trailing.

## 1.3.34 — Investigación, etapa 2: EMA y RSI
Filtros opcionales en Datos comunes, compartidos por prueba manual y búsqueda automática. EMA rápida/lenta (2–200 períodos): alineación con precio, pendiente de la rápida o cruce. RSI de Wilder (2–100): impulso, sobrecompra/sobreventa o cruce de niveles. Velas UTC de 1/5/15/30/60 minutos, independientes de la ventana de variación. Ambos habilitados requieren confirmación conjunta; cruces solo en la vela del cruce. Sin filtros, las estrategias anteriores conservan sus señales y resultados.
Cálculo incremental propio JavaScript, sin servicios externos ni librerías nuevas. EMA con semilla SMA; RSI plano vale50. Historial previo de al menos cinco períodos, redondeado a días, y controles de cobertura. No usa velas futuras ni incompletas. Descarga/caché ZIP+CSV Binance existentes. Los resultados/perfiles conservan versión del filtro y parámetros; no se migran los resultados anteriores. Borradores locales mediante localStorage existente, resultados mediante electron-store e IPC/worker existentes.
Esta etapa mantiene fijos los filtros durante la búsqueda; no optimiza todavía sus parámetros ni compara familias de estrategias. No permite convertir en alertas reales configuraciones con filtros, tampoco Continuación. Trading real sin cambios. Pendientes etapas3 (Estocástico/ATR/Bollinger),4 (comparación/optimización de indicadores dentro del presupuesto global) y5 (comparativa).

## 1.3.35 — Backtesting: filtros Estocástico, ATR y Bollinger
- Datos comunes permite activar cada filtro por separado, con velas cerradas UTC de 1, 5, 15, 30 o 60 minutos. La variación por ventana sigue siendo la señal de entrada; los filtros seleccionados deben confirmarla. Apagados conservan resultados anteriores.
- Estocástico: período %K, suavizado SMA de %K, período SMA de %D, niveles y reglas de impulso, reversión o cruce confirmado. Rango plano = 50, convención del modelo.
- ATR: período y mínimo/máximo de ATR como porcentaje del cierre. True Range incluye gaps y suavizado Wilder. Solo filtra volatilidad: no modifica presupuesto, Grid, SL, TP o trailing.
- Bollinger: período, desviaciones y ruptura, reversión, retorno dentro de bandas, expansión o contracción de amplitud porcentual. Media simple y desviación poblacional; amplitud cero no confirma.
- Perfiles, borradores, resultados y los dos trabajos de investigación conservan los filtros. Resumen junto a parámetros y guía actualizados. La promoción a alertas reales permanece bloqueada con cualquier filtro técnico; Continuación sigue solo investigación.
- Los parámetros técnicos permanecen fijos durante la búsqueda actual; su optimización y comparación de estrategias corresponde a etapa 4. No cambian ranking, particiones temporales, límite 2048 ni operaciones reales.
- Pruebas: referencias numéricas, agregación high/low, causalidad y velas completas, compatibilidad desactivada, perfiles/worker, edición decimal española y restricción de alertas reales. Release ejecuta suite backend/UI, compilación y empaquetado; verificación visual aislada sin envíos reales.

## 1.3.36 — Presets de indicadores (primera entrega del comparador)
- Backtesting > Datos comunes > Filtros técnicos: nombre + Guardar combinación; selector local + Cargar/Eliminar. Eliminar requiere confirmación. Nombres únicos (sin distinguir mayúsculas), hasta100 combinaciones. Sin sobrescritura automática: variantes se guardan con otro nombre.
- Guarda exclusivamente technicalFilters: activaciones, períodos, reglas, niveles y temporalidad, también parámetros válidos inactivos. No guarda estrategia, par, fechas, presupuesto, capital, apalancamiento, grid o salidas.
- Clave indicatorPresets en el electron-store de investigación existente. Cuatro métodos IPC con comprobación trustedFrame existente; validación backend reutiliza validateFilters sin modificar el motor ni las reglas de búsqueda. Copias independientes al leer/escribir preservan resultados y perfiles.
- Carga explícita cambia solo filtros, no ejecuta pruebas. Errores de disco, nombres duplicados y parámetros inválidos se informan sin cambiar formulario/presets existentes. Controles bloqueados durante tareas; las respuestas tardías tras desmontar no alteran el formulario.
- Comparador, límite de caída exclusivo del comparador y disparador EMA independiente siguen pendientes de las siguientes entregas. No se modifican operaciones reales.

## 1.3.37 — Comparador de Reversión y Continuación
- Búsqueda automática ofrece modo individual (sin cambios de reglas) y Comparador, con borradores de rangos independientes.
- Variantes explícitas de Reversión/Continuación, sin indicadores o con presets guardados. Parámetros técnicos fijos y snapshot por resultado; equivalentes repetidos se rechazan.
- Cada variante admite 2–2048 combinaciones, inicialmente 1024. Se informa total previsto/evaluado y descartes; no se reparte un presupuesto global de combinaciones.
- Caída máxima obligatoria únicamente para el comparador, también en sensibilidad y estrés. Ranking por validación, principal congelado antes de abrir su única prueba final. No se prueba otro si falla.
- Caché compartida, worker secuencial, límite de dos horas para toda la comparación y 768 MB de heap. Cancelación/error/tiempo conservan resumen parcial sin ganador definitivo.
- Resultados con tabla comparativa, detalles y carga solo para investigación; gráficos de la prueba final realmente realizada. Sin cambios de alertas, ejecución o configuración real.

## 1.3.38 — Indicadores independientes: Cruce EMA
- Nueva estrategia de investigación: cruce alcista rápida/lenta → LONG; bajista → SHORT. Solo vela técnica cerrada, ejecución simulada en la apertura del minuto siguiente. Temporalidad 1/5/15/30/60 minutos.
- No requiere variación de volatilidad. Sus campos y rangos quedan inactivos; volumen 24h, dirección y filtros adicionales siguen aplicándose. EMA Cruce obligatoria, períodos técnicos fijos durante búsqueda.
- Prueba manual, búsqueda individual y comparador admiten la estrategia. En comparador aparece para cada preset compatible; conserva 2048 combinaciones por variante y caída obligatoria solo en comparador. No cambia Reversión/Continuación.
- Sin alertas reales ni modificaciones a operaciones reales. Perfiles y resultados conservan estrategia, versión y filtros. Ayuda actualizada.

### 1.3.42 — Backtesting: navegación y guía visual
- Menú lateral compartido con Configuración; ancho adaptable y formularios compactos.
- Guía SVG ilustrativa de EMA, RSI, Estocástico, ATR y Bollinger, vinculada al formulario. Visibilidad recordada localmente.
- Prueba manual oculta campos de volatilidad para EMA independiente sin borrar sus valores. Explicaciones completas en Ayuda.
- Resultados conserva gráficos montados entre secciones y evita redimensionarlos mientras están ocultos. Sin cambios de motor, IPC ni trading.

### 1.3.43 — Ajustes finales del rediseño
- Ayuda abre y enfoca el tema solicitado; Prueba manual lleva directamente a límites del simulador.
- Búsqueda y comparador conservan el desplazamiento al cambiar de sección.
- La guía ATR admite mínimo igual a máximo positivo, igual que el motor; no cambia la validación real.

### 1.3.44 — Almacenamiento, progreso y actividad
- Configuración → Almacenamiento permite elegir y abrir la carpeta de históricos. El cambio se aplica con GUARDAR; copiar verifica SHA-256 y conserva el origen. Limpieza por par o caché con confirmación de archivos y espacio, bloqueada durante tareas activas. Solo ZIP mensuales reconocidos y sus comprobantes válidos; archivos ajenos, huérfanos y enlaces no se eliminan.
- Progreso estructurado del worker: etapa, combinaciones realmente evaluadas y variantes terminadas del comparador. Porcentaje únicamente durante ajuste; las demás etapas son indeterminadas. Cancelación y selección de candidatos conservadas.
- Navegación principal y lateral visible durante desplazamiento. Estadísticas oculta únicamente filas sin cierres; conserva cierres de resultado cero y continuidad del gráfico. Scanner sin filtro visual Movimiento mínimo.
- Noticias comienza directamente por el título, espera seis segundos entre artículos completos y cancela la espera al detener/cambiar modo.
- Últimas ejecuciones muestra hasta veinte fills confirmados, separados por entorno, con detalle y selección del par. Niveles Grid únicamente verificables. REAL usa eventos de la sesión: empieza vacío y no recupera eventos perdidos durante una desconexión. No añade consultas ni modifica el historial operativo.
- Archivos principales de esta entrega: backtest-storage.js, backtest-progress.js, backtest-data.js, backtest-service.js, backtest-worker.js, backtest-search.js, backtest-comparator.js, preload.js; componentes BacktestStorage, BacktestProgress, LatestExecutions, Backtesting, OperationsSettings, Navigation, SectionNavigation, Statistics, Trading, News, Help, RealActivity y ActivityPanel; contextos NewsContext y RealAccountContext; servicio recentExecutions. Pruebas asociadas, package.json/package-lock.json, scripts/release-windows.js y documentación actualizados.
- La copia fallida puede dejar archivos ya verificados en el destino para reintentar; la carpeta activa y los originales permanecen intactos. El inventario cuenta archivos gestionados, no todos los archivos presentes en la carpeta.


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

## 1.3.47 — respuesta visual y ráfagas de alertas
- Resultado de búsqueda robusta junto a Búsqueda individual / Comparador, verde o rojo, y aviso de voz al finalizar una nueva tarea.
- Presentación inicial de seis segundos, omitible con Escape; no retrasa el montaje de los servicios.
- Lectura en secuencia de anuncios Binance; novedades con el aviso «¡Noticia de Binance!». Indicadores de volatilidad con fondo sólido.
- Advertencias de entrada ejecutada se retiran del resumen cuando una cuenta más reciente confirma el cierre; el diagnóstico permanece en Alertas no ejecutadas.
- Historial actualizado con ejecuciones confirmadas del flujo privado y entrada completa conocida; conciliación REST posterior para completar o recuperar datos ausentes.
- Movimiento visual inmediato de líneas, identificado como pendiente mientras Binance confirma. Un rechazo revierte la proyección y conserva el error.
- Alertas simultáneas se entregan de inmediato a la cola serial del backend. Señales ordinarias que esperan se revalidan por dirección, variación de su ventana, precio y volumen; caducan a los dos minutos. Alertas exclusivas de vela no se prolongan. No se reintenta un envío de resultado desconocido.
- Consultas GET idénticas simultáneas se comparten, sin caché temporal; cualquier mutación invalida esa agrupación. Actualizaciones completas de cuenta se agrupan durante ráfagas, manteniendo la proyección del flujo privado y los refrescos manuales.
- Pruebas aisladas, sin órdenes reales: 599 pruebas backend, 460 interfaz; compilación de producción y reproducción del video en Electron. La latencia y las restricciones 429 de Binance no pueden eliminarse desde la interfaz.

## 1.3.48 — conservar el disparador de una señal aceptada
- Corrige el descarte de EVAAUSDT luego de 5,2 segundos de preparación: una señal ordinaria que cumple su perfil al aceptarse no se vuelve a filtrar mediante otra ventana de precios antes del envío.
- Conserva dirección y evidencia del disparador en acceptedSignal. La aceptación inicial sigue exigiendo frescura; la cola ordinaria mantiene su vencimiento de dos minutos, y las señales exclusivas de vela mantienen 15 segundos.
- Mantiene conciliación, límites del contrato, presupuesto, margen disponible, posición abierta, apalancamiento, cambio de configuración y parada del usuario. No se reenvían señales antiguas ni órdenes desconocidas.
- Deduplicación durante diez minutos para cubrir toda la espera y evitar sobrescribir el diagnóstico con un reenvío tardío.
- Sustituye la revalidación del disparador introducida en 1.3.47. Los cálculos de riesgo siguen usando datos actuales de Binance.

## 1.3.49 — presupuesto de alertas exclusivas y vista del gráfico
- Antes de crear una alerta desde un candidato, y en Config. alertas, se puede guardar el presupuesto total como USDT fijos o porcentaje del disponible. Por defecto se conserva el importe fijo de la prueba; no se migran ni modifican importes de alertas existentes.
- El motor REAL existente fija el importe al preparar cada posición. SIM toma su propio disponible y congela el importe en la estrategia de esa posición. El presupuesto abarca entrada y reentradas, con la reserva de comisiones existente. No cambia posiciones abiertas ni el snapshot de investigación.
- El formulario muestra capital y presupuesto originales como referencia; cambiar el presupuesto operativo no valida de nuevo ni modifica los resultados del backtesting.
- La vista por símbolo/intervalo incorpora fecha local de última visita. Dentro de dos horas y el mismo día restaura desplazamiento y escala; vistas antiguas, sin fecha o de otro día vuelven al presente conservando el tramo horizontal y con autoescala vertical.
- Última vela reserva 17% del ancho útil o el ancho necesario para las etiquetas, adaptable al panel y pantalla completa. El desplazamiento histórico activo se conserva al actualizar datos.
- El selector de resultados distingue «Con candidato» en verde y «Sin candidato»; una prueba manual o un comparador incompleto no se presenta como aprobado.
- Historial mantiene la tabla de operaciones cerradas sin los botones Ciclos completos / Resultados realizados. No se elimina información almacenada ni la contabilidad de ejecuciones.


## 1.3.50 — Presupuesto compuesto y resumen de backtesting

- Datos comunes permite USDT fijos o porcentaje del capital restante. El porcentaje se calcula una vez al abrir cada ciclo, después de resultados y costos anteriores; las reentradas conservan la asignación original. Cada escenario y segmento independiente comienza con su capital inicial, sin transferir resultados entre ajuste, validación y prueba final.
- Los perfiles y resultados anteriores conservan el modo fijo. Búsqueda individual y comparador reutilizan el mismo motor y conservan su selección y límites actuales.
- Resultados elimina el editor duplicado de presupuesto, ordena los parámetros junto al selector y muestra un resumen del escenario elegido: presupuesto, resultado total (incluye posiciones abiertas valoradas), rendimiento sobre capital inicial y fechas efectivamente simuladas. Las alertas se crean desde la configuración guardada del candidato y siguen siendo editables en Config. alertas.
- Alertas incorpora los avisos informativos de alta volatilidad Nivel 1/2/3. El historial persiste separado de los pendientes reconocidos: hasta 1.000 avisos de los últimos 30 días. Reconocer un aviso no borra su historial; Limpiar en Alertas sí lo elimina. No modifica el enrutamiento de órdenes ni la detección/deduplicación existente.
- Verificación automatizada de capitalización LONG/SHORT, pérdidas, presupuesto fijo, asignaciones del grid, límites porcentuales, búsqueda/comparador, interfaz y persistencia de avisos. Pruebas aisladas sin enviar órdenes reales.


## 1.3.51 — Cola automática y trazabilidad de señales

- Los rechazos de aceptación (perfil, dirección, antigüedad, sesión o reserva exclusiva) se registran antes de responder a la interfaz. Los errores de comunicación se conservan localmente como revisión pendiente, sin reenviar una orden de resultado desconocido; el registro confirmado del motor tiene prioridad.
- Alertas no ejecutadas también muestra señales en proceso/cola. Limpiar no oculta una señal todavía en curso ni su resultado posterior.
- Las alertas exclusivas deben seguir llegando con vela cerrada reciente (15 segundos); una vez aceptadas disponen de hasta dos minutos para cola/preparación, igual que las señales generales. Las comprobaciones de cuenta, cantidades, presupuesto, posición, límites, protecciones y sesión siguen vigentes antes de enviar. No se habilitan envíos concurrentes de entradas ni reintentos de órdenes ambiguas.
- Lecturas independientes de preparación de apalancamiento concurrentes; reutilización de la lectura fresca de cuenta del control previo al envío. Se evitan refrescos extra de cuenta por alertas omitidas. Nuevas marcas de tiempo distinguen recepción, cola, preparación, envío, respuesta y grid.
- El lector de tramos acepta máximos por símbolo superiores a 125x (por ejemplo, tablas de 150x) sin incrementar el apalancamiento solicitado por el usuario. Se mantienen las validaciones de continuidad de tramos, límites positivos y apalancamiento decreciente.
- Pruebas reproducen ráfagas de señales exclusivas, rechazos antes de aceptación, fallos IPC persistentes, tablas de 150x a solicitud de 10x y lectura de riesgo en paralelo sin enviar antes de validar. Sin órdenes reales de prueba. La latencia efectiva de Binance debe comprobarse con los nuevos diagnósticos; no se garantiza ejecución instantánea ni se eliminan omisiones justificadas por riesgo o límites del exchange.


## 1.3.52 · Avisos y preferencias de operación

- Voz local identificada para alertas exclusivas de backtesting; apertura de mercados opcional y sin repetir aperturas pasadas.
- Configuración manual de Email (Gmail, contraseña de aplicación protegida, destinatario, niveles 1–3, verificación sin envío y registro). Cola independiente del motor de trading.
- Telegram separa FuturaCanal (señales/avisos) de FuturaCierres (ciclo completo, PnL neto, dirección, variación de precio y tamaño cerrado). El mismo bot debe ser administrador de ambos canales privados. Nunca usa el canal de señales como destino alternativo de cierres.
- Fuentes G3–G8: videos locales copiados a los datos de la aplicación, volumen, vista previa, Escape. Solo cierre completo con ganancia neta, nivel realmente ejecutado; G9+ usa G8. Sin archivo no se reproduce.
- Historial muestra tamaño cerrado en USDT. Orden única entra en USDT/Mercado y permite cambiar manualmente después; conserva el borrador Grid.
- Migración única de máximos solicitados superiores a 10x en preferencias y plantillas, manteniendo los valores efectivos de posiciones abiertas y los resultados originales de investigación. Nuevas preferencias parten de 10x.
- Pausa entre noticias configurable de 0 a 120 segundos; temas Obsidiana naranja y Terminal clásica; limpieza rápida del buscador. Disponible conserva la visibilidad compartida con el ojo de saldo.
- Pruebas con adaptadores simulados, sin enviar órdenes, correos ni mensajes de Telegram reales. Gmail y el segundo canal requieren completar sus datos en Configuración y GUARDAR. Los videos se configuran por PC.


## 1.3.53 — Validación del panel manual

- TP o SL activos y vacíos señalan el campo y abren Protección antes de enviar una entrada; el importe válido no se confunde con un decimal inválido.
- Se conservan los valores del usuario y las protecciones. Solo 0 explícito desactiva TP/SL. Las adiciones a posiciones existentes mantienen su validación propia.
- Regresión simulada de entrada única y grid LONG/SHORT: importe 80 USDT, SL vacío rechazado sin envío y SL 60 aceptado con una sola entrada inicial.


## 1.3.54 — Protección manual compacta

- Activación trailing editable junto al retroceso, conservando el valor guardado.
- SL manual vacío o 0 permite nuevas entradas sin Stop Loss; valores completos siguen validándose. No cambia protecciones de posiciones existentes.
- Eliminada la leyenda permanente agregada al panel.


## 1.3.55 — Operación, avisos y estadísticas

- TP por ganancia bruta USDT sobre la cantidad actual, antes de comisiones/funding, convertido a precio para LONG/SHORT.
- Contador de estadísticas independiente desde reset, persistente y separado entre REAL/SIM; no elimina historial.
- Lista global No automático: conserva alertas y operación manual, bloquea entradas automáticas REAL/SIM.
- SL automático opcional; avisos nuevos con dirección y acceso al gráfico tienen prioridad sobre errores anteriores. Confirmaciones del panel manual desaparecen a los tres segundos.
- Email registra fecha de señal y demora hasta aceptación por Gmail; aceptación SMTP no significa entrega al buzón destinatario.


## 1.3.56 — Recuperación de entradas y edición de posición

- Sincroniza selección de alertas con el gráfico REAL.
- Dalia anuncia los pares No automático con aviso explícito de operación manual y audio local.
- Entradas a mercado conservan recuperación de protecciones y grid; rechazos temporales definitivos respetan pausa, respuestas desconocidas se concilian sin duplicar envíos.
- Cierres trailing antiguos solo finalizan al verificar la orden original completamente ejecutada.
- Configurar posición conserva los valores editados y reintenta como máximo dos veces rechazos previos al envío por posición cambiada, tras actualización. Resultados ambiguos continúan bloqueados.

### 1.3.57 — Menos esperas de red al preparar entradas
- Consultas independientes de riesgo e instalación de protecciones en paralelo; todas las validaciones terminan antes de enviar órdenes.
- Se mantienen envíos secuenciales de protecciones, conciliación, límites y pausas de Binance. No garantiza ejecución inmediata durante ráfagas de señales.

### 1.3.58 — Prioridad de conciliación de envíos pendientes
- Verifica el envío pendiente antes de evaluar otra entrada automática.
- La conciliación del pendiente precede a modificaciones externas y no cede ante señales o trailing que necesitan resolverlo.
- Conserva las comprobaciones de identidad, ausencia y respuestas ambiguas; nunca reenvía una orden desconocida.

### 1.3.59 — Finalización de trailing ya conciliado
- Recupera trailing de cierres RECONCILED_FLAT únicamente con coincidencia de orden, ciclo, cuenta, revisión, dirección y cantidad; exige posición ausente y protección finalizada.
- Conserva el resultado histórico UNKNOWN y nunca reenvía el cierre. Repara registros existentes al conciliar o monitorizar.

### 1.3.60 — Iconos y avisos manuales
- Avisos No automático: lado + par + MANUAL, con grabación local Dalia.
- PairLabel reutilizable de 20 px: catálogo público de activos Binance, baseAsset Futures, multiplicadores explícitos y respaldo CoinGecko por ID conocido/local/iniciales.
- Caché persistente asset-icons-v1 en userData, catálogo diario, metadatos de nuevos símbolos limitados, dos tareas de fondo, prioridad de trading y fallbacks sin imágenes rotas.
- Integración visual en scanner, alertas, gráfico, posiciones, historial, ejecuciones y backtesting, sin cambiar cálculos ni lógica de ejecución.
- PROMPT-RECONSTRUCCION.md pasa a versionarse con especificación vigente, límites, módulos, persistencia y procedimientos de prueba/recuperación.

### 1.3.61 — Estadísticas por período
- Rentabilidad sobre capital actual: resultado realizado neto del día/semana/mes dividido por wallet USDT REAL o saldo SIM actual; sin denominador válido se muestra —. No confundir con retorno sobre capital inicial histórico.
- Operaciones cerradas cuenta ciclos completos, sin duplicar fills, reentradas ni reducciones parciales. Conserva curva y métricas existentes.
- Regresión de elegibilidad: precio mínimo y volumen se aplican conjuntamente; bajar precio no agrega pares que no superen volumen.

## 1.3.62 — Configuración de posiciones REAL
Guardar cierra el editor y procesa las protecciones en segundo plano. Los niveles pendientes del gráfico son una vista previa. Las órdenes activas se verifican con Binance. Si se pierde la confirmación de un envío, se consulta su estado sin repetirlo.

## 1.3.63 — Verificación del TP
Al cambiar una protección externa desde Configurar se comprueba la posición y el precio de referencia antes de cancelar. El gráfico distingue el nivel solicitado de las órdenes activas. Si falta confirmación, el nivel queda marcado en rojo mientras siga abierta la misma posición en la pantalla REAL. Al pasar a TP fijo, el trailing se desactiva solo después de comprobar el TP en las órdenes abiertas.

## 1.3.64 — Primer TP y confirmación de protecciones
El editor utiliza el paso de precio del contrato incluso si todavía no hay órdenes. Muestra el precio calculado para objetivos en USDT o porcentaje y valida los precios manuales. Si la lista de Binance tarda en incluir un TP o SL reciente, la app consulta su identificador sin volver a enviarlo. Los cambios de cotización no invalidan el ajuste. Se conservan hasta 20 diagnósticos locales de errores de configuración con fecha, categoría y códigos, sin claves ni importes.

## 1.3.65 — Trailing en el gráfico
La línea TRAIL aparece únicamente cuando el motor ya sigue el precio y el stop protege una ganancia estimada. El umbral de activación permanece en Configurar. Guardar un ajuste pendiente no dibuja una línea de activación.

## 1.3.66 — Recuperación de cierres y renovación de API

- Configuración → Conexión y diagnóstico muestra los ciclos pendientes y las últimas revisiones. La app revisa cierres antiguos en segundo plano, incluso si ya falta el registro de entrada. Dos lecturas coincidentes permiten finalizar un ciclo sin exposición. Si falta el comprobante, el resultado queda como desconocido.
- GUARDAR verifica las claves de forma independiente y espera a que concluyan las consultas activas. Si Binance confirma la misma cuenta y los permisos necesarios, se conservan las operaciones y el historial local. El cambio de cuenta separa los registros y bloquea el traspaso de actividad pendiente.
- Las claves se configuran y cifran en cada PC. Si ya no hay acceso a la API anterior, se pueden archivar cierres antiguos aislados tras comprobar la cuenta en Binance y confirmarlo expresamente.

## 1.3.67 — Grid interactivo y tamaño manual

- En Operar, el importe manual fijo expresa el tamaño total en USDT, tanto para Orden única como para Grid. Los presupuestos porcentuales y el automático siguen usando su configuración previa.
- El botón Simular dibuja el grid en rosa. G1 a mercado sigue la cotización. Las reentradas que se arrastran quedan fijas. Cada etiqueta permite excluir o eliminar un nivel y Restablecer recupera la distribución.
- El cuadro muestra siete valores. Los objetivos de distancia a liquidación son independientes por dirección. El cálculo REAL usa la cuenta y los tramos del contrato. Los datos ausentes quedan sin estimar.
- La ejecución conserva las reentradas seleccionadas aunque Binance tarde en responder. El motor vuelve a validar saldo, contrato, niveles, apalancamiento, protecciones y estado de la posición antes del envío.

## 1.3.68 — Panel de operación compacto

- Operar aprovecha más altura para los campos de Grid, TP, trailing y SL. Se redujeron el encabezado, los campos, las pestañas y la fila de porcentajes de cierre.
- En REAL se quitó la segunda línea de apalancamiento debajo del campo. Se conserva el valor elegido para cada par y la comprobación del apalancamiento efectivo al enviar.

## 1.3.69 — Radar y estadísticas gráficas

- Radar reúne futuros USDT y USDC, Spot y Pre-Market, avisos, agenda, riesgos sobre posiciones y órdenes, observación y seguimiento. Backtesting de eventos queda como explicación. Los acontecimientos no generan órdenes.
- El catálogo de futuros públicos recupera altas disponibles de los últimos 180 días. Sin anuncio, la etiqueta «Contrato» deja abierta la modalidad original. Los anuncios en vivo requieren credenciales ya configuradas y no garantizan cobertura durante desconexiones.
- Ventanas de 5 minutos a 7 días, distribuciones de máximos, tiempo al máximo, retroceso posterior conservador y variación al cierre, con filtros, selección y CSV. Solo cuentan ventanas cubiertas desde la hora programada o de alta. Las velas de segundos requieren observación en vivo. El primer día usa velas de 1 min y los siguientes usan 15 min.
- Configuración → Noticias y anuncios permite ajustar recordatorios, correo local opcional, voz, seguimiento y retención. Se respetan silencios previos. Los avisos de retroceso requieren observación continua de la apertura. La cola de correo evita reenviar automáticamente entregas de estado incierto y el registro es local a la PC.
- El escáner actualiza su catálogo de contratos operables durante la sesión. Mantiene sus condiciones de señal y ejecución.
