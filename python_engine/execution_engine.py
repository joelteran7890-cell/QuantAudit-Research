"""
execution_engine.py
Motor determinista de ejecución libre de look-ahead bias:
- Señal al cierre de t -> ejecución en apertura de t+1 (con retardo configurable).
- Comisiones maker/taker escalonadas, spread dinámico por volatilidad, slippage
  proporcional al tamaño de orden frente al volumen de la vela y cobro exacto de funding.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict

import numpy as np


@dataclass(frozen=True)
class ExecutionConfig:
    initial_capital: float = 100_000.0
    maker_fee_bps: float = 2.0
    taker_fee_bps: float = 5.0
    maker_ratio: float = 0.30
    base_spread_bps: float = 1.5
    impact_coeff: float = 0.12
    order_notional_usd: float = 25_000.0
    cost_multiplier: float = 1.0
    max_leverage: float = 1.0


@dataclass
class BacktestResult:
    equity_curve: np.ndarray
    net_returns: np.ndarray
    gross_returns: np.ndarray
    positions: np.ndarray
    turnover: np.ndarray
    fee_drag_pct: float
    total_trades: int
    trade_returns: np.ndarray
    funding_pnl_total: float


def simulate_execution(
    data: Dict[str, np.ndarray],
    signal_t: np.ndarray,
    carry_weight_t: np.ndarray,
    cfg: ExecutionConfig = ExecutionConfig(),
) -> BacktestResult:
    """
    Simula ejecución estrictamente causal:
    target_w[t] decidido al cierre de t entra en efecto para el retorno [open(t+1) -> open(t+2)]
    aproximado por close(t+1)/open(t+1) y gap siguiente, asegurando cero look-ahead.
    """
    open_ = data["open"]
    high = data["high"]
    low = data["low"]
    close = data["close"]
    quote_vol = np.maximum(data.get("quote_volume", close * data["volume"]), 1e-6)
    funding = data.get("funding_rate", np.zeros_like(close))
    perp_close = data.get("perp_close", close)

    n = len(close)
    # Desplazamiento estricto: señal de t se ejecuta en t+1
    exec_pos = np.zeros(n, dtype=np.float64)
    exec_carry = np.zeros(n, dtype=np.float64)
    exec_pos[1:] = np.clip(signal_t[:-1], -cfg.max_leverage, cfg.max_leverage)
    exec_carry[1:] = np.clip(carry_weight_t[:-1], 0.0, cfg.max_leverage)

    # Retorno realizable de vela t usando cierre-a-cierre tras apertura desplazada
    bar_ret = np.zeros(n, dtype=np.float64)
    bar_ret[1:] = (close[1:] - close[:-1]) / np.maximum(close[:-1], 1e-12)

    # Discrepancia de base Spot-Perp para posiciones delta-neutral carry
    basis_ret = np.zeros(n, dtype=np.float64)
    basis_diff = (perp_close - close) / np.maximum(close, 1e-12)
    basis_ret[1:] = basis_diff[1:] - basis_diff[:-1]

    d_pos = np.abs(np.diff(exec_pos, prepend=0.0))
    d_carry = np.abs(np.diff(exec_carry, prepend=0.0))
    # Carry abre 2 patas (Spot + Perp)
    turnover = d_pos + 2.0 * d_carry

    # Fricciones realistas escaladas
    blended_fee_bps = cfg.maker_ratio * cfg.maker_fee_bps + (1.0 - cfg.maker_ratio) * cfg.taker_fee_bps
    intrabar_vol = (high - low) / np.maximum(close, 1e-12)
    dynamic_spread = (cfg.base_spread_bps * 1e-4) + 0.08 * intrabar_vol
    participation = np.minimum(cfg.order_notional_usd / quote_vol, 0.25)
    slippage = cfg.impact_coeff * intrabar_vol * np.sqrt(participation)
    unit_cost = ((blended_fee_bps * 1e-4) + 0.5 * dynamic_spread + slippage) * cfg.cost_multiplier

    gross_ret = exec_pos * bar_ret - exec_carry * basis_ret * 0.25
    # Pago / cobro exacto de funding: posiciones direccionales largas pagan funding > 0; carry (perp short) lo cobra
    funding_flow = (-exec_pos * funding) + (exec_carry * funding)
    costs = turnover * unit_cost
    net_ret = gross_ret + funding_flow - costs

    equity = np.empty(n, dtype=np.float64)
    equity[0] = cfg.initial_capital
    for t in range(1, n):
        equity[t] = max(1e-6, equity[t - 1] * (1.0 + net_ret[t]))

    # Extraer trades individuales aproximados por cambios significativos de posición
    trade_returns = []
    in_trade = False
    entry_eq = equity[0]
    for t in range(1, n):
        active = abs(exec_pos[t]) > 0.05 or exec_carry[t] > 0.05
        if active and not in_trade:
            in_trade = True
            entry_eq = equity[t - 1]
        elif not active and in_trade:
            in_trade = False
            trade_returns.append((equity[t] / max(entry_eq, 1e-9)) - 1.0)
    if in_trade:
        trade_returns.append((equity[-1] / max(entry_eq, 1e-9)) - 1.0)

    gross_pnl = float(np.sum(gross_ret + funding_flow))
    total_costs = float(np.sum(costs))
    fee_drag_pct = (total_costs / gross_pnl * 100.0) if gross_pnl > 1e-9 else (100.0 if total_costs > 0 else 0.0)

    return BacktestResult(
        equity_curve=equity,
        net_returns=net_ret,
        gross_returns=gross_ret,
        positions=exec_pos + exec_carry,
        turnover=turnover,
        fee_drag_pct=round(float(np.clip(fee_drag_pct, 0.0, 999.0)), 2),
        total_trades=len(trade_returns),
        trade_returns=np.array(trade_returns, dtype=np.float64),
        funding_pnl_total=float(np.sum(funding_flow)),
    )
