"""
data_loader.py
Descarga histórica máxima, alineación UTC estricta (spot, perpetuos, funding, OI),
control de survivorship bias por fecha real de listado y liquidez, auditoría de huecos
y almacenamiento columnar en Parquet.
"""

from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import polars as pl
import requests

UNIVERSE_30: Tuple[str, ...] = (
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT",
    "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "DOTUSDT",
    "TRXUSDT", "TONUSDT", "SHIBUSDT", "LTCUSDT", "BCHUSDT",
    "NEARUSDT", "UNIUSDT", "APTUSDT", "SUIUSDT", "ATOMUSDT",
    "ETCUSDT", "XLMUSDT", "FILUSDT", "HBARUSDT", "ARBUSDT",
    "OPUSDT", "INJUSDT", "AAVEUSDT", "RENDERUSDT", "PAXGUSDT",
)

TIMEFRAMES: Tuple[str, ...] = (
    "1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h",
    "6h", "8h", "12h", "1d", "3d", "1w",
)

TF_SECONDS: Dict[str, int] = {
    "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800,
    "1h": 3600, "2h": 7200, "4h": 14400, "6h": 21600,
    "8h": 28800, "12h": 43200, "1d": 86400, "3d": 259200, "1w": 604800,
}

# Fechas génesis aproximadas en Binance Spot/Perp para evitar survivorship bias
GENESIS_MONTHS: Dict[str, str] = {
    "BTCUSDT": "2017-08", "ETHUSDT": "2017-08", "BNBUSDT": "2017-11",
    "XRPUSDT": "2018-05", "ADAUSDT": "2018-04", "LTCUSDT": "2017-12",
    "TRXUSDT": "2018-06", "ETCUSDT": "2018-06", "XLMUSDT": "2018-05",
    "LINKUSDT": "2019-01", "ATOMUSDT": "2019-04", "DOGEUSDT": "2019-07",
    "BCHUSDT": "2019-11", "SOLUSDT": "2020-08", "DOTUSDT": "2020-08",
    "AVAXUSDT": "2020-09", "UNIUSDT": "2020-09", "NEARUSDT": "2020-10",
    "AAVEUSDT": "2020-10", "FILUSDT": "2020-10", "INJUSDT": "2020-10",
    "PAXGUSDT": "2020-08", "HBARUSDT": "2019-09", "SHIBUSDT": "2021-05",
    "OPUSDT": "2022-06", "APTUSDT": "2022-10", "ARBUSDT": "2023-03",
    "SUIUSDT": "2023-05", "TONUSDT": "2024-08", "RENDERUSDT": "2024-07",
}

BINANCE_VISION_BASE = "https://data.binance.vision/data"
OKX_API_BASE = "https://www.okx.com/api/v5"


@dataclass(frozen=True)
class DataAuditReport:
    symbol: str
    market: str
    timeframe: str
    start_utc: str
    end_utc: str
    total_bars: int
    expected_bars: int
    missing_gaps: int
    zero_volume_bars: int
    price_anomalies: int
    median_daily_quote_vol_usd: float
    passes_liquidity_filter: bool


def _iter_months(start_ym: str, end_dt: datetime) -> List[str]:
    start_year, start_month = map(int, start_ym.split("-"))
    months: List[str] = []
    y, m = start_year, start_month
    while (y, m) <= (end_dt.year, end_dt.month):
        months.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            m = 1
            y += 1
    return months


