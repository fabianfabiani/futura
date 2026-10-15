# Cuenta por eventos — 07/10/2026

Después de consultar correctamente la cuenta, Electron conecta el flujo privado de Binance. Los eventos piden actualizar saldo, posiciones y órdenes; se mantienen consultas periódicas de respaldo. El panel muestra el estado de conexión. No requiere volver a escribir claves ya guardadas. Este bloque todavía necesita validación con cuenta real; durante desarrollo se usaron pruebas sin dinero real.

# Arrastre REAL — 07/10/2026

Arrastrar un TP/SL propio abre revisión del precio ajustado al paso de Binance. Confirmar cambio REAL envía la modificación; soltar no envía. Cancelar antes cualquier grid activo. Las órdenes externas, grid, promedio y liquidación no son arrastrables en REAL. Al volver a la ventana se actualiza la cuenta. Ver README para límites y riesgos del reemplazo de protección.

# Actualización: alertas guardadas y claves protegidas

Abrir FuturaSignals.exe directamente. En REAL, el formulario Cuenta Binance permite verificar y guardar API Key y API Secret mediante protección de Windows. Las claves quedan vinculadas a este usuario de Windows; copiar el portable a otro equipo no copia el acceso. El inicio conserva el automático apagado.

Alertas: un formulario edita cada configuración; Guardar cambios actualiza la seleccionada, Nueva alerta + Guardar alerta crea otra. ON/OFF decide cuáles participan en Escanear. Alcista/bajista describe el movimiento de precio; se conserva la estrategia previa (subida SHORT, bajada LONG).

Estado REAL (07/10/2026): cuenta autenticada, entrada MARKET, TP/SL, trailing, reducción, aporte, grid local y automático por perfiles ON. Entrada con grid permite revisar y confirmar el conjunto desde el ticket manual. Para aportar a una posición: indicar importe, Revisar aporte y Confirmar aporte REAL; requiere TP/SL propios y cancelar antes el grid activo. Automático exige Escanear y confirmación explícita. El usuario confirmó conexión y una entrada real anterior; los flujos nuevos requieren validación autenticada. Consultar README para límites y pendientes.

Las siguientes instrucciones del iniciador por consola se conservan como alternativa; ya no es obligatorio usarlo para ingresar claves.

# FuturaSignals — portable Windows x64

Abrí FuturaSignals.exe con doble clic. No requiere instalación ni Node.js. Para actualizar, cerrá la versión anterior antes de abrir la nueva.

La barra contiene las secciones y el selector SIMULACIÓN / REAL. Simulación conserva el tema oscuro con acento amarillo; Real usa fondo gris azulado y acento verde. La sección activa queda resaltada. El selector visual no cambia las credenciales ni habilita por sí solo una conexión real.

En SIM, el saldo configurado representa una cuenta ficticia. El importe USDT o porcentaje es el presupuesto de margen y costos, repartido entre las entradas del grid. El importe operado depende del apalancamiento. El presupuesto incorpora comisiones estimadas para que 100% se ajuste al disponible.

First price desplaza la primera entrada LIMIT respecto del precio actual: +0,3% arriba, -0,3% abajo, tanto LONG como SHORT. En MARKET no se aplica.

Los campos numéricos de configuración permiten borrar y reescribir, aceptan punto o coma y guardan al salir o presionar Enter. Las flechas del teclado avanzan 0,01 para decimales y 1 para cantidades enteras. Un valor vacío o inválido no reemplaza la configuración guardada.

El escaneo se inicia o detiene con Escanear en la barra superior. Los sonidos se habilitan y prueban en sus configuraciones. El precio se recibe de Binance; las incidencias de conexión se informan en la sección correspondiente.

Las nuevas operaciones SIM aplican pasos y mínimos del contrato. Las posiciones antiguas mantienen su cálculo teórico con un aviso. Los cierres parciales conservan reentradas; cerrar completamente cancela las pendientes en SIM. Las posiciones del navegador y del ejecutable usan almacenamiento independiente.

En REAL solo se muestra el módulo de cuenta si el proceso confirma una conexión configurada como REAL; de lo contrario aparece el estado de conexión pendiente. El simulador no se presenta como una cuenta real. Las claves se guardan cifradas para el usuario de Windows; eventos privados e historial completo siguen pendientes. Los lanzadores heredados no son necesarios para usar SIM.

La simulación no reproduce funding, liquidaciones ni el recorrido de precios mientras la aplicación estuvo cerrada. Los filtros revisados no garantizan aceptación real ni cubren límites dinámicos de cuenta. Consultá manifest.json para versión y huellas. El portable no tiene firma digital. La interfaz fue comprobada en navegador; queda pendiente la validación completa del ejecutable y una cuenta autenticada.
