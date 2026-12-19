from datetime import datetime, timezone
import csv
import hashlib
import hmac
import json
import logging
from logging.handlers import RotatingFileHandler
import os
import time
import pandas as pd
import requests

# ==========================================
# 1. RUTAS Y CONFIGURACIÓN EDITABLE (TERMUX)
# ==========================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.getenv("BOT_CONFIG_PATH", os.path.join(BASE_DIR, "strategy_config.json"))
CSV_BITACORA = os.getenv("BOT_CSV_PATH", os.path.join(BASE_DIR, "bitacora_matriz_v5_live.csv"))
LOG_PATH = os.getenv("BOT_LOG_PATH", os.path.join(BASE_DIR, "bot_v5_live.log"))

DEFAULT_CONFIG = {
    "mode": "PAPER_SIGNAL",  # PAPER_SIGNAL | BINANCE_DEMO_TESTNET | BINANCE_LIVE
    "allow_live_orders": False,
    "symbols": ["BTCUSDT"],
    "timeframe": "15m",
    "poll_seconds": 20,
    "prob_min": 70,
    "risk_per_trade_pct": 1.0,
    "max_daily_loss_pct": 3.0,
    "tracker_kline_limit": 200,
    "price_decimals": 4,
    "indicators": {
        "ema_fast": 20,
        "ema_slow": 200,
        "rsi_period": 14,
        "macd_fast": 12,
        "macd_slow": 26,
        "macd_signal": 9,
        "vol_lookback": 20,
        "vol_multiplier": 1.1,
        "atr_period": 14,
        "poc_bins": 25,
        "poc_lookback": 100,
    },
    "weights": {
        "pillar_ema_price": 20,
        "pillar_ema_trend": 20,
        "pillar_rsi": 20,
        "pillar_macd": 20,
        "pillar_volume": 20,
        "bonus_sweep": 15,
        "bonus_fvg": 10,
        "bonus_poc": 5,
    },
    "filters": {
        "range_lookback": 8,
        "range_atr_mult": 1.4,
        "sweep_lookback": 12,
        "poc_atr_mult": 0.8,
        "sl_atr_mult": 1.2,
        "tp_atr_mult": 1.5,
        "default_buffer_sl": 5.0,
        "symbol_buffers": {"BTC": 15.0},
    },
    "telegram": {
        "enabled": True,
        "send_startup": True,
        "send_updates": True,
    },
}

TELEGRAM_TOKEN = os.getenv("TELEGRAM_TOKEN", "")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")
BINANCE_API_KEY = os.getenv("BINANCE_API_KEY", "")
BINANCE_SECRET_KEY = os.getenv("BINANCE_SECRET_KEY", "")

ultimas_velas = {}
_last_config_mtime = None
_active_config = DEFAULT_CONFIG.copy()

logger = logging.getLogger("matriz_v5_termux")
logger.setLevel(logging.INFO)
logger.handlers.clear()
_formatter = logging.Formatter("[%(asctime)s] [%(levelname)s] %(message)s")
_file_handler = RotatingFileHandler(LOG_PATH, maxBytes=1_000_000, backupCount=3, encoding="utf-8")
_file_handler.setFormatter(_formatter)
_stream_handler = logging.StreamHandler()
_stream_handler.setFormatter(_formatter)
logger.addHandler(_file_handler)
logger.addHandler(_stream_handler)

session = requests.Session()


def cargar_configuracion() -> dict:
    global _last_config_mtime, _active_config
    if not os.path.isfile(CONFIG_PATH):
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(DEFAULT_CONFIG, f, indent=2, ensure_ascii=False)
        _active_config = json.loads(json.dumps(DEFAULT_CONFIG))
        _last_config_mtime = os.path.getmtime(CONFIG_PATH)
        return _active_config

    mtime = os.path.getmtime(CONFIG_PATH)
    if _last_config_mtime is None or mtime != _last_config_mtime:
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                loaded = json.load(f)
            merged = json.loads(json.dumps(DEFAULT_CONFIG))
            for k, v in loaded.items():
                if isinstance(v, dict) and isinstance(merged.get(k), dict):
                    merged[k].update(v)
                else:
                    merged[k] = v
            _active_config = merged
            _last_config_mtime = mtime
            logger.info(f"Configuración recargada desde {CONFIG_PATH} (modo={_active_config['mode']})")
        except Exception as e:
            logger.error(f"[ERROR CONFIG JSON]: {e} — manteniendo configuración previa.")
    return _active_config


