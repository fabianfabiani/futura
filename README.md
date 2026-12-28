# FuturaSignals

Terminal de escritorio para Windows x64 con scanner de mercado, alertas, órdenes manuales y automáticas de Binance USD-M Futures, estadísticas, Radar e investigación histórica.

**[Prompt para reconstruir el programa con una IA](PROMPT-RECONSTRUCCION.md)** · [Arquitectura](ARQUITECTURA.md) · [Detalle de funciones](FEATURES.md)

## Abrir la aplicación

1. Descomprimí la entrega de Windows y ejecutá `FuturaSignals.exe`. El ejecutable portable también puede abrirse por separado. Revisá el modo y la cuenta antes de operar.
2. Para conectar Binance, abrí **Configuración → Conexión y diagnóstico → Conexión Binance**. Ingresá las claves en esa PC y guardá. Para renovarlas, marcá **Reemplazar la clave anterior**. Con ciclos activos se verifica la identidad de la cuenta.
3. Comprobá posiciones y órdenes pendientes en Binance. Una sola instalación debe gestionar una misma cuenta en automático. Las funciones locales, como el trailing y la reducción defensiva, requieren mantener la app abierta y conectada.

SIM usa la contabilidad local. REAL puede enviar órdenes y producir pérdidas. Los resultados de backtesting son independientes de los resultados de la cuenta. El portable guarda datos en el perfil de Windows y protege las credenciales en ese equipo.

## Capital · gestión de ganancias en REAL

