# FuturaSignals: tecnología y guía de mantenimiento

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
