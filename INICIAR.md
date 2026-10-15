# FuturaSignals — arranque en Windows

Esta revisión incorpora conexión a Binance Futures REAL y DEMO. La elección se hace al iniciar Electron y no cambia durante la sesión. La pestaña **Binance Futures** opera la cuenta elegida; **Simulación** conserva el motor local.

## Instalar y abrir desde el código

Requisitos: Windows, Node.js/npm y claves API HMAC del entorno elegido. Desde PowerShell, dentro de la carpeta que contiene `main.js`:

```powershell
npm ci
npm --prefix src ci
```

Para iniciar con la cuenta real:

```powershell
.\Iniciar-FuturaSignals.ps1 -Entorno REAL
```

Para iniciar con fondos de prueba:

```powershell
.\Iniciar-FuturaSignals.ps1 -Entorno DEMO
```

El script compila la interfaz local y pide API Key y Secret de forma oculta. No escribe las claves en archivos ni en el historial de comandos. Permanecen en el entorno/memoria de Electron durante la sesión. No las compartas en el chat. Si la política de PowerShell bloquea el script, usá la configuración aprobada para tu equipo; el proyecto no cambia esa política.

En la aplicación, verificá el indicador **Cuenta Binance: REAL** o **DEMO**. Consultá la cuenta, ingresá el par y cantidad del activo, revisá la vista previa y usá los botones LONG/SHORT del entorno elegido. TP/SL fijos están seleccionados inicialmente. Abrir la aplicación no crea entradas nuevas. Sí recupera los envíos pendientes del mismo entorno y continúa la gestión de protecciones que ya se habían solicitado.

## Funciones conectadas a Binance

- Saldo y posiciones, entradas MARKET y cierres reduce-only.
- Vista previa de cantidad, margen, comisión y niveles TP/SL.
- TP fijo por porcentaje desde la entrada o por precio exacto, con trailing opcional independiente.
- Arrastre de SL y TP fijo en el gráfico de la posición seleccionada en Binance Futures.
- Protecciones TP/SL fijas o SL con trailing personalizado después del fill, recuperación de órdenes inciertas y limpieza de protecciones propias.
- Registros y huella de clave separados: `real-order-journal` y `demo-order-journal`.

REAL usa exclusivamente `https://fapi.binance.com` y las variables `FUTURASIGNALS_REAL_API_KEY` / `FUTURASIGNALS_REAL_API_SECRET`. DEMO usa `https://demo-fapi.binance.com` y las variables equivalentes con `DEMO`. No hay cambio automático de servidor ni reutilización de claves entre entornos. REAL carga archivos locales compilados, nunca el servidor de desarrollo. Sin elección explícita, el entorno sigue siendo DEMO.

## Lo que todavía no está terminado

El DCA automático y la ejecución automática desde las alertas siguen en la simulación local. No se ejecutan en la cuenta conectada. Esta revisión permite entradas manuales con salida por TP/SL fijo o trailing personalizado; todavía no es la versión final del bot automático solicitado.

Las entradas y sus protecciones son solicitudes separadas: puede haber una posición ejecutada sin protección confirmada. Hay que comprobar los estados. Los estados de cuenta se consultan por REST y no son instantáneos. No hay User Data Stream todavía. No se ha validado una sesión autenticada, una operación real ni el ejecutable en Windows durante este desarrollo. El lanzador PowerShell se incluye como código; no se ejecutó en Windows aquí.

## Trailing conectado

Seleccioná **Usar trailing personalizado en lugar de TP fijo**. TP pasa a ser la activación (por defecto 0,65% desde la entrada) y el callback es configurable (por defecto 0,02% desde el mejor precio recibido). Binance recibe un SL fijo de cierre total; no recibe un TP fijo ni un trailing nativo. Electron mantiene el mejor precio, el nivel y el disparo de salida por separado. Podés consultar estos valores en el panel Trailing y detener el seguimiento sin cancelar el SL.

El flujo dedicado utiliza precio de marca `markPrice@1s` del entorno elegido. Al alcanzar el retroceso, el motor comprueba la posición y solicita un único cierre MARKET reduce-only. Un resultado incierto se consulta por su identificador; no se repite automáticamente. Los casos rechazados, parciales o con cambio de posición requieren revisión. El estado y el mejor precio se conservan al reiniciar, junto con la fecha de actualización de la posición para detectar cambios externos.

El seguimiento requiere Electron abierto, el equipo despierto, reloj correcto y conexión. La frecuencia del flujo, la cola de consultas REST, la latencia y el deslizamiento impiden garantizar ejecución exactamente al nivel calculado. No se reconstruyen extremos ocurridos sin conexión. Con Electron cerrado solo queda el SL confirmado en Binance. Al reabrir, un retroceso que ya estaba registrado puede continuar con su cierre, siempre que la posición siga coincidiendo. No mezcles operaciones externas en el mismo par durante este seguimiento.

Referencia: [flujo oficial de precios de marca](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/ws-streams/market).

## Mover SL y TP desde el gráfico

Consultá la cuenta en **Binance Futures**, seleccioná el par de una posición y buscá el gráfico de SL/TP debajo de las posiciones. Se construye con el precio de marca de las consultas de cuenta, con su hora visible; no representa un historial de velas descargado. Las líneas muestran precio, porcentaje de ganancia/pérdida desde la entrada y último estado consultado de Binance.

