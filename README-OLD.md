# Trading Alerts

Una aplicación de escritorio para monitorear y recibir alertas de trading en tiempo real para futuros de criptomonedas en Binance.

## Características

- Monitoreo en tiempo real de precios de criptomonedas
- Alertas personalizables por porcentaje de cambio
- Visualización de distancia al máximo histórico (ATH)
- Monitoreo de volumen
- Interfaz minimalista y moderna
- Sonidos de alerta para tendencias alcistas y bajistas
- Configuración flexible de parámetros
- Historial de alertas

## Requisitos

- Node.js (v14 o superior)
- npm (v6 o superior)

## Instalación

1. Clona el repositorio:
```bash
git clone [URL_DEL_REPOSITORIO]
cd trading-alerts
```

2. Instala las dependencias:
```bash
npm install
cd src
npm install
```

3. Inicia la aplicación en modo desarrollo:
```bash
cd ..
npm run dev
```

## Uso

1. **Pantalla de Bienvenida**: Muestra una descripción general de la aplicación y sus características.

2. **Configuración**:
   - Porcentaje de cambio para alertas
   - Intervalo de tiempo para análisis
   - Volumen mínimo requerido
   - Selección de pares de trading

3. **Alertas**:
   - Muestra alertas en tiempo real
   - Indica tendencia (alcista/bajista)
   - Muestra precio actual, cambio porcentual, volumen y distancia al ATH
   - Reproduce sonidos de alerta

## Construcción

Para crear una versión ejecutable de la aplicación:

```bash
npm run build
npm run package
```

## Notas

- La aplicación utiliza la API pública de Binance
- No requiere autenticación para las funcionalidades básicas
- Las configuraciones se guardan localmente
- Los sonidos de alerta se pueden personalizar

## Licencia

ISC 