def get_binance_base_url(cfg: dict) -> str:
    mode = cfg.get("mode", "PAPER_SIGNAL")
    if mode == "BINANCE_DEMO_TESTNET":
        return os.getenv("BINANCE_TESTNET_URL", "https://testnet.binancefuture.com")
    return os.getenv("BINANCE_FAPI_URL", "https://fapi.binance.com")


# ==========================================
# 2. TELEGRAM, BALANCE Y RIESGO
# ==========================================
def send_telegram_message(message: str, cfg: dict):
    tg_cfg = cfg.get("telegram", {})
    if not tg_cfg.get("enabled", True):
        return
    if not TELEGRAM_TOKEN or not TELEGRAM_CHAT_ID:
        return
    url = f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage"
    payload = {"chat_id": TELEGRAM_CHAT_ID, "text": message}
    try:
        session.post(url, json=payload, timeout=10)
    except Exception as e:
        logger.error(f"[ERROR Telegram]: {e}")


def obtener_balance_binance(cfg: dict) -> float:
    if not BINANCE_API_KEY or not BINANCE_SECRET_KEY:
        return 1000.0

    base_url = get_binance_base_url(cfg)
    url = f"{base_url}/fapi/v2/balance"
    timestamp = int(time.time() * 1000)
    query_string = f"timestamp={timestamp}"
    signature = hmac.new(
        BINANCE_SECRET_KEY.encode("utf-8"),
        query_string.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    headers = {"X-MBX-APIKEY": BINANCE_API_KEY}

    try:
        response = session.get(f"{url}?{query_string}&signature={signature}", headers=headers, timeout=8)
        data = response.json()
        if isinstance(data, list):
            for asset in data:
                if asset.get("asset") == "USDT":
                    return float(asset.get("balance", 1000.0))
    except Exception as e:
        logger.error(f"[ERROR BALANCE BINANCE]: {e}")
    return 1000.0


def calcular_tamano_posicion(balance: float, entrada: float, sl: float, risk_pct: float) -> float:
    riesgo_usd = balance * (risk_pct / 100.0)
    distancia_sl = abs(entrada - sl)
    if distancia_sl <= 0:
        return 0.0
    return riesgo_usd / distancia_sl


# ==========================================
# 3. REGISTRO Y SEGUIMIENTO CSV (TRACKER)
# ==========================================
def registrar_en_csv(symbol, signal_type, entrada, sl, tp, tamano, timestamp_vela, mode, decimals=4):
    file_exists = os.path.isfile(CSV_BITACORA)
    fmt = f"{{:.{int(decimals)}f}}"
    try:
        with open(CSV_BITACORA, mode="a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow([
                    "FechaHoraVela", "Activo", "Direccion", "PrecioEntrada",
                    "StopLoss", "TakeProfit", "TamanoLote", "Estado", "Modo",
                ])
            writer.writerow([
                str(timestamp_vela), symbol, signal_type,
                fmt.format(entrada), fmt.format(sl), fmt.format(tp),
                f"{tamano:.4f}", "Pendiente", mode,
            ])
    except Exception as e:
        logger.error(f"[ERROR CSV INSERT]: {e}")


def existe_trade_activo(symbol: str) -> bool:
    if not os.path.isfile(CSV_BITACORA):
        return False
    try:
        with open(CSV_BITACORA, mode="r", encoding="utf-8") as f:
            rows = list(csv.reader(f))
            for row in rows[1:]:
                if len(row) > 7 and row[1] == symbol:
                    estado = row[7]
                    if "Pérdida" not in estado and "Ganada" not in estado:
                        return True
    except Exception as e:
        logger.error(f"[ERROR CHECK TRADE ACTIVO]: {e}")
    return False


