"""
report_generator.py
Exporta el informe institucional completo en Markdown, CSV y JSON,
incluyendo ranking global, fichas técnicas, auditoría de cobertura y veredicto final.
"""

from __future__ import annotations

import csv
import json
from dataclasses import asdict
from pathlib import Path
from typing import Any, Dict, List


def assign_verdict(row: Dict[str, Any]) -> str:
    dsr = row["dsr"]
    pbo = row["pbo"]
    sharpe_2x = row.get("sharpe_cost_2x", 0.0)
    net_sharpe = row["net_sharpe"]
    if dsr >= 0.75 and pbo <= 0.25 and net_sharpe >= 1.15 and sharpe_2x >= 0.75:
        return "ROBUSTA / LISTA PARA PAPER TRADING"
    if dsr >= 0.45 and net_sharpe >= 0.55 and pbo <= 0.45:
        return "VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA"
    return "DESCARTADA POR SOBREAJUSTE / COSTOS"


def export_reports(
    rankings: List[Dict[str, Any]],
    data_audits: List[Dict[str, Any]],
    out_dir: Path = Path("reports"),
) -> Dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    ordered = sorted(rankings, key=lambda r: (r["dsr"], r["net_sharpe"], r["calmar"]), reverse=True)

    json_path = out_dir / "institutional_audit_report.json"
    csv_path = out_dir / "strategy_ranking.csv"
    md_path = out_dir / "institutional_audit_report.md"

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump({"rankings": ordered, "data_audits": data_audits}, f, indent=2, ensure_ascii=False)

    if ordered:
        fieldnames = list(ordered[0].keys())
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(ordered)

    lines = [
        "# Informe Institucional de Backtesting y Auditoría Estadística",
        "",
        "## 1. Ranking Global Ordenado por DSR, Sharpe Neto y Calmar",
        "",
        "| # | Estrategia | Pilar | DSR | PSR | PBO | Sharpe Neto | Calmar | Max DD (%) | Cost Drag (%) | Veredicto |",
        "|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for idx, r in enumerate(ordered, start=1):
        lines.append(
            f"| {idx} | {r['name']} | {r['pillar']} | {r['dsr']:.3f} | {r['psr']:.3f} | "
            f"{r['pbo']:.3f} | {r['net_sharpe']:.2f} | {r['calmar']:.2f} | "
            f"{r['max_drawdown_pct']:.2f}% | {r['fee_drag_pct']:.1f}% | {r['verdict']} |"
        )

    lines.extend([
        "",
        "## 2. Cobertura de Datos Auditada (UTC Estricto)",
        "",
        "| Símbolo | Mercado | Temporalidad | Inicio UTC | Fin UTC | Velas | Gaps | Anomalías | Liquidez OK |",
        "|---|---|---|---|---|---:|---:|---:|---|",
    ])
    for a in data_audits:
        lines.append(
            f"| {a['symbol']} | {a['market']} | {a['timeframe']} | {a['start_utc']} | {a['end_utc']} | "
            f"{a['total_bars']} | {a['missing_gaps']} | {a['price_anomalies']} | "
            f"{'Sí' if a['passes_liquidity_filter'] else 'No'} |"
        )

    md_path.write_text("\n".join(lines), encoding="utf-8")
    return {"json": json_path, "csv": csv_path, "markdown": md_path}
