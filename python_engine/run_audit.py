"""
run_audit.py
Punto de entrada CLI reproducible para ejecutar el pipeline completo en Python.
"""

from __future__ import annotations

from dataclasses import asdict
from pathlib import Path

import numpy as np

from data_loader import UNIVERSE_30, align_spot_perp_funding, fetch_binance_vision_klines, fetch_funding_rates
from execution_engine import ExecutionConfig, simulate_execution
from indicators_strategies import STRATEGY_CATALOG, generate_strategy_positions
from report_generator import assign_verdict, export_reports
from validation_stress import audit_strategy_statistics


def main(symbols=UNIVERSE_30[:5], timeframe="4h"):
    audits = []
    rankings = []

    for sym in symbols:
        spot, audit = fetch_binance_vision_klines(sym, timeframe, market="spot")
        perp, _ = fetch_binance_vision_klines(sym, timeframe, market="futures")
        funding = fetch_funding_rates(sym)
        aligned = align_spot_perp_funding(spot, perp, funding)
        audits.append(asdict(audit))

        data = {col: aligned[col].to_numpy() for col in aligned.columns if col != "timestamp_ms"}
        for sid, spec in STRATEGY_CATALOG.items():
            sig, carry = generate_strategy_positions(sid, data)
            res_1x = simulate_execution(data, sig, carry, ExecutionConfig(cost_multiplier=1.0))
            res_2x = simulate_execution(data, sig, carry, ExecutionConfig(cost_multiplier=2.0))
            variant_mat = np.vstack([res_1x.net_returns, res_2x.net_returns, res_1x.gross_returns])
            stats = audit_strategy_statistics(res_1x.net_returns, res_1x.equity_curve, variant_mat, timeframe)
            stats_2x = audit_strategy_statistics(res_2x.net_returns, res_2x.equity_curve, variant_mat, timeframe)

            row = {
                "symbol": sym,
                "timeframe": timeframe,
                "strategy_id": sid,
                "name": spec.name,
                "pillar": spec.pillar,
                "fee_drag_pct": res_1x.fee_drag_pct,
                "total_trades": res_1x.total_trades,
                "sharpe_cost_2x": stats_2x.net_sharpe,
                **asdict(stats),
            }
            row["verdict"] = assign_verdict(row)
            rankings.append(row)

    paths = export_reports(rankings, audits, Path("reports"))
    print("Reportes generados:", {k: str(v) for k, v in paths.items()})


if __name__ == "__main__":
    main()