def actualizar_seguimiento_trades(cfg: dict):
    if not os.path.isfile(CSV_BITACORA):
        return
    try:
        with open(CSV_BITACORA, mode="r", encoding="utf-8") as f:
            rows = list(csv.reader(f))
        if len(rows) <= 1:
            return

        updated = False
        timeframe = cfg.get("timeframe", "15m")
        limit = int(cfg.get("tracker_kline_limit", 200))
        base_url = get_binance_base_url(cfg)

        for row in rows[1:]:
            while len(row) < 8:
                row.append("Pendiente")
            estado_anterior = row[7]
            if "Pérdida" in estado_anterior or "Ganada" in estado_anterior:
                continue

            dt_entrada = pd.to_datetime(row[0])
            symbol = row[1]
            direccion = row[2]
            entrada = float(row[3])
            sl = float(row[4])
            tp = float(row[5])

            try:
                url = f"{base_url}/fapi/v1/klines?symbol={symbol}&interval={timeframe}&limit={limit}"
                res = session.get(url, timeout=8).json()
                if not isinstance(res, list) or not res:
                    continue

                precio_actual = float(res[-1][4])
                highs, lows = [], []
                for k in res:
                    k_time = pd.to_datetime(k[0], unit="ms")
                    if k_time >= dt_entrada:
                        highs.append(float(k[2]))
                        lows.append(float(k[3]))
                if not highs or not lows:
                    continue

                max_high = max(highs)
                min_low = min(lows)
            except Exception as e:
                logger.error(f"[ERROR FETCH KLINES TRACKER]: {e}")
                continue

            nuevo_estado = estado_anterior
            if direccion == "LONG":
                if min_low <= sl:
                    nuevo_estado = "🔴 Pérdida (SL)"
                elif max_high >= tp:
                    nuevo_estado = "🟢 Ganada (TP)"
            elif direccion == "SHORT":
                if max_high >= sl:
                    nuevo_estado = "🔴 Pérdida (SL)"
                elif min_low <= tp:
                    nuevo_estado = "🟢 Ganada (TP)"

            if nuevo_estado != estado_anterior:
                row[7] = nuevo_estado
                updated = True
                if cfg.get("telegram", {}).get("send_updates", True):
                    send_telegram_message(
                        f"📊 GESTIÓN DE OPERACIÓN (MATRIZ V5)\n"
                        f"• Activo: {symbol} ({timeframe})\n"
                        f"• Dirección: {direccion}\n"
                        f"• Entrada: {entrada}\n"
                        f"• Precio Actual: {precio_actual}\n"
                        f"• Estado: {nuevo_estado}",
                        cfg,
                    )
                logger.info(f"Actualización trade {symbol}: {nuevo_estado}")

        if updated:
            with open(CSV_BITACORA, mode="w", newline="", encoding="utf-8") as f:
                csv.writer(f).writerows(rows)
    except Exception as e:
        logger.error(f"[ERROR TRADE TRACKER]: {e}")


# ==========================================
# 4. INDICADORES Y EVALUACIÓN (VELA CERRADA)
# ==========================================
def fetch_futures_data(symbol: str, interval: str, cfg: dict, limit: int = 250) -> pd.DataFrame:
    base_url = get_binance_base_url(cfg)
    url = f"{base_url}/fapi/v1/klines?symbol={symbol}&interval={interval}&limit={limit}"
    response = session.get(url, timeout=10)
    response.raise_for_status()
    data = response.json()
    df = pd.DataFrame(
        data,
        columns=[
            "timestamp", "open", "high", "low", "close", "volume",
            "close_time", "quote_asset_volume", "number_of_trades",
            "taker_buy_base_asset_volume", "taker_buy_quote_asset_volume", "ignore",
        ],
    )
    for col in ["open", "high", "low", "close", "volume"]:
        df[col] = df[col].astype(float)
    df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
    return df


def calcular_indicadores(df: pd.DataFrame, cfg: dict) -> pd.DataFrame:
    ind = cfg["indicators"]
    df = df.copy()
    df["EMA_FAST"] = df["close"].ewm(span=int(ind["ema_fast"]), adjust=False).mean()
    df["EMA_SLOW"] = df["close"].ewm(span=int(ind["ema_slow"]), adjust=False).mean()

    delta = df["close"].diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    alpha = 1.0 / int(ind["rsi_period"])
    avg_gain = gain.ewm(alpha=alpha, min_periods=int(ind["rsi_period"]), adjust=False).mean()
    avg_loss = loss.ewm(alpha=alpha, min_periods=int(ind["rsi_period"]), adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, pd.NA)
    df["RSI"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0)

    exp1 = df["close"].ewm(span=int(ind["macd_fast"]), adjust=False).mean()
    exp2 = df["close"].ewm(span=int(ind["macd_slow"]), adjust=False).mean()
    macd = exp1 - exp2
    signal = macd.ewm(span=int(ind["macd_signal"]), adjust=False).mean()
    df["MACD_Hist"] = macd - signal

    vol_lb = int(ind["vol_lookback"])
    df["vol_avg"] = df["volume"].rolling(window=vol_lb).mean()
    df["vol_high"] = df["volume"] >= (df["vol_avg"] * float(ind["vol_multiplier"]))

    high_low = df["high"] - df["low"]
    high_close = (df["high"] - df["close"].shift()).abs()
    low_close = (df["low"] - df["close"].shift()).abs()
    true_range = pd.concat([high_low, high_close, low_close], axis=1).max(axis=1)
    df["ATR"] = true_range.ewm(alpha=1.0 / int(ind["atr_period"]), min_periods=int(ind["atr_period"])).mean()
    return df


