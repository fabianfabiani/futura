# FuturaSignals — Windows de 64 bits

## Copiar a otra computadora
Copiá únicamente FuturaSignals.exe al pendrive. En la otra computadora, copiá el archivo a una carpeta local y abrilo con doble clic. No requiere Node.js ni instalación. Cerrá la versión anterior antes de abrir la nueva para evitar que Windows enfoque la instancia que ya estaba abierta.

El ejecutable transporta el programa, no las claves ni la configuración del usuario. La aplicación guarda sus datos en el perfil de Windows. En otra computadora, ingresá las claves en Configuración → Conexión y diagnóstico → Conexión Binance y pulsá GUARDAR. Si ya existen claves en esa PC, marcá Reemplazar la clave anterior. La renovación con ciclos activos requiere la misma cuenta verificada y permisos de lectura y Futuros. Las claves se protegen con el cifrado del usuario de Windows. No copies manualmente archivos privados para trasladar credenciales.

## Alertas y horarios
En Config. alertas → Exportar alertas seleccioná las exclusivas de backtesting y copiá el JSON junto al ejecutable. En destino usá Importar alertas. Revisá los presupuestos antes de confirmar. Las alertas importadas quedan apagadas y reservan el par. Los gráficos usan la hora local de Windows.

La guía completa está en README.md. Para reconstruir el proyecto con una IA usá PROMPT-RECONSTRUCCION.md y el código fuente del repositorio.

## Si no conecta
Usá Diagnóstico del portable y Copiar informe. Comprueba comunicación interna, ruta, lectura/escritura, cifrado, red pública Binance y reloj. No contiene claves, rutas personales ni datos de cuenta y no envía operaciones. El diagnóstico de conexión a la cuenta es independiente y usa las claves guardadas. La lectura exitosa de una cuenta no garantiza permiso para enviar órdenes.

Esta versión corrige la carga y validación de rutas del portable que podían provocar «Origen no autorizado» con ciertos nombres de carpeta. Se verificó el puente Electron en rutas con espacios, Unicode, corchetes, porcentajes y numerales. La cuenta autenticada debe comprobarse en la computadora de destino.

## Noticias y avisos
Las noticias se desplazan hacia arriba; el círculo de su esquina alterna títulos y resúmenes. Al pasar el puntero se pausan y al pulsar se abre la lista completa. Fuentes y lectura se configuran en Config. operaciones. La lectura dinámica de noticias usa Microsoft Pablo de Windows; si esa voz no está instalada, el diagnóstico de audio indicará un error. Los avisos grabados de alerta vienen incluidos en el ejecutable.

Aviso de cierre permite elegir Voz, Sonido o Silencio. La ayuda dentro de la app describe la operativa actual.

## Versiones
La carpeta releases contiene entregas separadas. manifest.json identifica versión, fecha y huellas de archivos. No hace falta copiar todas las carpetas para probar el programa. Conservar la versión actual y una anterior comprobada facilita volver atrás si aparece un problema. El portable no tiene firma digital.
