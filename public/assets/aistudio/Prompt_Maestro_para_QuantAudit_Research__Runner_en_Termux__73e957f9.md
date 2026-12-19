Trabaja sobre el proyecto actual **QuantAudit Research** (del cual ya conoces el código, rutas, estado y componentes) y toma como referencia de lógica base el archivo `bot_matriz_v5_live.py` (sin romper ni reescribir lo que ya funciona en la app, respetando el estilo visual oscuro, la tipografía y el footer discreto existente).

Objetivo: construir un **módulo de bot de trading editable, auditable y conectable a la app** para pruebas en Demo/Testnet y posterior habilitación controlada en Live, asumiendo una restricción explícita de arquitectura: **el bot solo puede ejecutarse en Termux (Android)** como proceso trabajador persistente; la app web actúa como editor de estrategias, generador/exportador de configuración y consola de monitoreo/control remoto (no ejecuta el bucle 24/7 dentro del navegador).

### 1. Reglas de preservación sobre QuantAudit Research
- No rompas rutas, componentes ni flujos existentes (`Resumen`, `Ranking`, `Fichas`, `Laboratorio`, `Workspace`, `Alertas`, `Datos`, `Python`, `Lanzar Backtest`, ni la exportación de informes `MD`/`JSON`).
- Integra la edición del bot dentro de las vistas/secciones ya existentes de la app manteniendo la coherencia responsive en escritorio y móvil.
- Reutiliza o adapta los contratos existentes si ya hay convenciones de bitácora, estado o add-ons en el repo, sin duplicar sistemas incompatibles.

### 2. Restricción de ejecución: Termux como único runner del bot
- Deja explícito en la UI y documentación que el bucle 24/7 de trading **solo corre en Termux**.
- Desde la app web, el usuario debe poder:
  1. Editar indicadores, pesos, filtros, temporalidad, símbolos, riesgo y modo (`PAPER_SIGNAL`, `BINANCE_DEMO_TESTNET`, `BINANCE_LIVE` bloqueado por defecto).
  2. Exportar/descargar `strategy_config.json` (o copiarlo) para colocarlo en Termux.
  3. Opcionalmente, conectarse a un puente ligero/API expuesta desde Termux (si el usuario decide habilitarlo) para ver estado, logs y *kill-switch*; si no hay puente activo, mantener modo *offline/export-import* funcional.

### 3. Base técnica a depurar desde `bot_matriz_v5_live.py`
Usa `bot_matriz_v5_live.py` como esqueleto funcional y corrige estos puntos reales:
- **Causalidad estricta (vela cerrada):** evaluar indicadores y confluencias sobre la última vela cerrada (`iloc[-2]` / corte por timestamp), nunca sobre la vela abierta.
- **Seguimiento consistente:** usar el `timeframe` de la configuración activa (no `15m` fijo), ampliar ventana histórica para trades abiertos y conservar precisión numérica según el activo.
- **Coherencia matemática y alertas:** alinear el RRR mostrado en alertas con el `SL`/`TP` calculado, proteger divisiones por cero (ej. RSI sin pérdidas) y respetar `buffer_sl` por símbolo.
- **Credenciales y seguridad:** leer tokens/claves desde variables de entorno (`.env` en Termux), sin secretos en el código.
- **Configuración editable (`strategy_config.json`):** cargar parámetros en caliente o al reiniciar cada ciclo de forma segura, con validación de rangos y respaldo.

### 4. Entregables esperados de la IA de la app web
1. **Mapa de integración** sobre los archivos actuales de QuantAudit Research.
2. **Esquema JSON editable** (con validación y ejemplo para `BTCUSDT` + un par volátil) compatible con el runner de Termux.
3. **UI integrada** para editar presets, descargar/copiar `strategy_config.json`, ver comandos de Termux y bloquear/activar modos con confirmación.
4. **Checklist corto de pruebas** (paridad de señales, reinicio en Termux, límites de riesgo y permisos de API).