def calcular_poc(df_subset: pd.DataFrame, bins: int) -> float:
    min_price = df_subset["low"].min()
    max_price = df_subset["high"].max()
    if min_price == max_price:
        return float(df_subset["close"].iloc[-1])
    df_sub = df_subset.copy()
    df_sub["price_bin"], bin_edges = pd.cut(df_sub["close"], bins=bins, retbins=True, labels=False)
    vol_por_bin = df_sub.groupby("price_bin")["volume"].sum().reset_index()
    if vol_por_bin.empty:
        return float(df_subset["close"].iloc[-1])
    max_row = vol_por_bin.loc[vol_por_bin["volume"].idxmax()]
    bin_idx = int(max_row["price_bin"])
    return float((bin_edges[bin_idx] + bin_edges[bin_idx + 1]) / 2.0)


def evaluar_confluencias_cerrada(df: pd.DataFrame, symbol: str, cfg: dict):
    if len(df) < 25:
        return None, 0, 0, 0, 0.0

    # Evaluar estrictamente sobre la última vela cerrada (iloc[-2])
    closed = df.iloc[:-1]
    last = closed.iloc[-1]
    prev = closed.iloc[-2]
    prev2 = closed.iloc[-3]

    flt = cfg["filters"]
    w = cfg["weights"]
    ind = cfg["indicators"]

    r_lb = int(flt["range_lookback"])
    rango_lateral = closed["high"].iloc[-r_lb:].max() - closed["low"].iloc[-r_lb:].min()
    if pd.isna(last["ATR"]) or last["ATR"] <= 0 or rango_lateral < (float(flt["range_atr_mult"]) * last["ATR"]):
        return None, 0, 0, 0, 0.0

    bloquear_longs = (last["close"] < prev["close"]) and (prev["close"] < prev2["close"]) and (last["close"] < last["open"])
    bloquear_shorts = (last["close"] > prev["close"]) and (prev["close"] > prev2["close"]) and (last["close"] > last["open"])

    prob_long = 0
    prob_short = 0

    if not bloquear_longs:
        if last["close"] > last["EMA_FAST"]:
            prob_long += w["pillar_ema_price"]
        if last["EMA_FAST"] > last["EMA_SLOW"]:
            prob_long += w["pillar_ema_trend"]
        if last["RSI"] > 50:
            prob_long += w["pillar_rsi"]
        if last["MACD_Hist"] > 0:
            prob_long += w["pillar_macd"]
        if last["vol_high"]:
            prob_long += w["pillar_volume"]

    if not bloquear_shorts:
        if last["close"] < last["EMA_FAST"]:
            prob_short += w["pillar_ema_price"]
        if last["EMA_FAST"] < last["EMA_SLOW"]:
            prob_short += w["pillar_ema_trend"]
        if last["RSI"] < 50:
            prob_short += w["pillar_rsi"]
        if last["MACD_Hist"] < 0:
            prob_short += w["pillar_macd"]
        if last["vol_high"]:
            prob_short += w["pillar_volume"]

    sw_lb = int(flt["sweep_lookback"])
    recent_high = closed["high"].iloc[-sw_lb:-1].max()
    recent_low = closed["low"].iloc[-sw_lb:-1].min()
    if not bloquear_longs and (last["low"] < recent_low) and (last["close"] > recent_low):
        prob_long += w["bonus_sweep"]
    if not bloquear_shorts and (last["high"] > recent_high) and (last["close"] < recent_high):
        prob_short += w["bonus_sweep"]

    if not bloquear_longs and last["low"] > prev2["high"]:
        prob_long += w["bonus_fvg"]
    if not bloquear_shorts and last["high"] < prev2["low"]:
        prob_short += w["bonus_fvg"]

    poc = calcular_poc(closed.tail(int(ind["poc_lookback"])), int(ind["poc_bins"]))
    if abs(last["close"] - poc) <= (float(flt["poc_atr_mult"]) * last["ATR"]):
        if not bloquear_longs and last["close"] > prev["close"]:
            prob_long += w["bonus_poc"]
        elif not bloquear_shorts:
            prob_short += w["bonus_poc"]

    prob_long = max(0, min(prob_long, 100))
    prob_short = max(0, min(prob_short, 100))
    prob_min = int(cfg.get("prob_min", 70))

    entry = float(last["close"])
    atr = float(last["ATR"])
    buf_map = flt.get("symbol_buffers", {})
    buffer_sl = float(flt.get("default_buffer_sl", 5.0))
    for k, v in buf_map.items():
        if k in symbol:
            buffer_sl = float(v)
            break

    dist_sl = max(float(flt["sl_atr_mult"]) * atr, buffer_sl)
    dist_tp = float(flt["tp_atr_mult"]) * atr

    if prob_long >= prob_min and prob_long >= prob_short and not bloquear_longs:
        return "LONG", entry, entry - dist_sl, entry + dist_tp, prob_long / 100.0
    if prob_short >= prob_min and prob_short > prob_long and not bloquear_shorts:
        return "SHORT", entry, entry + dist_sl, entry - dist_tp, prob_short / 100.0
    return None, 0, 0, 0, 0.0