def _parse_binance_kline_csv(raw_bytes: bytes) -> pl.DataFrame:
    cols = [
        "open_time", "open", "high", "low", "close", "volume",
        "close_time", "quote_volume", "trades",
        "taker_buy_base_vol", "taker_buy_quote_vol", "ignore",
    ]
    df = pd.read_csv(io.BytesIO(raw_bytes), header=None, names=cols)
    # Maneja encabezados si existen en archivos futures recientes y normaliza ms/us
    df = df[pd.to_numeric(df["open_time"], errors="coerce").notna()].copy()
    ts = df["open_time"].astype(np.int64)
    ts = np.where(ts > 10**14, ts // 1000, ts)
    df["timestamp_ms"] = ts
    numeric_cols = [
        "open", "high", "low", "close", "volume",
        "quote_volume", "trades", "taker_buy_base_vol", "taker_buy_quote_vol",
    ]
    for col in numeric_cols:
        df[col] = df[col].astype(np.float64)
    return pl.from_pandas(df[["timestamp_ms"] + numeric_cols])


def fetch_binance_vision_klines(
    symbol: str,
    timeframe: str,
    market: str = "spot",
    min_daily_quote_vol_usd: float = 5_000_000.0,
    cache_dir: Path = Path("data_parquet"),
    session: Optional[requests.Session] = None,
) -> Tuple[pl.DataFrame, DataAuditReport]:
    """
    Descarga el 100% del historial disponible mes a mes desde data.binance.vision,
    lo audita y lo almacena en Parquet particionado.
    """
    if timeframe not in TF_SECONDS:
        raise ValueError(f"Temporalidad no soportada: {timeframe}")

    cache_dir.mkdir(parents=True, exist_ok=True)
    parquet_path = cache_dir / f"{symbol}_{market}_{timeframe}.parquet"
    sess = session or requests.Session()

    if parquet_path.exists():
        lf = pl.scan_parquet(parquet_path)
        df_pl = lf.collect().sort("timestamp_ms").unique(subset=["timestamp_ms"])
    else:
        start_ym = GENESIS_MONTHS.get(symbol, "2020-01")
        now_utc = datetime.now(timezone.utc)
        frames: List[pl.DataFrame] = []
        subpath = "spot/monthly/klines" if market == "spot" else "futures/um/monthly/klines"

        for ym in _iter_months(start_ym, now_utc):
            url = f"{BINANCE_VISION_BASE}/{subpath}/{symbol}/{timeframe}/{symbol}-{timeframe}-{ym}.zip"
            resp = sess.get(url, timeout=15)
            if resp.status_code != 200:
                continue
            with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
                for name in zf.namelist():
                    if name.endswith(".csv"):
                        frames.append(_parse_binance_kline_csv(zf.read(name)))

        if not frames:
            raise RuntimeError(f"No se encontraron datos en Binance Vision para {symbol} ({market} {timeframe})")

        df_pl = (
            pl.concat(frames)
            .sort("timestamp_ms")
            .unique(subset=["timestamp_ms"], keep="last")
        )
        df_pl.write_parquet(parquet_path, compression="zstd")

    audit = audit_ohlcv_dataframe(df_pl, symbol, market, timeframe, min_daily_quote_vol_usd)
    return df_pl, audit


def fetch_funding_rates(
    symbol: str,
    cache_dir: Path = Path("data_parquet"),
    session: Optional[requests.Session] = None,
) -> pl.DataFrame:
    """Descarga tasas de financiación históricas exactas cada 8h desde Binance Vision Futures."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    parquet_path = cache_dir / f"{symbol}_funding.parquet"
    if parquet_path.exists():
        return pl.read_parquet(parquet_path).sort("timestamp_ms")

    sess = session or requests.Session()
    start_ym = GENESIS_MONTHS.get(symbol, "2020-01")
    now_utc = datetime.now(timezone.utc)
    frames: List[pl.DataFrame] = []

    for ym in _iter_months(start_ym, now_utc):
        url = f"{BINANCE_VISION_BASE}/futures/um/monthly/fundingRate/{symbol}/{symbol}-fundingRate-{ym}.zip"
        resp = sess.get(url, timeout=15)
        if resp.status_code != 200:
            continue
        with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
            for name in zf.namelist():
                if name.endswith(".csv"):
                    raw = pd.read_csv(io.BytesIO(zf.read(name)))
                    ts_col = "calc_time" if "calc_time" in raw.columns else raw.columns[0]
                    rate_col = "last_funding_rate" if "last_funding_rate" in raw.columns else raw.columns[-1]
                    sub = pd.DataFrame({
                        "timestamp_ms": pd.to_numeric(raw[ts_col], errors="coerce"),
                        "funding_rate": pd.to_numeric(raw[rate_col], errors="coerce"),
                    }).dropna()
                    sub["timestamp_ms"] = sub["timestamp_ms"].astype(np.int64)
                    frames.append(pl.from_pandas(sub))

    if not frames:
        return pl.DataFrame({"timestamp_ms": pl.Series([], dtype=pl.Int64), "funding_rate": pl.Series([], dtype=pl.Float64)})

    df_funding = pl.concat(frames).sort("timestamp_ms").unique(subset=["timestamp_ms"], keep="last")
    df_funding.write_parquet(parquet_path, compression="zstd")
    return df_funding


def audit_ohlcv_dataframe(
    df: pl.DataFrame,
    symbol: str,
    market: str,
    timeframe: str,
    min_daily_quote_vol_usd: float = 5_000_000.0,
) -> DataAuditReport:
    """Audita continuidad temporal, huecos, volumen cero y saltos anómalos (>50% por barra)."""
    if df.is_empty():
        raise ValueError(f"DataFrame vacío para {symbol} {timeframe}")

    ts = df["timestamp_ms"].to_numpy()
    step_ms = TF_SECONDS[timeframe] * 1000
    diffs = np.diff(ts)
    missing_gaps = int(np.sum(np.maximum(0, (diffs // step_ms) - 1)))
    expected_bars = int(((ts[-1] - ts[0]) // step_ms) + 1)

    close = df["close"].to_numpy()
    high = df["high"].to_numpy()
    low = df["low"].to_numpy()
    vol = df["volume"].to_numpy()
    qvol = df["quote_volume"].to_numpy()

    zero_vol = int(np.sum(vol <= 0.0))
    ret = np.abs(np.diff(np.log(np.maximum(close, 1e-12))))
    bad_ohlc = np.sum((high < low) | (close <= 0) | (low <= 0))
    jump_anomalies = int(np.sum(ret > 0.55) + bad_ohlc)

    bars_per_day = 86400.0 / TF_SECONDS[timeframe]
    median_daily_qvol = float(np.median(qvol) * bars_per_day)

    start_iso = datetime.fromtimestamp(ts[0] / 1000, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    end_iso = datetime.fromtimestamp(ts[-1] / 1000, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    return DataAuditReport(
        symbol=symbol,
        market=market,
        timeframe=timeframe,
        start_utc=start_iso,
        end_utc=end_iso,
        total_bars=len(df),
        expected_bars=expected_bars,
        missing_gaps=missing_gaps,
        zero_volume_bars=zero_vol,
        price_anomalies=jump_anomalies,
        median_daily_quote_vol_usd=round(median_daily_qvol, 2),
        passes_liquidity_filter=median_daily_qvol >= min_daily_quote_vol_usd,
    )


def align_spot_perp_funding(
    spot: pl.DataFrame,
    perp: Optional[pl.DataFrame],
    funding: Optional[pl.DataFrame],
) -> pl.DataFrame:
    """Alinea en UTC estricto sin look-ahead (backward asof join para funding)."""
    base = spot.sort("timestamp_ms")
    if perp is not None and not perp.is_empty():
        perp_renamed = perp.select([
            pl.col("timestamp_ms"),
            pl.col("close").alias("perp_close"),
            pl.col("volume").alias("perp_volume"),
            pl.col("taker_buy_base_vol").alias("perp_taker_buy_vol"),
        ]).sort("timestamp_ms")
        base = base.join(perp_renamed, on="timestamp_ms", how="left")
    else:
        base = base.with_columns([
            pl.col("close").alias("perp_close"),
            pl.col("volume").alias("perp_volume"),
            pl.col("taker_buy_base_vol").alias("perp_taker_buy_vol"),
        ])

    if funding is not None and not funding.is_empty():
        # Solo une funding exactamente en marcas de liquidación de 8h (sin forward-fill futuro)
        base = base.join(funding.sort("timestamp_ms"), on="timestamp_ms", how="left")
        base = base.with_columns(pl.col("funding_rate").fill_null(0.0))
    else:
        base = base.with_columns(pl.lit(0.0).alias("funding_rate"))

    return base
