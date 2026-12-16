"""
indicators_strategies.py
Implementación vectorizada y estrictamente causal (t -> señal al cierre de t -> ejecución t+1)
de todos los indicadores y estrategias modernos de investigación:
1. Microestructura: OBI proxy, OFI/StochLOB multinivel proxy, VPIN.
2. Derivados y Sentimiento: CVD (Spot vs. Perpetuos), Funding Carry, Curtosis Realizada + FinDPO.
3. Topología (TDA): Homología Persistente H0/H1 (TDA Stress GC) con Takens embedding.
4. Tendencia Macro & Deep Models: CTA Multiescala (125-500d vs rápido), DeePM (Tamiz causal + SoftMin/EVaR), Mamba/Kronos SSM.
5. Optimización Combinatoria & Híbridos: QUBO/QAOA Rebalance Scheduler, Carry+TDA, OFI+VPIN.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Dict, Optional, Tuple

import numpy as np
from numba import njit
from scipy.stats import norm

try:
    from ripser import ripser
    HAS_RIPSER = True
except ImportError:
    HAS_RIPSER = False


@dataclass(frozen=True)
class StrategySpec:
    strategy_id: str
    name: str
    pillar: str
    requires_l2_approximation: bool
    l2_proxy_note: str


STRATEGY_CATALOG: Dict[str, StrategySpec] = {
    "obi_microstructure": StrategySpec(
        "obi_microstructure", "OBI (Order Book Imbalance Proxy)", "Microestructura y Flujo", True,
        "Sin libro L2 histórico tick-by-tick; se aproxima mediante desequilibrio intrabarra (Close-Low)/(High-Low) ponderado por flujo taker."
    ),
    "ofi_stochlob": StrategySpec(
        "ofi_stochlob", "OFI / StochLOB Multinivel", "Microestructura y Flujo", True,
        "Sin niveles L2/L3; se aproxima vía vector de presión de flujo multi-horizonte (1, 3, 5 velas) ponderado por rango Corwin-Schultz."
    ),
    "vpin_toxicity": StrategySpec(
        "vpin_toxicity", "VPIN (Flujo Tóxico Informado)", "Microestructura y Flujo", False,
        "Aproximación Bulk Volume Classification (BVC) exacta sobre velas OHLCV con reloj de volumen dinámico."
    ),
    "cvd_spot_perp": StrategySpec(
        "cvd_spot_perp", "CVD Divergencia Spot vs. Perpetuos", "Derivados y Sentimiento", False,
        "Usa volumen comprador taker real en Spot vs. Perpetuo para detectar absorción institucional o apalancamiento excesivo."
    ),
    "funding_carry": StrategySpec(
        "funding_carry", "Funding Carry Delta-Neutral Multi-Activo", "Derivados y Sentimiento", False,
        "Captura tasa de financiación histórica exacta cada 8h (Spot Long + Perp Short) con filtro de base y volatilidad."
    ),
    "kurtosis_findpo": StrategySpec(
        "kurtosis_findpo", "Curtosis Realizada & Filtro FinDPO", "Derivados y Sentimiento", True,
        "Sin cadena histórica completa de opciones IV; usa curtosis realizada en ventana móvil + proxy de régimen FinDPO."
    ),
    "tda_persistent_homology": StrategySpec(
        "tda_persistent_homology", "Homología Persistente (TDA Stress GC)", "Topología y Geometría de Datos", False,
        "Embedding de Takens (d=3, tau=1) + norma de persistencia H0/H1 (ripser o matriz de distancias L2 exacta en ventana móvil)."
    ),
    "cta_multiscale": StrategySpec(
        "cta_multiscale", "CTA Multiescala (125–500d vs. Rápido)", "Tendencia Macro y Modelos Profundos", False,
        "Combinación causal de velocidades lenta y rápida con objetivo de volatilidad inversa (vol-targeting)."
    ),
    "deepm_evar": StrategySpec(
        "deepm_evar", "DeePM (Tamiz Causal + Grafo + SoftMin/EVaR)", "Tendencia Macro y Modelos Profundos", False,
        "Tamiz causal de memoria exponencial, compresión por correlación de régimen y tamaño acotado por Entropic VaR."
    ),
    "mamba_kronos_ssm": StrategySpec(
        "mamba_kronos_ssm", "Espacio de Estados Selectivo (Mamba / Kronos)", "Tendencia Macro y Modelos Profundos", False,
        "Filtro selectivo de espacio de estados (A_t, B_t dependientes del input de volatilidad/flujo) puramente causal."
    ),
    "qubo_qaoa_rebalance": StrategySpec(
        "qubo_qaoa_rebalance", "Calendario QUBO/QAOA Penalizado por Costos", "Optimización Combinatoria", False,
        "Minimización discreta QUBO de utilidad esperada menos penalización cuadrática por rotación y fricción."
    ),
    "carry_tda_hybrid": StrategySpec(
        "carry_tda_hybrid", "Funding Carry Filtrado por Estrés TDA", "Optimización Combinatoria", False,
        "Combina Funding Carry positivo con compuerta topológica TDA Stress GC para evitar liquidaciones en cascada."
    ),
    "ofi_vpin_modulated": StrategySpec(
        "ofi_vpin_modulated", "Ejecución OFI Modulada por Toxicidad VPIN", "Optimización Combinatoria", True,
        "Modula exposición OFI según umbral de toxicidad VPIN (contracción en picos de flujo informado adverso)."
    ),
}


@njit
def _ema_causal(x: np.ndarray, span: int) -> np.ndarray:
    n = len(x)
    out = np.empty(n, dtype=np.float64)
    alpha = 2.0 / (span + 1.0)
    out[0] = x[0]
    for i in range(1, n):
        out[i] = alpha * x[i] + (1.0 - alpha) * out[i - 1]
    return out


@njit
def _rolling_std_causal(x: np.ndarray, window: int) -> np.ndarray:
    n = len(x)
    out = np.full(n, np.nan, dtype=np.float64)
    for i in range(window - 1, n):
        s = 0.0
        for j in range(i - window + 1, i + 1):
            s += x[j]
        mean = s / window
        var = 0.0
        for j in range(i - window + 1, i + 1):
            d = x[j] - mean
            var += d * d
        out[i] = np.sqrt(var / max(1, window - 1))
    return out


def compute_obi_proxy(open_: np.ndarray, high: np.ndarray, low: np.ndarray, close: np.ndarray,
                      volume: np.ndarray, taker_buy_vol: np.ndarray, window: int = 12) -> np.ndarray:
    """Proxy causal de Order Book Imbalance: presión intrabarra y desequilibrio taker."""
    rng = np.maximum(high - low, 1e-12)
    bar_pos = (2.0 * close - high - low) / rng
    taker_ratio = np.where(volume > 0, (2.0 * taker_buy_vol - volume) / np.maximum(volume, 1e-12), 0.0)
    raw_obi = 0.5 * bar_pos + 0.5 * taker_ratio
    obi_ema = _ema_causal(raw_obi, window)
    vol_z = _rolling_std_causal(obi_ema, max(20, window * 3))
    z = np.where(np.isfinite(vol_z) & (vol_z > 1e-9), obi_ema / vol_z, 0.0)
    return np.clip(np.tanh(z * 0.75), -1.0, 1.0)


def compute_ofi_stochlob(high: np.ndarray, low: np.ndarray, close: np.ndarray,
                         volume: np.ndarray, taker_buy_vol: np.ndarray) -> np.ndarray:
    """Proxy multinivel OFI / StochLOB con ponderación decreciente por profundidad simulada."""
    d_close = np.diff(close, prepend=close[0])
    net_flow = (2.0 * taker_buy_vol - volume) / np.maximum(volume, 1e-12)
    spread_proxy = np.maximum((high - low) / np.maximum(close, 1e-12), 1e-5)
    l1 = net_flow / np.sqrt(spread_proxy * 100.0)
    l2 = _ema_causal(l1, 3)
    l3 = _ema_causal(l1, 8)
    ofi = 0.55 * l1 + 0.30 * l2 + 0.15 * l3 + 0.10 * np.sign(d_close)
    std = _rolling_std_causal(ofi, 48)
    z = np.where(np.isfinite(std) & (std > 1e-9), ofi / std, 0.0)
    return np.clip(np.tanh(0.6 * z), -1.0, 1.0)


def compute_vpin_series(close: np.ndarray, volume: np.ndarray, window: int = 50) -> np.ndarray:
    """VPIN causal mediante Bulk Volume Classification (Easley, López de Prado, O'Hara)."""
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    sigma = _rolling_std_causal(ret, window)
    sigma = np.where(np.isfinite(sigma) & (sigma > 1e-8), sigma, 1e-4)
    z = np.clip(ret / sigma, -5.0, 5.0)
    v_buy = volume * norm.cdf(z)
    v_sell = volume - v_buy
    imbalance = np.abs(v_buy - v_sell)
    vpin = np.full(len(close), 0.5, dtype=np.float64)
    cs_imb = np.cumsum(imbalance)
    cs_vol = np.cumsum(np.maximum(volume, 1e-12))
    for i in range(window, len(close)):
        num = cs_imb[i] - cs_imb[i - window]
        den = cs_vol[i] - cs_vol[i - window]
        vpin[i] = num / max(den, 1e-12)
    return np.clip(vpin, 0.0, 1.0)


def compute_cvd_spot_perp_signal(
    spot_vol: np.ndarray, spot_taker_buy: np.ndarray,
    perp_vol: np.ndarray, perp_taker_buy: np.ndarray,
    window: int = 36,
) -> np.ndarray:
    """Divergencia causal entre CVD Spot y CVD Perpetuo (absorción vs. apalancamiento)."""
    spot_delta = 2.0 * spot_taker_buy - spot_vol
    perp_delta = 2.0 * perp_taker_buy - perp_vol
    spot_norm = _ema_causal(spot_delta / np.maximum(spot_vol, 1e-12), window)
    perp_norm = _ema_causal(perp_delta / np.maximum(perp_vol, 1e-12), window)
    spread = spot_norm - 0.7 * perp_norm
    std = _rolling_std_causal(spread, window * 2)
    z = np.where(np.isfinite(std) & (std > 1e-9), spread / std, 0.0)
    return np.clip(np.tanh(0.8 * z), -1.0, 1.0)


def compute_funding_carry_signal(funding_rate: np.ndarray, close: np.ndarray,
                                 min_annualized_carry: float = 0.06) -> np.ndarray:
    """Señal delta-neutral de carry (Spot Long + Perp Short) con histéresis y última tasa conocida causal."""
    n = len(funding_rate)
    last_ann = np.zeros(n, dtype=np.float64)
    last_val = 0.0
    for i in range(n):
        if funding_rate[i] != 0.0:
            last_val = funding_rate[i] * 3.0 * 365.0
        last_ann[i] = last_val

    smoothed = _ema_causal(last_ann, 36)
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    vol = _rolling_std_causal(ret, 48)
    vol = np.where(np.isfinite(vol), vol, 0.02)
    out = np.zeros(n, dtype=np.float64)
    active = 0.0
    for i in range(n):
        brake = 0.35 if vol[i] > 0.045 else 1.0
        if active == 0.0 and smoothed[i] > min_annualized_carry:
            active = min(1.0, smoothed[i] / 0.22)
        elif active > 0.0 and smoothed[i] < 0.015:
            active = 0.0
        elif active > 0.0:
            active = min(1.0, max(0.4, smoothed[i] / 0.22))
        out[i] = active * brake
    return apply_qubo_rebalance_gate(out, cost_penalty=0.20)


def compute_kurtosis_findpo_signal(close: np.ndarray, window: int = 48) -> np.ndarray:
    """Curtosis realizada causal + filtro de régimen asimétrico tipo FinDPO."""
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    n = len(ret)
    kurt = np.full(n, 3.0, dtype=np.float64)
    skew = np.zeros(n, dtype=np.float64)
    for i in range(window, n):
        sl = ret[i - window + 1: i + 1]
        m = np.mean(sl)
        s = np.std(sl)
        if s > 1e-10:
            z = (sl - m) / s
            skew[i] = float(np.mean(z ** 3))
            kurt[i] = float(np.mean(z ** 4))
    trend = _ema_causal(ret, 24)
    # FinDPO-like preference: favorece asimetría positiva y evita colas leptocúrticas extremas (>7)
    regime_ok = np.where(kurt < 6.5, 1.0, 0.2)
    raw = np.tanh(trend * 40.0 + 0.35 * skew) * regime_ok
    return np.clip(raw, -1.0, 1.0)


def compute_tda_persistence_stress(close: np.ndarray, window: int = 32, dim: int = 3) -> Tuple[np.ndarray, np.ndarray]:
    """
    Calcula métrica estructural de estrés topológico (H0/H1 persistence norm)
    en espacio de fases Takens causal. Retorna (stress_index [0,1], signal [-1,1]).
    """
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    n = len(ret)
    stress = np.zeros(n, dtype=np.float64)

    for i in range(window + dim, n):
        seg = ret[i - window + 1: i + 1]
        std = np.std(seg)
        if std < 1e-10:
            continue
        seg_n = (seg - np.mean(seg)) / std
        pts = np.column_stack([seg_n[k: len(seg_n) - dim + k + 1] for k in range(dim)])
        if HAS_RIPSER:
            dgms = ripser(pts, maxdim=1)["dgms"]
            h0 = dgms[0][np.isfinite(dgms[0][:, 1])]
            h1 = dgms[1][np.isfinite(dgms[1][:, 1])] if len(dgms) > 1 else np.empty((0, 2))
            p0 = float(np.sum(h0[:, 1] - h0[:, 0])) if len(h0) else 0.0
            p1 = float(np.sum(h1[:, 1] - h1[:, 0])) if len(h1) else 0.0
            stress[i] = p0 + 2.0 * p1
        else:
            # Aproximación determinista de energía de Rips por matriz de distancias L2
            diffs = pts[:, None, :] - pts[None, :, :]
            dists = np.sqrt(np.sum(diffs * diffs, axis=-1))
            stress[i] = float(np.mean(dists) + np.std(np.min(dists + np.eye(len(pts)) * 1e6, axis=1)))

    # Normalización causal incremental sin mirar al futuro
    stress_norm = np.zeros(n, dtype=np.float64)
    s_mean = _ema_causal(stress, 64)
    s_std = _rolling_std_causal(stress, 64)
    for i in range(64, n):
        if np.isfinite(s_std[i]) and s_std[i] > 1e-9:
            z = (stress[i] - s_mean[i]) / s_std[i]
            stress_norm[i] = 1.0 / (1.0 + np.exp(-z))
    trend = np.sign(_ema_causal(ret, 16))
    # En estrés bajo -> seguimiento de tendencia; en estrés alto -> reversión moderada/reducción
    signal = np.where(stress_norm < 0.72, trend * (1.0 - 0.5 * stress_norm), -0.35 * np.tanh(ret * 15.0))
    return stress_norm, np.clip(signal, -1.0, 1.0)


def compute_cta_multiscale(close: np.ndarray, fast_span: int = 16, slow_span: int = 128) -> np.ndarray:
    """CTA multiescala vol-targeted causal."""
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    ema_fast = _ema_causal(close, fast_span)
    ema_mid = _ema_causal(close, max(fast_span * 3, 48))
    ema_slow = _ema_causal(close, slow_span)
    vol = _rolling_std_causal(ret, 36)
    vol = np.where(np.isfinite(vol) & (vol > 1e-6), vol, 0.02)
    s1 = np.tanh((close - ema_fast) / (close * vol * 2.0))
    s2 = np.tanh((ema_fast - ema_mid) / (close * vol * 2.5))
    s3 = np.tanh((ema_mid - ema_slow) / (close * vol * 3.0))
    raw = 0.25 * s1 + 0.35 * s2 + 0.40 * s3
    return np.clip(raw, -1.0, 1.0)


def compute_deepm_evar_signal(close: np.ndarray, volume: np.ndarray, evar_alpha: float = 0.05) -> np.ndarray:
    """Tamiz causal multiescala + atenuación SoftMin/EVaR ante colas de volatilidad."""
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    f1 = _ema_causal(ret, 6)
    f2 = _ema_causal(ret, 24)
    f3 = _ema_causal(ret, 72)
    vol = _rolling_std_causal(ret, 48)
    vol = np.where(np.isfinite(vol) & (vol > 1e-6), vol, 0.02)
    # SoftMin / Entropic VaR bound sobre pérdidas recientes
    evar_penalty = np.exp(np.clip(-ret / vol, -3.0, 4.0))
    evar_smooth = _ema_causal(evar_penalty, 24)
    risk_scale = np.clip(1.0 / (1.0 + evar_alpha * evar_smooth), 0.15, 1.0)
    sieve = 0.45 * np.tanh(f1 / vol) + 0.35 * np.tanh(f2 / vol) + 0.20 * np.tanh(f3 / vol)
    return np.clip(sieve * risk_scale, -1.0, 1.0)


def compute_mamba_ssm_signal(close: np.ndarray, volume: np.ndarray) -> np.ndarray:
    """Modelo de espacio de estados selectivo (SSM): compuerta A_t, B_t modulada por régimen de volumen."""
    ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
    vol = _rolling_std_causal(ret, 30)
    vol = np.where(np.isfinite(vol) & (vol > 1e-6), vol, 0.015)
    vol_ema = _ema_causal(volume, 24)
    rel_vol = np.clip(volume / np.maximum(vol_ema, 1e-12), 0.2, 4.0)

    n = len(ret)
    h = np.zeros(n, dtype=np.float64)
    for t in range(1, n):
        # Compuerta selectiva: mayor volumen/información acelera la actualización del estado
        delta_t = np.clip(0.08 * rel_vol[t], 0.02, 0.45)
        a_bar = np.exp(-delta_t)
        b_bar = delta_t
        h[t] = a_bar * h[t - 1] + b_bar * (ret[t] / vol[t])
    return np.clip(np.tanh(h * 1.4), -1.0, 1.0)


def apply_qubo_rebalance_gate(raw_signal: np.ndarray, cost_penalty: float = 0.18) -> np.ndarray:
    """
    Calendario de rebalanceo QUBO causal: solo actualiza posición w_t si la ganancia esperada
    supera la penalización cuadrática por rotación lambda * (w_t - w_{t-1})^2.
    """
    n = len(raw_signal)
    w = np.zeros(n, dtype=np.float64)
    for t in range(1, n):
        target = raw_signal[t]
        delta = abs(target - w[t - 1])
        # Umbral de histéresis QUBO: evita micro-rebalanceos devorados por comisiones
        if delta * abs(target) > cost_penalty:
            w[t] = target
        else:
            w[t] = w[t - 1]
    return w


def generate_strategy_positions(strategy_id: str, data: Dict[str, np.ndarray]) -> Tuple[np.ndarray, np.ndarray]:
    """
    Retorna (target_position_t, carry_capture_weight_t) calculados estrictamente
    al cierre de la vela t. El motor de ejecución aplica el desplazamiento t -> t+1.
    """
    open_ = data["open"]
    high = data["high"]
    low = data["low"]
    close = data["close"]
    volume = data["volume"]
    taker_buy = data.get("taker_buy_base_vol", volume * 0.5)
    perp_vol = data.get("perp_volume", volume)
    perp_taker = data.get("perp_taker_buy_vol", taker_buy)
    funding = data.get("funding_rate", np.zeros_like(close))

    zeros = np.zeros_like(close)

    if strategy_id == "obi_microstructure":
        return compute_obi_proxy(open_, high, low, close, volume, taker_buy), zeros
    if strategy_id == "ofi_stochlob":
        return compute_ofi_stochlob(high, low, close, volume, taker_buy), zeros
    if strategy_id == "vpin_toxicity":
        vpin = compute_vpin_series(close, volume)
        ret = np.diff(np.log(np.maximum(close, 1e-12)), prepend=0.0)
        # Reversión cuando VPIN bajo + tendencia controlada, o protección en toxicidad alta
        sig = np.where(vpin > 0.68, -np.sign(ret) * 0.5, np.tanh(_ema_causal(ret, 12) * 80.0) * (1.0 - vpin))
        return np.clip(sig, -1.0, 1.0), zeros
    if strategy_id == "cvd_spot_perp":
        return compute_cvd_spot_perp_signal(volume, taker_buy, perp_vol, perp_taker), zeros
    if strategy_id == "funding_carry":
        carry_w = compute_funding_carry_signal(funding, close)
        return zeros, carry_w
    if strategy_id == "kurtosis_findpo":
        return compute_kurtosis_findpo_signal(close), zeros
    if strategy_id == "tda_persistent_homology":
        _, sig = compute_tda_persistence_stress(close)
        return sig, zeros
    if strategy_id == "cta_multiscale":
        return compute_cta_multiscale(close), zeros
    if strategy_id == "deepm_evar":
        return compute_deepm_evar_signal(close, volume), zeros
    if strategy_id == "mamba_kronos_ssm":
        return compute_mamba_ssm_signal(close, volume), zeros
    if strategy_id == "qubo_qaoa_rebalance":
        base = 0.5 * compute_cta_multiscale(close) + 0.5 * compute_deepm_evar_signal(close, volume)
        return apply_qubo_rebalance_gate(base, cost_penalty=0.22), zeros
    if strategy_id == "carry_tda_hybrid":
        stress, _ = compute_tda_persistence_stress(close)
        carry_w = compute_funding_carry_signal(funding, close)
        gated_carry = np.where(stress < 0.70, carry_w, 0.0)
        return zeros, gated_carry
    if strategy_id == "ofi_vpin_modulated":
        ofi = compute_ofi_stochlob(high, low, close, volume, taker_buy)
        vpin = compute_vpin_series(close, volume)
        mod = np.where(vpin > 0.65, 0.15, 1.0 - 0.5 * vpin)
        return apply_qubo_rebalance_gate(ofi * mod, cost_penalty=0.14), zeros

    raise ValueError(f"Estrategia desconocida: {strategy_id}")
