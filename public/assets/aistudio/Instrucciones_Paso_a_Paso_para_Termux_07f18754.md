# Guía de ejecución en Termux (único runner del bot)

## 1. Preparar Termux
Abre Termux y ejecuta:

```bash
pkg update -y && pkg upgrade -y
pkg install -y python termux-api tmux nano
mkdir -p ~/bot_matriz_v5 && cd ~/bot_matriz_v5
```

## 2. Colocar el script y el JSON editable
Guarda el archivo descargado **`bot_matriz_v5_termux.py`** dentro de `~/bot_matriz_v5/`.

Crea tu archivo de configuración editable **`strategy_config.json`** (o pega el JSON exportado desde QuantAudit Research):

```bash
cat << 'EOF' > ~/bot_matriz_v5/strategy_config.json
{
  "mode": "PAPER_SIGNAL",
  "allow_live_orders": false,
  "symbols": ["BTCUSDT", "ETHUSDT"],
  "timeframe": "15m",
  "poll_seconds": 20,
  "prob_min": 70,
  "risk_per_trade_pct": 1.0,
  "max_daily_loss_pct": 3.0,
  "tracker_kline_limit": 200,
  "price_decimals": 4
}
EOF
```

## 3. Variables de entorno (`.env`)
Crea el archivo `.env` con tus credenciales (sin subirlo a ningún lado):

```bash
cat << 'EOF' > ~/bot_matriz_v5/.env
export TELEGRAM_TOKEN="TU_TOKEN_DE_TELEGRAM"
export TELEGRAM_CHAT_ID="TU_CHAT_ID"
export BINANCE_API_KEY="TU_API_KEY_DEMO_O_TESTNET"
export BINANCE_SECRET_KEY="TU_SECRET_KEY_DEMO_O_TESTNET"
EOF
```

## 4. Instalar dependencias Python
```bash
pip install --upgrade pip
pip install pandas requests
```

## 5. Ejecutar 24/7 con `tmux` y wake-lock
Activa el bloqueo de suspensión de Android y lanza el bot dentro de una sesión persistente:

```bash
termux-wake-lock
tmux new -s matriz_v5
cd ~/bot_matriz_v5 && set -a && source .env && set +a && python bot_matriz_v5_termux.py
```

- Para salir de la sesión sin detener el bot: presiona **`Ctrl + b`**, suelta y presiona **`d`**.
- Para volver a ver el bot: `tmux attach -t matriz_v5`.
- Para ver logs en vivo: `tail -f ~/bot_matriz_v5/bot_v5_live.log`.
- Para detener el bot: entra a la sesión y presiona **`Ctrl + c`**.

## 6. Editar estrategia en caliente
Cuando modifiques `strategy_config.json` (manualmente o pegando el JSON exportado desde la app web), el bot detecta el cambio de fecha de modificación y recarga los parámetros en el siguiente ciclo sin perder `ultimas_velas`.