import { useState } from 'react';
import { GitCompare } from 'lucide-react';
import type { StrategyFullDossier } from '../types';
import { MonteCarloDistributionChart } from './Charts';

interface DossierViewProps {
  strategies: StrategyFullDossier[];
  selectedId: string;
  onSelectId: (id: string) => void;
  onSimulateInLab?: (strategyId: string) => void;
}

export function DossierView({ strategies, selectedId, onSelectId, onSimulateInLab }: DossierViewProps) {
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareA, setCompareA] = useState(strategies[0]?.strategyId ?? '');
  const [compareB, setCompareB] = useState(strategies[1]?.strategyId ?? '');
  const [compareC, setCompareC] = useState(strategies[2]?.strategyId ?? '');

  const s = strategies.find((item) => item.strategyId === selectedId) ?? strategies[0];
  if (!s) return null;

  const trio = [compareA, compareB, compareC]
    .map((id) => strategies.find((x) => x.strategyId === id))
    .filter((x): x is StrategyFullDossier => Boolean(x));

  return (
    <div className="w-full min-w-0 space-y-8">
      {/* Selector superior de estrategia */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <div className="text-xs text-slate-400">
            Ficha Técnica #{s.rank} · {s.pillar} · {s.auditedSymbolsCount} activos · {s.auditedBarsTotal.toLocaleString('en-US')} velas auditadas
          </div>
          <h1 className="text-2xl font-semibold text-slate-100">{s.name}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCompareOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
              compareOpen
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-[#0F172A] border-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            Comparar 3 fichas
          </button>

          {onSimulateInLab && (
            <button
              type="button"
              onClick={() => onSimulateInLab(s.strategyId)}
              className="px-3 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
            >
              Probar en Laboratorio →
            </button>
          )}

          <select
            value={s.strategyId}
            onChange={(e) => onSelectId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-[#0F172A] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-sky-500"
          >
            {strategies.map((item) => (
              <option key={item.strategyId} value={item.strategyId}>
                #{item.rank} — {item.name} (DSR {item.dsr.toFixed(3)})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Comparativa interactiva lado a lado de hasta 3 fichas reales */}
      {compareOpen && (
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { val: compareA, set: setCompareA, label: 'Estrategia A' },
              { val: compareB, set: setCompareB, label: 'Estrategia B' },
              { val: compareC, set: setCompareC, label: 'Estrategia C' },
            ].map((slot) => (
              <div key={slot.label}>
                <label className="block text-[11px] text-slate-400 mb-1">{slot.label}</label>
                <select
                  value={slot.val}
                  onChange={(e) => slot.set(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
                >
                  {strategies.map((st) => (
                    <option key={st.strategyId} value={st.strategyId}>
                      #{st.rank} {st.name}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-sans">
                  <th className="py-2 pr-3">Métrica Auditada</th>
                  {trio.map((st) => (
                    <th key={st.strategyId} className="py-2 px-3 text-right text-slate-200">
                      #{st.rank} {st.name.split(' (')[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {[
                  ['DSR (N=52)', (x: StrategyFullDossier) => x.dsr.toFixed(3)],
                  ['Sharpe Neto', (x: StrategyFullDossier) => x.netSharpe.toFixed(2)],
                  ['PBO (CPCV)', (x: StrategyFullDossier) => x.pbo.toFixed(3)],
                  ['Calmar', (x: StrategyFullDossier) => x.calmar.toFixed(2)],
                  ['CAGR', (x: StrategyFullDossier) => `${x.cagrPct.toFixed(1)}%`],
                  ['Max Drawdown', (x: StrategyFullDossier) => `-${x.maxDrawdownPct.toFixed(1)}%`],
                  ['Cost Drag', (x: StrategyFullDossier) => `${x.feeDragPct.toFixed(1)}%`],
                  ['Sharpe Costos 2x', (x: StrategyFullDossier) => x.sharpeCost2x.toFixed(2)],
                  ['Estabilidad Multi-TF', (x: StrategyFullDossier) => `${x.stabilityScore.toFixed(0)}%`],
                ].map(([label, fn]) => (
                  <tr key={label as string}>
                    <td className="py-2 pr-3 font-sans text-slate-400">{label as string}</td>
                    {trio.map((st) => (
                      <td key={st.strategyId} className="py-2 px-3 text-right text-slate-100">
                        {(fn as (x: StrategyFullDossier) => string)(st)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Formulación + Auditoría Proxy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
          <div className="text-xs font-medium text-slate-400">Formulación Matemática y Lógica Económica</div>
          <div className="w-full max-w-full p-3 bg-[#090D16] border border-slate-800 rounded font-mono text-xs text-slate-200 overflow-x-auto">
            {s.formulaLatex}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{s.economicLogic}</p>
          <div className="pt-2 border-t border-slate-800 space-y-1 text-xs text-slate-400">
            <div><strong className="text-slate-200">Parámetros base:</strong> {s.baseParams}</div>
            <div><strong className="text-slate-200">Gestión de riesgo:</strong> {s.riskRules}</div>
          </div>
        </div>

        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
          <div className="text-xs font-medium text-slate-400">Auditoría de Datos, Proxy y Debilidades</div>
          <div className="space-y-2 text-xs">
            <div>
              <span className="font-semibold text-slate-200">Veredicto final: </span>
              <span
                className={
                  s.verdict.startsWith('ROBUSTA')
                    ? 'font-semibold text-emerald-400'
                    : s.verdict.startsWith('VÁLIDA')
                      ? 'font-semibold text-amber-400'
                      : 'font-semibold text-rose-400'
                }
              >
                {s.verdict}
              </span>
            </div>
            <div className="text-slate-300">
              <strong className="text-slate-200">Declaración L2 / Opciones:</strong> {s.proxyDisclosure}
            </div>
            <div className="text-slate-300">
              <strong className="text-slate-200">Diagnóstico técnico de debilidades:</strong> {s.weaknessDiagnosis}
            </div>
          </div>
        </div>
      </div>

      {/* Aviso de desempeño simulado */}
      <div className="px-4 py-2.5 bg-amber-500/10 border border-amber-500/25 rounded-lg text-[11px] text-amber-200/90">
        <strong>Desempeño hipotético / simulado (Regla CFTC 4.41):</strong> Las métricas netas, regresiones por régimen y trayectorias Monte Carlo reflejan pruebas estadísticas sobre series pasadas; no representan operativa real ni garantizan resultados futuros, y no constituyen recomendación de inversión.
      </div>

      {/* 23 Métricas completas */}
      <div className="min-w-0 w-full bg-[#0F172A] border border-slate-800 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-100 mb-4">
          Métricas Netas, Control contra Falsos Descubrimientos y Pruebas de Estrés
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 text-xs">
          {[
            ['Retorno Total', `${s.totalReturnPct >= 0 ? '+' : ''}${s.totalReturnPct.toFixed(1)}%`],
            ['CAGR', `${s.cagrPct.toFixed(2)}%`],
            ['Sharpe Neto', s.netSharpe.toFixed(2)],
            ['Sortino', s.sortino.toFixed(2)],
            ['Calmar', s.calmar.toFixed(2)],
            ['DSR (N=52)', s.dsr.toFixed(3)],
            ['PSR', s.psr.toFixed(3)],
            ['PBO (CPCV)', s.pbo.toFixed(3)],
            ['t Newey-West', s.neweyWestT.toFixed(2)],
            ['CPCV OOS Mean', `${s.cpcvOosSharpeMean.toFixed(2)} ± ${s.cpcvOosSharpeStd.toFixed(2)}`],
            ['Walk-Forward OOS', s.walkForwardOosSharpe.toFixed(2)],
            ['Profit Factor', s.profitFactor.toFixed(2)],
            ['Win Rate', `${s.winRatePct.toFixed(1)}%`],
            ['Payoff Ratio', s.payoffRatio.toFixed(2)],
            ['Esperanza / Trade', `${s.expectancyPct.toFixed(2)}%`],
            ['Max Drawdown', `-${s.maxDrawdownPct.toFixed(2)}%`],
            ['Duración Max DD', `${s.maxDdDurationBars} velas`],
            ['Trades / Rotación', `${s.totalTrades} / ${s.annualTurnover.toFixed(1)}x`],
            ['Cost Drag', `${s.feeDragPct.toFixed(1)}%`],
            ['Sharpe Costos 2x', s.sharpeCost2x.toFixed(2)],
            ['Sharpe Costos 3x', s.sharpeCost3x.toFixed(2)],
            ['Choque Flash Crash', `${s.flashCrashReturnPct.toFixed(1)}%`],
            ['Estabilidad Multi-TF', `${s.stabilityScore.toFixed(0)}%`],
          ].map(([label, val]) => (
            <div key={label} className="pb-2 border-b border-slate-800/70">
              <div className="text-slate-400">{label}</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-100">{val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Monte Carlo + Regímenes */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">
            Simulación de Monte Carlo (2,000 iteraciones Block Bootstrap)
          </h2>
          <MonteCarloDistributionChart mc={s.monteCarlo} />
        </div>

        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <h2 className="text-sm font-semibold text-slate-100">Desempeño por Régimen de Mercado</h2>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Régimen</th>
                  <th className="py-2 px-2 text-right">Velas</th>
                  <th className="py-2 px-2 text-right">Sharpe</th>
                  <th className="py-2 px-2 text-right">Retorno</th>
                  <th className="py-2 px-2 text-right">Max DD</th>
                  <th className="py-2 pl-2 text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {s.regimes.map((rg) => (
                  <tr key={rg.regime}>
                    <td className="py-2.5 pr-3 font-medium text-slate-200">{rg.label}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">{rg.bars}</td>
                    <td className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${rg.sharpe >= 0.5 ? 'text-emerald-400' : rg.sharpe < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                      {rg.sharpe.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">
                      {rg.totalReturnPct >= 0 ? '+' : ''}{rg.totalReturnPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-rose-400">
                      -{rg.maxDrawdownPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-300">
                      {rg.winRatePct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Desglose por temporalidad (1m a 1w) y por activo */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Desglose por Temporalidad (1m – 1w en BTCUSDT)
          </h2>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">TF</th>
                  <th className="py-2 px-2 text-right">Sharpe</th>
                  <th className="py-2 px-2 text-right">DSR</th>
                  <th className="py-2 px-2 text-right">Retorno</th>
                  <th className="py-2 px-2 text-right">Max DD</th>
                  <th className="py-2 pl-2 text-right">Cost Drag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                {s.timeframeBreakdown.map((tf) => (
                  <tr key={tf.timeframe}>
                    <td className="py-2 pr-2 font-semibold text-slate-100">{tf.timeframe}</td>
                    <td className={`py-2 px-2 text-right ${tf.netSharpe >= 0.6 ? 'text-emerald-400' : tf.netSharpe < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                      {tf.netSharpe.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">{tf.dsr.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {tf.totalReturnPct >= 0 ? '+' : ''}{tf.totalReturnPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2 text-right text-rose-400">-{tf.maxDrawdownPct.toFixed(1)}%</td>
                    <td className="py-2 pl-2 text-right text-slate-400">{tf.feeDragPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">
            Desglose Multi-Activo (Núcleo Líquido en 4h)
          </h2>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">Activo</th>
                  <th className="py-2 px-2 text-right">Sharpe</th>
                  <th className="py-2 px-2 text-right">DSR</th>
                  <th className="py-2 px-2 text-right">Retorno</th>
                  <th className="py-2 px-2 text-right">Max DD</th>
                  <th className="py-2 pl-2 text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                {s.assetBreakdown.map((a) => (
                  <tr key={a.symbol}>
                    <td className="py-2 pr-2 font-semibold text-slate-100">{a.symbol}</td>
                    <td className={`py-2 px-2 text-right ${a.netSharpe >= 0.6 ? 'text-emerald-400' : a.netSharpe < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                      {a.netSharpe.toFixed(2)}
                    </td>
                    <td className="py-2 px-2 text-right text-slate-300">{a.dsr.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right text-slate-300">
                      {a.totalReturnPct >= 0 ? '+' : ''}{a.totalReturnPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2 text-right text-rose-400">-{a.maxDrawdownPct.toFixed(1)}%</td>
                    <td className="py-2 pl-2 text-right text-slate-400">{a.winRatePct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
