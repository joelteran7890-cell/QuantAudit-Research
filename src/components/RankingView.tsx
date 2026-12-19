import { useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import type { BenchmarkOverviewPayload, Verdict } from '../types';

interface RankingViewProps {
  overview: BenchmarkOverviewPayload;
  onSelectStrategy: (strategyId: string) => void;
}

function verdictDisplay(v: Verdict) {
  if (v === 'ROBUSTA / LISTA PARA PAPER TRADING') {
    return { short: 'Robusta · Paper Trading', cls: 'text-emerald-400 font-medium' };
  }
  if (v === 'VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA') {
    return { short: 'Condicional · Régimen/TF', cls: 'text-amber-400 font-medium' };
  }
  return { short: 'Descartada · Costos/Sobreajuste', cls: 'text-rose-400 font-medium' };
}

export function RankingView({ overview, onSelectStrategy }: RankingViewProps) {
  const [pillarFilter, setPillarFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  const pillars = useMemo(() => {
    const set = new Set<string>();
    for (const r of overview.rankings) set.add(r.pillar);
    return ['ALL', ...Array.from(set)];
  }, [overview.rankings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.rankings.filter((r) => {
      const matchPillar = pillarFilter === 'ALL' || r.pillar === pillarFilter;
      const matchSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.pillar.toLowerCase().includes(q) ||
        r.verdict.toLowerCase().includes(q);
      return matchPillar && matchSearch;
    });
  }, [overview.rankings, pillarFilter, search]);

  const robustCount = overview.rankings.filter((r) => r.verdict === 'ROBUSTA / LISTA PARA PAPER TRADING').length;
  const conditionalCount = overview.rankings.filter((r) => r.verdict === 'VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA').length;
  const discardedCount = overview.rankings.filter((r) => r.verdict === 'DESCARTADA POR SOBREAJUSTE / COSTOS').length;

  return (
    <div className="w-full min-w-0 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="min-w-0 space-y-1.5 max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Ranking Global y Auditoría Multi-Estrategia
          </h1>
          <p className="text-sm text-slate-400">
            Evaluación causal estricta (t → t+1) ordenada por Deflated Sharpe Ratio (DSR), Sharpe neto, Calmar y estabilidad transversal.
          </p>
        </div>
        <div className="text-xs text-slate-400 font-mono tabular-nums sm:whitespace-nowrap">
          {overview.universeCount} Activos · {overview.timeframesCount} Temporalidades (1m–1w) · N = {overview.totalVariantsTestedN} variantes
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Estrategias Evaluadas</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-100">
            {overview.rankings.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">5 pilares de investigación</div>
        </div>
        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Robustas (Paper Trading)</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-400">
            {robustCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">DSR ≥ 0.72 · PBO ≤ 0.35</div>
        </div>
        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Condicionales (Régimen/TF)</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-amber-400">
            {conditionalCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Válidas bajo filtro estricto</div>
        </div>
        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Descartadas (Sobreajuste/Costos)</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-rose-400">
            {discardedCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Erosión neta o alto PBO</div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
          {pillars.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPillarFilter(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pillarFilter === p ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {p === 'ALL' ? 'Todos los pilares' : p}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar estrategia o veredicto..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#0F172A] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>
      </div>

      <div className="px-4 py-2.5 bg-amber-500/10 border border-amber-500/25 rounded-lg text-[11px] text-amber-200/90">
        <strong>Desempeño hipotético / simulado (Regla CFTC 4.41):</strong> El ranking global y los portafolios combinados provienen de simulaciones históricas retrospectivas con costes modelados; no representan operativa real ni garantizan resultados futuros. Solo investigación cuantitativa, sin asesoría financiera.
      </div>

      <div className="min-w-0 w-full bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-medium text-slate-400">
                <th className="py-3 px-4 w-10">#</th>
                <th className="py-3 px-4">Estrategia / Indicador</th>
                <th className="py-3 px-3 text-right">DSR</th>
                <th className="py-3 px-3 text-right">PSR</th>
                <th className="py-3 px-3 text-right">PBO</th>
                <th className="py-3 px-3 text-right">Sharpe</th>
                <th className="py-3 px-3 text-right">Calmar</th>
                <th className="py-3 px-3 text-right">Max DD</th>
                <th className="py-3 px-3 text-right">Cost Drag</th>
                <th className="py-3 px-3 text-right">2x Sharpe</th>
                <th className="py-3 px-3 text-right">Estabilidad</th>
                <th className="py-3 px-4">Veredicto</th>
                <th className="py-3 px-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {filtered.map((row) => {
                const v = verdictDisplay(row.verdict);
                return (
                  <tr
                    key={row.strategyId}
                    onClick={() => onSelectStrategy(row.strategyId)}
                    className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-400">{row.rank}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-100">{row.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {row.pillar}{row.requiresProxy ? ' · Proxy OHLCV' : ' · Serie exacta'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-100">
                      {row.dsr.toFixed(3)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.psr.toFixed(3)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.pbo.toFixed(3)}
                    </td>
                    <td className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${row.netSharpe >= 0.8 ? 'text-emerald-400' : row.netSharpe < 0.2 ? 'text-rose-400' : 'text-slate-200'}`}>
                      {row.netSharpe.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.calmar.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-400">
                      -{row.maxDrawdownPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.feeDragPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.sharpeCost2x.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">
                      {row.stabilityScore.toFixed(0)}%
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${v.cls}`}>{v.short}</td>
                    <td className="py-3 px-3 text-slate-500">
                      <ArrowUpRight className="w-4 h-4" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Combinaciones Óptimas Descorrelacionadas
          </h2>
          <p className="text-xs text-slate-400">
            Ensambles construidos sobre las series de retornos reales auditadas maximizando diversificación estructural.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {overview.portfolioCombos.map((combo) => (
            <div
              key={combo.comboId}
              className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-100">{combo.name}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{combo.rationale}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-400">Sharpe Neto</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400">
                    {combo.netSharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">DSR</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-100">
                    {combo.dsr.toFixed(3)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Correl. Media</div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-100">
                    {combo.avgPairwiseCorrelation.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">CAGR</div>
                  <div className="text-sm font-mono tabular-nums text-slate-300">
                    {combo.cagrPct.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Max DD</div>
                  <div className="text-sm font-mono tabular-nums text-rose-400">
                    -{combo.maxDrawdownPct.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Calmar</div>
                  <div className="text-sm font-mono tabular-nums text-slate-300">
                    {combo.calmar.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-1">
                {combo.components.map((comp, idx) => (
                  <div key={comp} className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 truncate pr-2">{comp}</span>
                    <span className="font-mono tabular-nums text-slate-400 shrink-0">
                      {(combo.weights[idx] * 100).toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="min-w-0 w-full bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Matriz de Correlación de Retornos entre Estrategias
          </h2>
          <p className="text-xs text-slate-400">
            Correlación de Pearson sobre series de retornos netos diarios/4h alineados en UTC.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="text-[11px] font-mono tabular-nums border-collapse">
            <thead>
              <tr>
                <th className="p-1.5 text-left text-slate-400 font-sans">Estrategia</th>
                {overview.correlationMatrix.labels.map((lbl, idx) => (
                  <th key={idx} className="p-1.5 text-center text-slate-400 w-12" title={lbl}>
                    S{idx + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {overview.correlationMatrix.values.map((row, rIdx) => (
                <tr key={rIdx} className="border-t border-slate-800/60">
                  <td className="py-1.5 pr-3 font-sans text-slate-300 whitespace-nowrap">
                    S{rIdx + 1}. {overview.correlationMatrix.labels[rIdx]}
                  </td>
                  {row.map((val, cIdx) => {
                    const abs = Math.abs(val);
                    const bg =
                      rIdx === cIdx
                        ? 'bg-slate-800 text-slate-100'
                        : val > 0.45
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : val < -0.15
                            ? 'bg-amber-500/20 text-amber-300'
                            : abs < 0.2
                              ? 'text-slate-500'
                              : 'text-slate-300';
                    return (
                      <td key={cIdx} className={`p-1.5 text-center ${bg}`}>
                        {val.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