Arrastrá una línea SL o TP fijo y soltala: durante el movimiento aparece una propuesta amarilla, ajustada al paso de precio del contrato. Solo al soltar se envía la modificación. Un clic sin movimiento o la cancelación del gesto no envían órdenes. En modalidad trailing se puede mover el SL; la línea dinámica del trailing no es un TP fijo arrastrable.

La aplicación cancela la protección anterior, verifica esa cancelación y crea la nueva con un identificador persistido. La otra protección permanece independiente. Puede haber un intervalo sin la protección que se cambia. Si la recreación es rechazada, el nivel anterior sigue visible como **CANCELED**, nunca como activo, y el error requiere atención. Una propuesta pendiente no significa que exista una protección en ese precio. Los envíos inciertos se consultan por su identificador sin repetirlos.

La recuperación tras reiniciar puede completar un cambio previamente solicitado cuya orden nueva nunca se envió, si se confirma la cancelación anterior y la posición y el precio siguen siendo válidos. Si la posición desaparece, se descarta la recreación y se limpian las órdenes propias restantes. Los niveles ya alcanzados por el precio de marca se rechazan antes de cancelar; el SL puede pasar a zona de ganancia siempre que aún no haya sido alcanzado.

El TP por precio exacto requiere un múltiplo válido del paso del contrato. El TP por porcentaje se calcula desde el precio medio de entrada y se ajusta al paso permitido. La validación del servidor vuelve a realizarse al enviar. Esta implementación tiene pruebas automatizadas de gestos y respuestas del exchange simulado; sigue pendiente la comprobación con una cuenta autenticada.

Referencia: [órdenes y protecciones de Binance Futures](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade).

## Validar y empaquetar

```powershell
npm test
npm --prefix src test -- --watchAll=false
npm run package
```

El empaquetado está configurado para generar un portable de Windows en `dist`. La existencia de la configuración no significa que ya se haya generado o probado ese portable.

Referencia: [servidores oficiales de Binance Futures](https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/general-info).

## Planificar reentradas DCA

Después de consultar la cuenta y seleccionar una posición abierta, aparece **Plan DCA**. Ingresá la cantidad de reentradas, la distancia porcentual por nivel desde la entrada actual, el factor geométrico del importe y el nominal USDT de la primera reentrada. **Calcular plan DCA** consulta la posición, reglas del contrato, apalancamiento, saldo y comisión de la cuenta elegida.

La tabla ajusta precios y cantidades a los pasos del contrato y muestra la entrada promedio después de cada ejecución hipotética. Comprueba mínimos, saldo estimado y exposición nominal. La comparación con el SL usa el último SL registrado por la aplicación, que puede estar desactualizado. No es un cálculo de liquidación; excluye financiación, deslizamiento y comisión de cierre. El cálculo no reserva saldo, no cambia protecciones y no envía órdenes. La ejecución automática y el reajuste de protecciones después de cada reentrada siguen pendientes.

Después del cálculo podés elegir **Guardar plan en observación (sin órdenes)**. Se recalcula antes de guardar y se verifica que la posición no haya cambiado. Cada entorno conserva sus propios planes. La consulta automática de cuenta observa sus niveles aproximadamente cada 10 segundos mientras Electron permanece abierto y conectado; no detecta necesariamente cruces entre consultas. El panel muestra la hora del último control y de la primera detección de cada nivel. Al reiniciar se recuperan los planes, sin crear entradas.

Un cambio de cantidad, entrada, dirección o versión de la posición —o su cierre— deja el plan en **Requiere revisión**, sin reactivación automática. Cancelalo y calculá otro para la posición actual. Cancelar un plan no cancela órdenes ni cambia SL, TP o trailing. Los niveles alcanzados son observaciones de precio, no reentradas ejecutadas.

## Preparar una entrega portable de Windows

Desde Windows x64 con Node.js x64 y las dependencias instaladas:

```powershell
npm run release:check
npm run release:win
```

`release:check` verifica que estén todos los módulos y lanzadores. `release:win` ejecuta pruebas Node/React, compila la interfaz, empaqueta un portable x64 y comprueba su cabecera de ejecutable. Si una etapa falla, se detiene. Usa una carpeta nueva para no reutilizar por error un ejecutable anterior. Los procesos de compilación no reciben las variables de sesión FUTURASIGNALS.

La carpeta `releases` contendrá un ZIP con `FuturaSignals.exe`, lanzadores `Abrir-DEMO.cmd` y `Abrir-REAL.cmd`, el script de inicio, instrucciones y un manifiesto de hashes. Junto al ZIP queda su SHA-256. La entrega portable no requiere Node.js en el equipo de uso. El mismo lanzador detecta si acompaña al portable o al código fuente. No se publica automáticamente ningún archivo.

**Generado no significa probado:** antes de entregar el ejecutable como versión final hace falta abrirlo en Windows, consultar una cuenta autenticada y verificar los flujos operativos. El manifiesto deja explícitas esas validaciones pendientes. No se ha incorporado firma digital de distribución.

Documentación del empaquetador: https://www.electron.build/win/
