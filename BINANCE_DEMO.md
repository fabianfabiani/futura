# Binance Futures DEMO — estado de esta revisión

Este documento describe el modo DEMO, que se conecta a `https://demo-fapi.binance.com`. La aplicación también incorpora selección REAL al iniciar; su configuración y limitaciones están en `INICIAR.md`.
No se hicieron pruebas autenticadas ni se enviaron órdenes a Binance durante el desarrollo.
Las pruebas automatizadas usan respuestas simuladas; falta la prueba completa en Electron con una cuenta DEMO.

## Qué permite

- Consultar saldo y posiciones mediante REST, con actualización de pantalla opcional cada 10 segundos.
- Entradas MARKET LONG/SHORT por cantidad de activo, sin duplicar ni revertir una posición existente.
- Cierre MARKET con `reduceOnly`, usando la cantidad actual del servidor.
- TP/SL fijo opcional tras confirmar la ejecución de entrada; SL antes que TP.
- Agregar TP/SL a una posición existente sin órdenes condicionales ajenas.
- Guardar identificadores antes del envío, consultar respuestas inciertas y recuperar historial al reiniciar.
- Verificar protecciones en segundo plano y cancelar únicamente las creadas por esta app al quedar el par sin posición.

Solo se admite One-way y contratos perpetuos USDT. Se conserva el apalancamiento de Binance Demo.
Las entradas no modifican la configuración ni el historial de la simulación local.

## Preparación en Windows

1. Creá claves API HMAC exclusivas de Binance Demo Futures, con permisos adecuados de consulta y trading DEMO.
2. Configurá la cuenta Demo en One-way. Para la prueba inicial usá un par sin posiciones ni órdenes pendientes.
3. Instalá dependencias con `npm install` en la raíz y en `src`.
4. Iniciá desde PowerShell en la raíz del proyecto. Las claves se piden localmente, no se escriben en archivos ni se guardan en el historial de comandos:

```powershell
$env:FUTURASIGNALS_DEMO_API_KEY = Read-Host 'API Key DEMO'
$demoSecret = Read-Host 'API Secret DEMO' -AsSecureString
$demoPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($demoSecret)
try {
    $env:FUTURASIGNALS_DEMO_API_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($demoPointer)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($demoPointer)
    $demoSecret.Dispose()
}
try {
    npm run dev
} finally {
    Remove-Item Env:FUTURASIGNALS_DEMO_API_KEY -ErrorAction SilentlyContinue
    Remove-Item Env:FUTURASIGNALS_DEMO_API_SECRET -ErrorAction SilentlyContinue
}
```

Las claves permanecen en la memoria/entorno del proceso mientras se ejecuta. No se envían a React.
Se guarda una huella de la API Key (no la clave ni el secreto) para impedir que los ciclos pendientes se apliquen a otra cuenta accidentalmente.
Cambiar de clave requiere revisar y migrar el registro; esta revisión bloquea el cambio automáticamente.
Solo se permite una instancia de Electron para evitar dos monitores sobre el mismo registro.
No pegues las claves en chats, capturas ni reportes de errores.

## Prueba guiada

1. En la pestaña Binance DEMO, pulsá **Comprobar conexión y configuración**. Revisá las claves, el acceso autenticado, los modos One-way y Single-Asset, los fondos y los pendientes del par. Después consultá la cuenta para ver saldo y posiciones.
2. Ingresá el par y una cantidad que respete las reglas del contrato. Es cantidad del activo, NO USDT.
3. Dejá seleccionado agregar TP/SL fijo y revisá los porcentajes: se calculan desde el precio medio de ejecución.
4. Abrí una posición DEMO. Verificá que aparezca ejecutada y que ambas protecciones tengan estado `NEW`.
5. Contrastá en Binance Demo: SL `STOP_MARKET`, TP `TAKE_PROFIT_MARKET`, ambos con precio de marca y cierre total.
6. Cerrá manualmente desde la app. Tras la siguiente verificación, comprobá posición cerrada y protecciones canceladas.
7. Repetí en el otro sentido y probá reiniciar Electron con una posición DEMO protegida.