# ==========================================
# 5. BUCLE PRINCIPAL 24/7
# ==========================================
def main():
    cfg = cargar_configuracion()
    logger.info(f"Iniciando bot en modo={cfg['mode']} símbolos={cfg['symbols']} tf={cfg['timeframe']}")
    if cfg.get("telegram", {}).get("send_startup", True):
        send_telegram_message(
            f"🤖 Bot Matriz V5 (Termux) iniciado\nModo: {cfg['mode']} | TF: {cfg['timeframe']} | Activos: {', '.join(cfg['symbols'])}",
            cfg,
        )

    while True:
        try:
            cfg = cargar_configuracion()
            mode = cfg.get("mode", "PAPER_SIGNAL")
            if mode == "BINANCE_LIVE" and not cfg.get("allow_live_orders", False):
                logger.warning("Modo BINANCE_LIVE bloqueado por allow_live_orders=false. Cambiando a PAPER_SIGNAL.")
                mode = "PAPER_SIGNAL"

            actualizar_seguimiento_trades(cfg)
            balance = obtener_balance_binance(cfg)

            for symbol in cfg.get("symbols", ["BTCUSDT"]):
                df = fetch_futures_data(symbol, cfg.get("timeframe", "15m"), cfg)
                df = calcular_indicadores(df, cfg)
                vela_cerrada_ts = df["timestamp"].iloc[-2]

                if ultimas_velas.get(symbol) != vela_cerrada_ts:
                    signal_type, entrada, sl, tp, prob = evaluar_confluencias_cerrada(df, symbol, cfg)
                    if signal_type and not existe_trade_activo(symbol):
                        tamano = calcular_tamano_posicion(balance, entrada, sl, float(cfg.get("risk_per_trade_pct", 1.0)))
                        rrr_real = abs(tp - entrada) / max(abs(entrada - sl), 1e-9)
                        msg = (
                            f"🚀 SEÑAL MATRIZ V5 ({mode})\n"
                            f"• Activo: {symbol} ({cfg.get('timeframe')})\n"
                            f"• Dirección: {signal_type}\n"
                            f"• Confluencia: {prob*100:.0f}%\n"
                            f"• Entrada: {entrada}\n"
                            f"• SL: {sl} | TP: {tp} (RRR real 1:{rrr_real:.2f})\n"
                            f"• Lote sugerido: {tamano:.4f}"
                        )
                        send_telegram_message(msg, cfg)
                        registrar_en_csv(
                            symbol, signal_type, entrada, sl, tp, tamano,
                            vela_cerrada_ts, mode, decimals=int(cfg.get("price_decimals", 4)),
                        )
                        logger.info(f"Señal registrada {symbol} [{signal_type}] modo={mode}")
                    ultimas_velas[symbol] = vela_cerrada_ts
                time.sleep(2)
        except Exception as e:
            logger.error(f"[ERROR CICLO PRINCIPAL]: {e}")

        time.sleep(int(cfg.get("poll_seconds", 20)))


if __name__ == "__main__":
    main()