Capital empieza **pausado**. Para usarlo, abrí **Capital → Configuración**. Elegí la meta, la fracción de ganancias que irá a Spot y las estrategias porcentuales que querés reducir. Revisá la confirmación antes de autorizar movimientos reales y recurrentes. Usá una sola PC para administrar la cuenta. La API necesita el [permiso de transferencia universal de Binance](https://developers.binance.com/en/docs/catalog/core-trading-wallet/api/rest-api/asset). Esta función nunca requiere habilitar retiros externos.

- La referencia inicial se registra al estar libre de posiciones, órdenes y ciclos pendientes. Se consideran las ganancias y pérdidas realizadas en Futuros, las comisiones y el funding en USDT desde esa referencia. Las pérdidas deben recuperarse antes de distribuir. Las entradas de capital corrigen la base. Las salidas externas requieren revisión.
- Valores iniciales editables de 5 % de rentabilidad, 30 % de la ganancia del tramo a Spot, reducción de 0,1 puntos porcentuales por transferencia confirmada y piso de 3 %. El porcentaje se aplica al disponible de nuevas operaciones automáticas seleccionadas. Los controles generales y los presupuestos fijos se conservan. Se puede transferir sin reducir estrategias.
- Si se supera la meta con posiciones u órdenes abiertas, Capital espera y recalcula el resultado al quedar libre. Una transferencia incierta queda pendiente y se consulta sin repetir el envío. La nueva referencia se establece después de la transferencia confirmada. **Historial** conserva fecha, ID de Binance, importes y cambios de porcentaje. El total transferido es histórico y puede diferir del saldo actual en Spot.
- Capital funciona con la app abierta en REAL, independientemente del botón Automático de entradas. Si quedó activo, se reanuda al volver a REAL. **Pausar** mantiene los porcentajes efectivos, las confirmaciones pendientes y la referencia. La reanudación incluye los movimientos del intervalo. Desmarcar una estrategia devuelve su porcentaje a la base configurada. Editar la base también reemplaza el ajuste.
- Cada PC guarda su propia referencia e historial por cuenta. No hay coordinación simultánea entre equipos. Antes de cambiar de PC, pausá la anterior y verificá el historial de Binance. La importación de alertas no transfiere esta autorización. Si faltan datos, hay costos en otra moneda o pasaron más de 85 días sin conciliar, se omite la distribución. Para establecer una nueva referencia pausá Capital, revisá movimientos y usá **Establecer nueva base**. Esta acción excluye las ganancias sin repartir y los movimientos no conciliados y conserva las pérdidas registradas.
- La primera etapa solo mueve USDT de Futuros a Spot dentro de la misma cuenta. El buscador y las compras Spot quedan fuera de esta entrega.

## Llevar alertas de backtesting a otra PC

| Paso | Acción |
| --- | --- |
| Exportar | En **Config. alertas → Alertas de backtesting → Exportar alertas** seleccioná uno o varios pares. Guardá el archivo JSON. |
| Exportar un candidato | Si todavía no creaste la alerta, elegí **Exportar candidato** en un resultado de búsqueda aprobado y compatible. Se usa el presupuesto de la prueba. |
| Importar | Copiá el JSON a la otra PC, abrí **Config. alertas → Importar alertas** y revisá los pares, el presupuesto, el apalancamiento y las salidas. Confirmá tu selección. |
| Activar | Las alertas llegan apagadas. Revisá la cuenta y los bloqueos de destino antes de activarlas. Cada alerta exclusiva reserva su par incluso apagada. Eliminarla libera el par. |

El archivo conserva la regla de entrada, los mínimos, el grid, el presupuesto, las protecciones y las preferencias de aviso por alerta. Para una alerta existente se respeta el presupuesto editado. Se omiten pares ya ocupados por otra exclusiva. Solo se admiten estrategias de reversión compatibles con la operativa. Los perfiles de prueba manual, las búsquedas, el historial, las posiciones, las claves y los ajustes globales quedan en origen. Usá archivos de confianza.

## Uso diario

- **Operar.** El scanner ofrece 1 h, 4 h, 12 h y de 1 a 4 días. El clic derecho permite limitar la dirección por alerta, incluir pares en la lista blanca o excluirlos del automático. Los gráficos muestran la hora local de Windows. Los tiempos de Binance y las ventanas de cálculo permanecen intactos.
- **Entrada manual.** El importe fijo en USDT indica tamaño nominal total. Con 100 USDT a 10x, el margen inicial estimado es 10 USDT antes de costos. En Grid, Simular permite revisar, mover y quitar niveles. Verificá las órdenes efectivas antes de dar por confirmada una protección.
- **Alertas.** Elegí Nueva alerta para conservar las existentes. Reversión y Momentum LONG tienen reglas distintas. Los campos inválidos muestran sus límites. Momentum empieza con una subida del 10 % en 5 minutos, precio mínimo de 0,001 USDT y volumen de 10 a 15 millones en 24 h. Guardá una estrategia propia con presupuesto y SL en **Configuración → Estrategia** antes de activarlo. Escanear y Automático son controles independientes.
- **Posiciones.** Configurar permite definir TP, SL, trailing y reducción defensiva. Esta última empieza desactivada y espera la ejecución de las reentradas vigentes. Las reducciones pueden materializar pérdidas. Consultá las confirmaciones en Binance cuando haya incertidumbre.
- **Radar y estadísticas.** Radar reúne anuncios, riesgos, calendario y seguimiento de lanzamientos. El directorio público complementa el canal en vivo con hasta diez anuncios recientes por categoría. Estadísticas permite consultar resultados por período y operaciones cerradas.
- **Backtesting.** Permite hacer pruebas manuales, búsquedas robustas y comparaciones. Las estrategias de investigación con filtros técnicos o continuación permanecen en investigación. Consultá Ayuda para revisar los criterios de evaluación, costos y límites.

## Desarrollo en Windows x64

Usá Git, Node.js de 64 bits (probado con Node 22) y npm. El repositorio incluye dos archivos de bloqueo de dependencias. Desde PowerShell, en una carpeta de trabajo nueva, ejecutá

```powershell
git clone https://github.com/fabianfabiani/futura.git
Set-Location futura
npm.cmd ci
npm.cmd --prefix src ci
npm.cmd run dev
```

El proceso principal está en `main.js`, el puente de Electron en `preload.js`, la interfaz React en `src/src/` y sus recursos en `src/public/`. Los motores de órdenes, conciliación, Radar y backtesting están en la raíz. Para validar cambios y generar la aplicación usá

```powershell
npm.cmd test
npm.cmd --prefix src test -- --watchAll=false --runInBand
npm.cmd run build:react
npm.cmd run release:win
```

La última orden vuelve a ejecutar las pruebas y la compilación. Genera en `releases/` una carpeta y un ZIP con ejecutable, lanzadores, documentación, prompt y manifiesto de integridad. Verificá el ZIP con `Get-FileHash -Algorithm SHA256` y compará el valor con el archivo `.sha256`. Las pruebas automatizadas no certifican operaciones autenticadas.

## Respaldo y recuperación

Conservá el código con sus dos lockfiles, recursos y pruebas. Guardá por separado los JSON de alertas y los respaldos privados. Evitá subir credenciales, diarios de operaciones o copias de datos personales a GitHub. Para reconstruir, entregá a la IA el [prompt](PROMPT-RECONSTRUCCION.md) junto con el repositorio completo. Antes de reanudar una cuenta, verificá las posiciones y órdenes reales. El prompt por sí solo no recupera datos privados ni medios perdidos.