Ante `UNKNOWN` o `SENDING`, consultá el estado: no vuelvas a abrir ni borres el registro.
Completar protecciones pendientes solo envía una parte que nunca fue enviada, después de verificar la anterior.
No reenvía órdenes rechazadas/canceladas ni reemplaza una protección activa por otra.
Si Binance no puede confirmar una orden, el ciclo permanece bloqueado para revisión.

## Límites relevantes

- Entrada y protecciones son solicitudes separadas, no una operación atómica. Puede ejecutarse una entrada sin lograr instalar ambas protecciones. La app lo muestra; no promete protección antes de la confirmación.
- Una respuesta parcial a la entrada queda pendiente de verificación; las protecciones automáticas se instalan cuando la orden llega a estado terminal con cantidad ejecutada.
- Al cerrar Electron, TP/SL ya confirmados siguen alojados en Binance; la limpieza de la orden restante se retoma al abrir. No es OCO nativo.
- No mezcles otras aplicaciones operando el mismo par durante estas pruebas. El monitoreo por REST no puede reconstruir un cierre y reapertura externa entre consultas.
- Si hay órdenes ajenas pendientes, esta versión no las cancela. Puede requerir resolverlas en Binance Demo antes de operar desde aquí.
- Se puede elegir TP/SL fijo o SL con trailing personalizado en Electron. El DCA automático sigue sin conexión a Binance.
- El callback de 0,02% se implementa con seguimiento propio en Electron; no se redondea ni sustituye por el trailing nativo. Ver condiciones y límites en `INICIAR.md`.
- Todavía no hay User Data Stream; los estados se verifican por consultas REST periódicas y no son instantáneos.

## Verificación local

```text
npm run test:demo
cd src
npm test -- --watchAll=false
npm run build
```

Documentación consultada:
- https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/general-info
- https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/trade
## Validación y vista previa de entradas

La pantalla DEMO incluye vistas previas LONG y SHORT sin enviar órdenes. Consulta el apalancamiento, el modo de margen y la comisión taker de la cuenta; estima valor de posición, margen inicial y comisión de entrada al precio de marca. Muestra los niveles TP/SL proyectados; los definitivos se calculan después del fill.

Cada envío vuelve a validar cantidades, mínimo nominal cuando Binance lo informa, máximo nominal configurado y saldo USDT para margen más comisión. Los cálculos usan decimales exactos. Cambiar el formulario descarta la vista previa. Las entradas requieren Single-Asset y One-way; la aplicación no modifica estos modos. Los cierres reduce-only no dependen de estas nuevas verificaciones de entrada.

La estimación no incluye deslizamiento, financiación ni comisión de salida y no garantiza que Binance acepte la orden. Las pruebas automatizadas usan un exchange simulado, sin una sesión autenticada de Binance.

Referencias oficiales: [configuración y comisión de cuenta](https://developers.binance.com/en/docs/catalog/core-trading-derivatives-trading-usd-s-m-futures/api/rest-api/account), [conector oficial de Binance](https://github.com/binance/binance-futures-connector-python/blob/main/binance/um_futures/account.py).

## Diagnóstico de conexión

El botón de comprobación realiza únicamente consultas GET a Binance DEMO. No reconcilia envíos, instala protecciones ni cancela órdenes. Puede mostrar los pendientes locales sin modificarlos. El monitor habitual sigue siendo un proceso separado y continúa con sus funciones cuando Electron está abierto.

El resultado distingue lectura autenticada, configuración compatible y pasos que requieren revisión. `canTrade` indica el estado informado por la cuenta; no demuestra que la clave permita enviar órdenes. Una comprobación correcta no equivale a una operación probada ni habilita producción. Los resultados llevan fecha y par, se descartan al cambiar de par o enviar una operación y no se actualizan automáticamente.

Los errores distinguen claves ausentes, cambio de clave, problemas de red, límites de consultas, rechazo de firma, hora, permisos/IP y HTTP 451. No incluyen mensajes crudos de Binance, URLs firmadas, claves ni secretos. La comprobación no reintenta automáticamente ni cambia la configuración de Binance. El formulario de órdenes continúa validando cada envío por separado.
