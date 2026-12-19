"""
AVISO LEGAL Y EXENCIÓN DE RESPONSABILIDAD — QuantAudit Research (Runner Termux)

1. Solo fines educativos, de investigación estadística y pruebas en entorno local.
   No constituye asesoría financiera, legal o fiscal ni recomendación de inversión.
2. El software se entrega "TAL CUAL" ("AS IS"), sin garantías de ningún tipo
   (ni de rentabilidad, precisión continua o idoneidad comercial).
3. El usuario ejecuta este script bajo su propia cuenta y riesgo en su dispositivo
   y asume plena responsabilidad por sus credenciales .env, permisos de API,
   cumplimiento de los términos de su exchange y leyes locales.
4. No afiliado, patrocinado ni respaldado por Binance, Telegram ni Termux.
"""
from datetime import datetime, timezone
import csv
import hashlib
import hmac
import json
import logging
from logging.handlers import RotatingFileHandler
import math
import os
import time
import numpy as np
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
    "symbols": ["BTCUSDT", "SOLUSDT"],
    "timeframe": "15m",
    "poll_seconds": 20,
    "prob_min": 70,
    "risk_per_trade_pct": 1.0,
    "max_daily_loss_pct": 3.0,
    "tracker_kline_limit": 200,
    "price_decimals": 4,
    "ensemble": {
        "engine_mode": "COMBINED_WEIGHTED",  # MATRIX_V5_ONLY | QUANTAUDIT_ONLY | COMBINED_WEIGHTED | COMBINED_FILTER | COMBINED_CONFIRM_ALL
        "matrix_v5_weight": 40,
        "min_consensus_score": 0.35,
        "min_votes_pct": 60,
        "exit_on_opposite_signal": True,
        "use_sl_tp_brackets": True,
    },
    "quantaudit_strategies": [
        {"id": "cta_multiscale", "enabled": True, "weight": 30, "param_scale": 1.0, "role": "signal"},
        {"id": "deepm_evar", "enabled": True, "weight": 30, "param_scale": 1.0, "role": "signal"},
    ],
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
        "symbol_buffers": {"BTC": 15.0, "SOL": 0.35},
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
_active_config = json.loads(json.dumps(DEFAULT_CONFIG))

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
            ens = merged.get("ensemble", {})
            logger.info(
                f"Configuración recargada desde {CONFIG_PATH} "
                f"(modo={merged['mode']}, motor={ens.get('engine_mode', 'MATRIX_V5_ONLY')})"
            )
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
def registrar_en_csv(symbol, signal_type, entrada, sl, tp, tamano, timestamp_vela, mode, engine_mode, decimals=4):
    file_exists = os.path.isfile(CSV_BITACORA)
    fmt = f"{{:.{int(decimals)}f}}"
    try:
        with open(CSV_BITACORA, mode="a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow([
                    "FechaHoraVela", "Activo", "Direccion", "PrecioEntrada",
                    "StopLoss", "TakeProfit", "TamanoLote", "Estado", "Modo", "Motor",
                ])
            writer.writerow([
                str(timestamp_vela), symbol, signal_type,
                fmt.format(entrada), fmt.format(sl), fmt.format(tp),
                f"{tamano:.4f}", "Pendiente", mode, engine_mode,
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
                        f"📊 GESTIÓN DE OPERACIÓN (MATRIZ V5 / ENSEMBLE)\n"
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
# 4. DATOS, FUNDING E INDICADORES (VELA CERRADA)
# ==========================================
def fetch_futures_data(symbol: str, interval: str, cfg: dict, limit: int = 260) -> pd.DataFrame:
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
    for col in ["open", "high", "low", "close", "volume", "taker_buy_base_asset_volume"]:
        df[col] = df[col].astype(float)
    df["timestamp"] = pd.to_datetime(df["timestamp"], unit="ms")
    return df


def fetch_latest_funding_rate(symbol: str, cfg: dict) -> float:
    try:
        base_url = get_binance_base_url(cfg)
        url = f"{base_url}/fapi/v1/fundingRate?symbol={symbol}&limit=5"
        res = session.get(url, timeout=6).json()
        if isinstance(res, list) and res:
            vals = [float(x.get("fundingRate", 0.0)) for x in res]
            return float(np.mean(vals))
    except Exception:
        pass
    return 0.0


def calcular_indicadores(df: pd.DataFrame, cfg: dict) -> pd.DataFrame:
    ind = cfg["indicators"]
    df = df.copy()
    df["EMA_FAST"] = df["close"].ewm(span=int(ind["ema_fast"]), adjust=False).mean()
    df["EMA_SLOW"] = df["close"].ewm(span=int(ind["ema_slow"]), adjust=False).mean()

    delta = df["close"].diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    alpha = 1.0 / max(2, int(ind["rsi_period"]))
    avg_gain = gain.ewm(alpha=alpha, min_periods=int(ind["rsi_period"]), adjust=False).mean()
    avg_loss = loss.ewm(alpha=alpha, min_periods=int(ind["rsi_period"]), adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    rsi = rsi.where(avg_loss > 1e-12, np.where(avg_gain > 1e-12, 100.0, 50.0))
    df["RSI"] = rsi.fillna(50.0)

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
    df["ATR"] = true_range.ewm(alpha=1.0 / max(2, int(ind["atr_period"])), min_periods=int(ind["atr_period"])).mean()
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


# ==========================================
# 5. ESTRATEGIAS QUANTAUDIT (13 CAUSALES)
# ==========================================
def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _ema_np(arr: np.ndarray, span: int) -> np.ndarray:
    return pd.Series(arr).ewm(span=max(1, span), adjust=False).mean().to_numpy()


def _qubo_gate(sig: np.ndarray, lam: float) -> np.ndarray:
    out = np.zeros_like(sig)
    prev = 0.0
    for i, a in enumerate(sig):
        if abs(a - prev) * abs(a) > lam or (abs(a) < 0.04 and abs(prev) > 0.1):
            prev = a
        out[i] = prev
    return out


def _compute_cta_series(close: np.ndarray, scale: float) -> np.ndarray:
    n = len(close)
    ret = np.zeros(n)
    ret[1:] = np.log(np.maximum(close[1:], 1e-12) / np.maximum(close[:-1], 1e-12))
    vol_sd = pd.Series(ret).rolling(max(8, round(36 * scale))).std().fillna(0.015).to_numpy()
    vol_sd = np.where(vol_sd > 1e-6, vol_sd, 0.015)
    ef = _ema_np(close, max(4, round(16 * scale)))
    em = _ema_np(close, max(10, round(48 * scale)))
    es = _ema_np(close, max(20, round(128 * scale)))
    c_safe = np.maximum(close, 1e-12)
    t1 = np.tanh((close - ef) / (2.0 * c_safe * vol_sd))
    t2 = np.tanh((ef - em) / (2.5 * c_safe * vol_sd))
    t3 = np.tanh((em - es) / (3.0 * c_safe * vol_sd))
    return 0.25 * t1 + 0.35 * t2 + 0.40 * t3


def _compute_deepm_series(close: np.ndarray, scale: float) -> np.ndarray:
    n = len(close)
    ret = np.zeros(n)
    ret[1:] = np.log(np.maximum(close[1:], 1e-12) / np.maximum(close[:-1], 1e-12))
    vol_sd = pd.Series(ret).rolling(max(8, round(36 * scale))).std().fillna(0.015).to_numpy()
    vol_sd = np.where(vol_sd > 1e-6, vol_sd, 0.015)
    s1 = _ema_np(ret, max(2, round(6 * scale))) / vol_sd
    s2 = _ema_np(ret, max(5, round(24 * scale))) / vol_sd
    s3 = _ema_np(ret, max(10, round(72 * scale))) / vol_sd
    sieve = np.tanh(0.45 * s1 + 0.35 * s2 + 0.20 * s3)
    tail = np.exp(np.clip(-ret / vol_sd, -3.0, 4.0))
    evar = _ema_np(tail, 24)
    damp = 1.0 / (1.0 + 0.05 * evar)
    return sieve * np.maximum(0.15, damp)


def _compute_vpin_last(close: np.ndarray, vol: np.ndarray, win: int = 50) -> float:
    n = len(close)
    if n < win + 2:
        return 0.4
    ret = np.zeros(n)
    ret[1:] = np.log(np.maximum(close[1:], 1e-12) / np.maximum(close[:-1], 1e-12))
    sig = pd.Series(ret).rolling(win).std().fillna(0.015).to_numpy()
    num = 0.0
    den = 0.0
    for i in range(n - win, n):
        z = ret[i] / max(sig[i], 1e-6)
        p = _norm_cdf(z)
        num += abs(vol[i] * (2.0 * p - 1.0))
        den += vol[i]
    return num / max(den, 1e-12)


def _compute_tda_stress_last(close: np.ndarray, win: int = 32) -> float:
    n = len(close)
    if n < win + 10:
        return 0.4
    ret = np.zeros(n)
    ret[1:] = np.log(np.maximum(close[1:], 1e-12) / np.maximum(close[:-1], 1e-12))
    seg = ret[-win:]
    std_s = max(float(np.std(seg)), 1e-6)
    energy = float(np.mean(np.abs(np.diff(seg)))) / std_s
    return float(1.0 / (1.0 + math.exp(-(energy - 1.0) * 3.0)))


def evaluar_estrategia_quantaudit(strategy_id: str, closed: pd.DataFrame, param_scale: float, funding_rate: float) -> float:
    """Retorna peso direccional causal en [-1.0, +1.0] usando únicamente velas cerradas."""
    if len(closed) < 40:
        return 0.0
    close = closed["close"].to_numpy(dtype=float)
    high = closed["high"].to_numpy(dtype=float)
    low = closed["low"].to_numpy(dtype=float)
    vol = closed["volume"].to_numpy(dtype=float)
    taker_buy = closed["taker_buy_base_asset_volume"].to_numpy(dtype=float) if "taker_buy_base_asset_volume" in closed else vol * 0.5
    scale = max(0.5, min(2.0, float(param_scale)))
    n = len(close)

    ret = np.zeros(n)
    ret[1:] = np.log(np.maximum(close[1:], 1e-12) / np.maximum(close[:-1], 1e-12))
    vol_sd = pd.Series(ret).rolling(36).std().fillna(0.015).to_numpy()
    vol_sd = np.where(vol_sd > 1e-6, vol_sd, 0.015)

    if strategy_id == "cta_multiscale":
        return float(_compute_cta_series(close, scale)[-1])

    if strategy_id == "deepm_evar":
        return float(_compute_deepm_series(close, scale)[-1])

    if strategy_id == "qubo_qaoa_rebalance":
        comb = 0.5 * _compute_cta_series(close, scale) + 0.5 * _compute_deepm_series(close, scale)
        return float(_qubo_gate(comb, 0.24 * scale)[-1])

    if strategy_id == "mamba_kronos_ssm":
        vol_ema = _ema_np(vol, 24)
        h = 0.0
        for i in range(1, n):
            rel_vol = max(0.2, min(4.0, vol[i] / max(vol_ema[i], 1e-12)))
            dt = max(0.015, min(0.35, (0.045 / scale) * rel_vol))
            h = math.exp(-dt) * h + dt * (ret[i] / vol_sd[i])
        return float(math.tanh(h * 1.4))

    if strategy_id == "obi_microstructure":
        rng = np.maximum(high - low, 1e-12)
        imbal = 0.5 * ((2.0 * close - high - low) / rng) + 0.5 * ((2.0 * taker_buy - vol) / np.maximum(vol, 1e-12))
        sm = _ema_np(imbal, max(3, round(12 * scale)))
        sd = pd.Series(sm).rolling(36).std().fillna(0.1).to_numpy()
        return float(math.tanh(0.75 * sm[-1] / max(sd[-1], 1e-6)))

    if strategy_id in ("ofi_stochlob", "ofi_vpin_modulated"):
        rng_ratio = np.maximum((high - low) / np.maximum(close, 1e-12), 1e-5)
        flow = ((2.0 * taker_buy - vol) / np.maximum(vol, 1e-12)) / np.sqrt(rng_ratio)
        l1 = flow
        l3 = pd.Series(flow).rolling(3).mean().fillna(0.0).to_numpy()
        l8 = pd.Series(flow).rolling(8).mean().fillna(0.0).to_numpy()
        ofi = 0.55 * l1 + 0.30 * l3 + 0.15 * l8
        sd = pd.Series(ofi).rolling(48).std().fillna(1.0).to_numpy()
        ofi_sig = np.tanh(0.6 * ofi / np.maximum(sd, 1e-6))
        if strategy_id == "ofi_vpin_modulated":
            vpin = _compute_vpin_last(close, vol, 50)
            mod = 0.15 if vpin > 0.65 else (1.0 - 0.5 * vpin)
            return float(_qubo_gate(ofi_sig * mod, 0.14)[-1])
        return float(ofi_sig[-1])

    if strategy_id == "vpin_toxicity":
        vpin = _compute_vpin_last(close, vol, 50)
        if vpin > 0.68:
            return float(-0.5 * np.sign(ret[-1]))
        return float(np.sign(np.mean(ret[-12:])) * max(0.1, 1.0 - vpin))

    if strategy_id == "cvd_spot_perp":
        delta_norm = (2.0 * taker_buy - vol) / np.maximum(vol, 1e-12)
        ema_fast = _ema_np(delta_norm, max(6, round(18 * scale)))
        ema_slow = _ema_np(delta_norm, max(12, round(36 * scale)))
        s = ema_fast - 0.7 * ema_slow
        sd = pd.Series(s).rolling(48).std().fillna(0.1).to_numpy()
        return float(math.tanh(s[-1] / max(sd[-1], 1e-6)))

    if strategy_id == "funding_carry":
        ann_funding = funding_rate * 3.0 * 365.0
        if ann_funding > 0.06:
            return float(min(1.0, ann_funding / 0.30))
        return 0.0

    if strategy_id == "carry_tda_hybrid":
        ann_funding = funding_rate * 3.0 * 365.0
        stress = _compute_tda_stress_last(close, 32)
        if ann_funding > 0.06 and stress < 0.70:
            return float(min(1.0, ann_funding / 0.30))
        return 0.0

    if strategy_id == "kurtosis_findpo":
        seg = pd.Series(ret[-48:])
        skew = float(seg.skew()) if len(seg) > 10 else 0.0
        kurt = float(seg.kurt()) + 3.0 if len(seg) > 10 else 3.0
        ema_r = _ema_np(ret, 24)[-1]
        raw = math.tanh(40.0 * ema_r + 0.35 * skew)
        return float(raw * (0.2 if kurt > 6.5 else 1.0))

    if strategy_id == "tda_persistent_homology":
        stress = _compute_tda_stress_last(close, 32)
        ema_r = _ema_np(ret, 16)[-1]
        if stress < 0.72:
            return float(np.sign(ema_r) * (1.0 - 0.5 * stress))
        return float(-0.35 * math.tanh(15.0 * ret[-1]))

    return 0.0


# ==========================================
# 6. EVALUACIÓN MATRIZ V5 + ENSAMBLE CAUSAL
# ==========================================
def evaluar_matriz_v5_cerrada(closed: pd.DataFrame, cfg: dict):
    last = closed.iloc[-1]
    prev = closed.iloc[-2]
    prev2 = closed.iloc[-3]

    flt = cfg["filters"]
    w = cfg["weights"]
    ind = cfg["indicators"]

    r_lb = int(flt["range_lookback"])
    rango_lateral = closed["high"].iloc[-r_lb:].max() - closed["low"].iloc[-r_lb:].min()
    if pd.isna(last["ATR"]) or last["ATR"] <= 0 or rango_lateral < (float(flt["range_atr_mult"]) * last["ATR"]):
        return 0, 0.0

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

    if prob_long >= prob_min and prob_long >= prob_short and not bloquear_longs:
        return 1, prob_long / 100.0
    if prob_short >= prob_min and prob_short > prob_long and not bloquear_shorts:
        return -1, prob_short / 100.0
    return 0, max(prob_long, prob_short) / 100.0


def evaluar_confluencias_cerrada(df: pd.DataFrame, symbol: str, cfg: dict):
    if len(df) < 35:
        return None, 0.0, 0.0, 0.0, 0.0, "Insuficientes velas"

    # Evaluar estrictamente sobre la última vela cerrada (iloc[-2])
    closed = df.iloc[:-1]
    last = closed.iloc[-1]
    if pd.isna(last["ATR"]) or last["ATR"] <= 0:
        return None, 0.0, 0.0, 0.0, 0.0, "ATR inválido"

    m_dir, m_prob = evaluar_matriz_v5_cerrada(closed, cfg)
    m_signed = m_dir * max(0.5, m_prob)

    ens = cfg.get("ensemble", {})
    engine_mode = ens.get("engine_mode", "MATRIX_V5_ONLY")
    matrix_weight = float(ens.get("matrix_v5_weight", 40))
    min_consensus = float(ens.get("min_consensus_score", 0.35))
    min_votes_pct = float(ens.get("min_votes_pct", 60)) / 100.0

    enabled_strats = [s for s in cfg.get("quantaudit_strategies", []) if s.get("enabled")]
    needs_funding = any(s.get("id") in ("funding_carry", "carry_tda_hybrid") for s in enabled_strats)
    funding_rate = fetch_latest_funding_rate(symbol, cfg) if needs_funding else 0.0

    votes_detail = [f"MatrizV5={'LONG' if m_dir > 0 else 'SHORT' if m_dir < 0 else 'FLAT'}({m_prob*100:.0f}%)"]
    strat_results = []
    for s in enabled_strats:
        sid = s.get("id", "")
        raw_w = evaluar_estrategia_quantaudit(sid, closed, float(s.get("param_scale", 1.0)), funding_rate)
        role = s.get("role", "signal")
        wt = max(0.0, float(s.get("weight", 20)))
        strat_results.append((sid, role, wt, raw_w))
        v_lbl = "LONG" if raw_w > 0.05 else "SHORT" if raw_w < -0.05 else "FLAT"
        votes_detail.append(f"{sid}={v_lbl}({raw_w:+.2f})")

    final_dir = 0
    score = m_signed

    if engine_mode == "MATRIX_V5_ONLY":
        final_dir = m_dir
        score = m_signed
    elif engine_mode == "QUANTAUDIT_ONLY":
        sig_items = [x for x in strat_results if x[1] == "signal"] or strat_results
        den = sum(x[2] for x in sig_items)
        score = sum(x[3] * x[2] for x in sig_items) / den if den > 0 else 0.0
        final_dir = 1 if score >= min_consensus else -1 if score <= -min_consensus else 0
        if final_dir != 0:
            for _, role, _, rw in strat_results:
                if role == "filter" and ((final_dir == 1 and rw < -0.1) or (final_dir == -1 and rw > 0.1)):
                    final_dir = 0
                    break
    elif engine_mode == "COMBINED_WEIGHTED":
        num = m_signed * matrix_weight
        den = matrix_weight
        for _, role, wt, rw in strat_results:
            if role == "signal":
                num += rw * wt
                den += wt
        score = num / den if den > 0 else 0.0
        final_dir = 1 if score >= min_consensus else -1 if score <= -min_consensus else 0
        if final_dir != 0:
            for _, role, _, rw in strat_results:
                if role == "filter" and ((final_dir == 1 and rw < -0.1) or (final_dir == -1 and rw > 0.1)):
                    final_dir = 0
                    break
    elif engine_mode == "COMBINED_FILTER":
        if m_dir != 0 and strat_results:
            agree = sum(1 for _, _, _, rw in strat_results if (m_dir == 1 and rw >= 0.05) or (m_dir == -1 and rw <= -0.05))
            ratio = agree / len(strat_results)
            score = m_dir * ratio
            final_dir = m_dir if ratio >= min_votes_pct else 0
        else:
            final_dir = m_dir
            score = m_signed
    elif engine_mode == "COMBINED_CONFIRM_ALL":
        if m_dir != 0 and strat_results:
            all_ok = all((rw > 0.05 if m_dir == 1 else rw < -0.05) for _, _, _, rw in strat_results)
            score = float(m_dir) if all_ok else 0.0
            final_dir = m_dir if all_ok else 0
        else:
            final_dir = 0
            score = 0.0

    flt = cfg["filters"]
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
    summary = " | ".join(votes_detail)

    if final_dir == 1:
        return "LONG", entry, entry - dist_sl, entry + dist_tp, abs(score), summary
    if final_dir == -1:
        return "SHORT", entry, entry + dist_sl, entry - dist_tp, abs(score), summary
    return None, 0.0, 0.0, 0.0, abs(score), summary


# ==========================================
# 7. BUCLE PRINCIPAL 24/7
# ==========================================
def main():
    cfg = cargar_configuracion()
    ens_mode = cfg.get("ensemble", {}).get("engine_mode", "MATRIX_V5_ONLY")
    logger.info(f"Iniciando bot en modo={cfg['mode']} motor={ens_mode} símbolos={cfg['symbols']} tf={cfg['timeframe']}")
    if cfg.get("telegram", {}).get("send_startup", True):
        send_telegram_message(
            f"🤖 Bot Matriz V5 + QuantAudit (Termux) iniciado\n"
            f"Modo: {cfg['mode']} | Motor: {ens_mode} | TF: {cfg['timeframe']}\n"
            f"Activos: {', '.join(cfg['symbols'])}",
            cfg,
        )

    while True:
        try:
            cfg = cargar_configuracion()
            mode = cfg.get("mode", "PAPER_SIGNAL")
            ens_mode = cfg.get("ensemble", {}).get("engine_mode", "MATRIX_V5_ONLY")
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
                    signal_type, entrada, sl, tp, conf_score, votes_summary = evaluar_confluencias_cerrada(df, symbol, cfg)
                    if signal_type and not existe_trade_activo(symbol):
                        tamano = calcular_tamano_posicion(balance, entrada, sl, float(cfg.get("risk_per_trade_pct", 1.0)))
                        rrr_real = abs(tp - entrada) / max(abs(entrada - sl), 1e-9)
                        msg = (
                            f"🚀 SEÑAL {ens_mode} ({mode})\n"
                            f"• Activo: {symbol} ({cfg.get('timeframe')})\n"
                            f"• Dirección: {signal_type} | Score: {conf_score:.2f}\n"
                            f"• Entrada: {entrada}\n"
                            f"• SL: {sl} | TP: {tp} (RRR real 1:{rrr_real:.2f})\n"
                            f"• Lote sugerido: {tamano:.4f}\n"
                            f"• Votos: {votes_summary}"
                        )
                        send_telegram_message(msg, cfg)
                        registrar_en_csv(
                            symbol, signal_type, entrada, sl, tp, tamano,
                            vela_cerrada_ts, mode, ens_mode, decimals=int(cfg.get("price_decimals", 4)),
                        )
                        logger.info(f"Señal registrada {symbol} [{signal_type}] motor={ens_mode} votos={votes_summary}")
                    else:
                        logger.info(f"Sin entrada {symbol} [{ens_mode}] votos={votes_summary}")
                    ultimas_velas[symbol] = vela_cerrada_ts
                time.sleep(2)
        except Exception as e:
            logger.error(f"[ERROR CICLO PRINCIPAL]: {e}")

        time.sleep(int(cfg.get("poll_seconds", 20)))


if __name__ == "__main__":
    main()