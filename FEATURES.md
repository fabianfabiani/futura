# FuturaSignals · funciones actuales

Actualizado: 19 de octubre de 2026.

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
