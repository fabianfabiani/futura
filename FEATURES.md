# FuturaSignals · funciones actuales

Actualizado: 20 de octubre de 2026.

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
