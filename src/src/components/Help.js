import React from 'react';
import { Paper, Typography } from '@mui/material';
export default function Help() {
  return <Paper sx={{ p: 2, maxWidth: 850, mx: 'auto', '& p': { mb: 2 } }}>
    <Typography variant="h6">Cuenta e importes</Typography>
    <Typography>Saldo es el dinero de la cuenta; margen es la garantía inicial para operar; disponible descuenta el margen utilizado y las reservas. Nominal es el tamaño de posición: 50 USDT de margen a 20x equivalen aproximadamente a 1.000 USDT nominales. Comisiones, pérdidas y otras órdenes reducen el disponible. Margen no significa pérdida máxima, especialmente en CROSS.</Typography>
    <Typography variant="h6">Manual y automático</Typography>
    <Typography>Operar tiene un borrador manual independiente. Las plantillas guardan ese formulario, no posiciones ni precios absolutos. Cargar o guardar no ejecuta órdenes. Automático permite destinar USDT o un porcentaje del saldo como margen total de cada operación, repartido entre todas las entradas del grid. El porcentaje se calcula al iniciar la operación sobre el saldo realizado, sin ganancias flotantes. Se comprueba el disponible con reservas y costos, y el máximo de posiciones automáticas; si no alcanza, no se abre. Una operación abierta conserva su estrategia.</Typography>
    <Typography variant="h6">Grid, First price y protecciones</Typography>
    <Typography>El importe total se reparte entre todas las órdenes, incluida la primera. First price desplaza la entrada limitada: positivo hacia arriba y negativo hacia abajo para ambos lados. El vencimiento solo cancela un grid sin ninguna ejecución. TP fijo y trailing son independientes; el trailing requiere aplicación conectada. Una reducción parcial conserva las reentradas; el cierre total cancela las pendientes de la estrategia en SIM.</Typography>
    <Typography variant="h6">Simulación</Typography>
    <Typography>Usa precios públicos y comisiones configuradas, sin funding ni liquidaciones simuladas. Cada inicio de la aplicación deja SIM sin posiciones ni órdenes pendientes; conserva ajustes e historial de cierres. No modifica órdenes reales. El patrimonio incluye PnL flotante y cierre estimado. Las operaciones anteriores sin reglas de contrato mantienen su cálculo teórico. Cumplir mínimos no garantiza aceptación real ni cubre límites dinámicos de la cuenta.</Typography>
    <Typography variant="h6">Avisos y tablas</Typography>
    <Typography>Usá la flechita a la izquierda del par en Posiciones, Pendientes o Historial para desplegar sus entradas. La fila solo selecciona el gráfico. Cierre % compara salida efectiva y entrada promedio, con signo ajustado a LONG/SHORT; excluye apalancamiento y comisiones. Completado es cantidad ejecutada dividida por cantidad de la orden: SIM llena cada orden de una vez, por lo que muestra 0% o 100%. Una reducción posterior no deshace esa ejecución. En un cierre parcial histórico se muestran las ejecuciones originales; no se inventan órdenes que no quedaron registradas. En gráfico, % actual = (precio de orden / último precio − 1) × 100: positivo arriba y negativo abajo, tanto LONG como SHORT; no es ganancia ni ROE. En Historial la distancia usa el precio de salida guardado.</Typography>
    <Typography>Las confirmaciones breves desaparecen. Los bloqueos del formulario permanecen junto a los datos afectados; cerrar un aviso no soluciona el problema. Las pestañas inferiores muestran posiciones, órdenes pendientes, ejecuciones de entrada guardadas e historial de cierres, incluidos parciales. El área de posiciones se puede ampliar desde el borde inferior. Los separadores permiten ajustar anchos laterales, alturas individuales y espacio superior. La distribución se recuerda y se puede restablecer desde la barra de saldo.</Typography>
  </Paper>;
}


