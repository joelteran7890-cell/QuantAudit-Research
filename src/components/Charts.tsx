import { useState } from 'react';
import type {
  BacktestTradeRecord,
  LiveBacktestResponse,
  MonteCarloSummary,
  StrategyFullDossier,
} from '../types';

interface EquityCurveChartProps {
  series: LiveBacktestResponse['equitySeries'];
  strategyName: string;
}

export function EquityCurveChart({ series, strategyName }: EquityCurveChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!series || series.length < 2) {
    return (
      <div className="h-72 flex items-center justify-center text-sm text-slate-400">
        Sin puntos suficientes para trazar curva de equidad.
      </div>
    );
  }

  const width = 920;
  const eqHeight = 230;
  const ddHeight = 88;
  const padL = 66;
  const padR = 16;
  const padT = 16;
  const padB = 18;
  const plotW = width - padL - padR;

  const allVals = series.flatMap((p) => [p.equity, p.buyHoldEquity]);
  const minEq = Math.min(...allVals) * 0.96;
  const maxEq = Math.max(...allVals) * 1.04;
  const eqSpan = Math.max(maxEq - minEq, 1);

  const minDd = Math.min(...series.map((p) => p.drawdownPct), -5);

  const xOf = (i: number) => padL + (i / (series.length - 1)) * plotW;
  const yEq = (v: number) => padT + ((maxEq - v) / eqSpan) * (eqHeight - padT - padB);
  const yDd = (d: number) => 8 + (d / Math.min(minDd, -0.1)) * (ddHeight - 18);

  const stratPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yEq(p.equity).toFixed(1)}`)
    .join(' ');
  const bhPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yEq(p.buyHoldEquity).toFixed(1)}`)
    .join(' ');
  const areaPath = [
    `M${xOf(0).toFixed(1)},${(eqHeight - padB).toFixed(1)}`,
    ...series.map((p, i) => `L${xOf(i).toFixed(1)},${yEq(p.equity).toFixed(1)}`),
    `L${xOf(series.length - 1).toFixed(1)},${(eqHeight - padB).toFixed(1)} Z`,
  ].join(' ');
  const ddPath = [
    `M${xOf(0).toFixed(1)},8`,
    ...series.map((p, i) => `L${xOf(i).toFixed(1)},${yDd(p.drawdownPct).toFixed(1)}`),
    `L${xOf(series.length - 1).toFixed(1)},8 Z`,
  ].join(' ');

  const firstOosIdx = series.findIndex((p) => p.isOutOfSample);
  const oosStartX = firstOosIdx >= 0 ? xOf(firstOosIdx) : null;

  const active = hoverIdx !== null ? series[hoverIdx] : series[series.length - 1];
  const activeX = hoverIdx !== null ? xOf(hoverIdx) : xOf(series.length - 1);
  const yTicks = [minEq, minEq + eqSpan * 0.5, maxEq];

  const handlePointer = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / rect.width) * width;
    const norm = Math.max(0, Math.min(1, (relX - padL) / plotW));
    setHoverIdx(Math.round(norm * (series.length - 1)));
  };

  return (
    <div className="min-w-0 w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-300">
          <span className="font-medium text-emerald-400">— {strategyName}</span>
          <span className="text-slate-500">— Benchmark Buy &amp; Hold</span>
          {oosStartX !== null && (
            <span className="text-sky-400">· Zona sombreada = Out-of-Sample</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-300">
          <span>{active.date}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>Equidad: ${active.equity.toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-rose-400">DD: {active.drawdownPct.toFixed(2)}%</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-slate-400">{active.regime}</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${eqHeight + ddHeight + 16}`}
          className="w-full max-w-full h-auto block select-none touch-pan-y"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
          onTouchMove={(e) => {
            if (e.touches[0]) handlePointer(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
          }}
        >
          <defs>
            <linearGradient id="qaEquityGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {oosStartX !== null && (
            <rect
              x={oosStartX}
              y={padT}
              width={Math.max(0, width - padR - oosStartX)}
              height={eqHeight - padT - padB}
              fill="#38BDF8"
              fillOpacity="0.06"
            />
          )}

          {yTicks.map((tick, idx) => {
            const y = yEq(tick);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#1E293B"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono tabular-nums"
                >
                  ${tick >= 10000 ? `${Math.round(tick / 1000)}k` : Math.round(tick)}
                </text>
              </g>
            );
          })}

          <path d={areaPath} fill="url(#qaEquityGrad)" />
          <path d={bhPath} fill="none" stroke="#475569" strokeDasharray="4 3" strokeWidth={1.3} />
          <path d={stratPath} fill="none" stroke="#10B981" strokeWidth={2} />

          {oosStartX !== null && (
            <line
              x1={oosStartX}
              y1={padT}
              x2={oosStartX}
              y2={eqHeight - padB}
              stroke="#38BDF8"
              strokeOpacity="0.5"
              strokeDasharray="3 3"
            />
          )}

          <line
            x1={activeX}
            y1={padT}
            x2={activeX}
            y2={eqHeight + ddHeight}
            stroke="#94A3B8"
            strokeOpacity="0.45"
            strokeDasharray="2 2"
          />

          <g transform={`translate(0, ${eqHeight + 6})`}>
            <line x1={padL} y1={8} x2={width - padR} y2={8} stroke="#1E293B" />
            <text x={padL - 8} y={12} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
              0%
            </text>
            <text x={padL - 8} y={ddHeight - 6} textAnchor="end" className="fill-rose-400 text-[10px] font-mono tabular-nums">
              {minDd.toFixed(0)}%
            </text>
            <path d={ddPath} fill="#F43F5E" fillOpacity="0.18" stroke="#F43F5E" strokeOpacity="0.7" strokeWidth={1.2} />
          </g>
        </svg>
      </div>
    </div>
  );
}

interface RealRiskReturnScatterChartProps {
  rankings: StrategyFullDossier[];
  onSelectStrategy?: (strategyId: string) => void;
}

export function RealRiskReturnScatterChart({ rankings, onSelectStrategy }: RealRiskReturnScatterChartProps) {
  const [hovered, setHovered] = useState<StrategyFullDossier | null>(null);

  if (!rankings || rankings.length === 0) return null;

  const width = 620;
  const height = 280;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 36;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const dds = rankings.map((r) => Math.min(85, Math.max(1, r.maxDrawdownPct)));
  const cagrs = rankings.map((r) => Math.max(-45, Math.min(180, r.cagrPct)));
  const maxDd = Math.max(...dds, 25) * 1.1;
  const minCagr = Math.min(0, Math.min(...cagrs) - 5);
  const maxCagr = Math.max(20, Math.max(...cagrs) + 8);

  const xOf = (dd: number) => padL + (dd / Math.max(1, maxDd)) * plotW;
  const yOf = (cagr: number) => padT + ((maxCagr - cagr) / Math.max(1, maxCagr - minCagr)) * plotH;

  return (
    <div className="min-w-0 w-full space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-h-[20px]">
        <span className="text-slate-400">Eje X: Max Drawdown real (%) · Eje Y: CAGR real (%)</span>
        {hovered ? (
          <span className="font-mono tabular-nums text-sky-300">
            #{hovered.rank} {hovered.name.split(' (')[0]} · Sharpe {hovered.netSharpe.toFixed(2)} · DSR {hovered.dsr.toFixed(3)} · DD -{hovered.maxDrawdownPct.toFixed(1)}%
          </span>
        ) : (
          <span className="text-slate-500">Pasa el cursor sobre un nodo para inspeccionar</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-full h-auto block select-none">
        {[0, 0.5, 1].map((t) => {
          const valY = minCagr + (maxCagr - minCagr) * t;
          const y = yOf(valY);
          return (
            <g key={`y-${t}`}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#1E293B" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                {valY.toFixed(0)}%
              </text>
            </g>
          );
        })}

        {minCagr < 0 && (
          <line x1={padL} y1={yOf(0)} x2={width - padR} y2={yOf(0)} stroke="#334155" strokeWidth={1} />
        )}

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const ddVal = maxDd * t;
          const x = xOf(ddVal);
          return (
            <text key={`x-${t}`} x={x} y={height - 12} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
              -{ddVal.toFixed(0)}%
            </text>
          );
        })}

        {rankings.map((r) => {
          const cx = xOf(Math.min(85, Math.max(1, r.maxDrawdownPct)));
          const cy = yOf(Math.max(-45, Math.min(180, r.cagrPct)));
          const isRobust = r.verdict.startsWith('ROBUSTA');
          const isCond = r.verdict.startsWith('VÁLIDA');
          const color = isRobust ? '#10B981' : isCond ? '#F59E0B' : '#F43F5E';
          const radius = Math.max(5, Math.min(11, 4 + Math.max(0, r.netSharpe) * 3));
          return (
            <g
              key={r.strategyId}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(r)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectStrategy?.(r.strategyId)}
            >
              <circle cx={cx} cy={cy} r={radius} fill={color} fillOpacity={0.78} stroke="#090D16" strokeWidth={1.5} />
              <text
                x={cx}
                y={cy - radius - 4}
                textAnchor="middle"
                className="fill-slate-400 text-[9px] font-mono"
              >
                #{r.rank}
              </text>
            </g>
          );
        })}
        </svg>
      </div>
    </div>
  );
}

interface MonteCarloDistributionChartProps {
  mc: MonteCarloSummary;
}

export function MonteCarloDistributionChart({ mc }: MonteCarloDistributionChartProps) {
  const maxCount = Math.max(...mc.histogramBins.map((b) => b.count), 1);

  return (
    <div className="min-w-0 w-full space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pb-3 border-b border-slate-800">
        <div>
          <div className="text-[11px] text-slate-400">Retorno P05</div>
          <div className={`text-sm font-mono font-semibold tabular-nums ${mc.returnP05 >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {mc.returnP05 >= 0 ? '+' : ''}{mc.returnP05.toFixed(1)}%
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Mediana P50</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-slate-100">
            {mc.returnP50 >= 0 ? '+' : ''}{mc.returnP50.toFixed(1)}%
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Retorno P95</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400">
            +{mc.returnP95.toFixed(1)}%
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">Max DD P95 / P99</div>
          <div className="text-sm font-mono font-semibold tabular-nums text-rose-400">
            -{mc.maxDdP95.toFixed(1)}% / -{mc.maxDdP99.toFixed(1)}%
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-400">
            Prob. Beneficio / Ruina ({mc.ruinThresholdPct ?? 20}%)
          </div>
          <div className="text-sm font-mono font-semibold tabular-nums text-sky-300">
            {(mc.probProfitPct ?? 0).toFixed(0)}% / {(mc.ruinProbPct ?? 0).toFixed(1)}%
          </div>
        </div>
      </div>

      <div className="h-36 flex items-end gap-1.5 pt-2">
        {mc.histogramBins.map((bin, i) => {
          const heightPct = Math.max(4, Math.round((bin.count / maxCount) * 100));
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1 group">
              <div className="w-full flex items-end justify-center h-28">
                <div
                  title={`${bin.label}: ${bin.count} simulaciones`}
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-sm transition-opacity ${
                    bin.isPositive
                      ? 'bg-emerald-500/75 group-hover:bg-emerald-400'
                      : 'bg-rose-500/70 group-hover:bg-rose-400'
                  }`}
                />
              </div>
              <span className="text-[10px] font-mono tabular-nums text-slate-500 truncate max-w-full">
                {i % 2 === 0 ? bin.label : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-slate-500">
        Distribución de {mc.iterations.toLocaleString('en-US')} trayectorias Block Bootstrap sobre retornos reales netos.
      </div>
    </div>
  );
}

interface TradeDistributionChartProps {
  trades: BacktestTradeRecord[];
}

export function TradeDistributionChart({ trades }: TradeDistributionChartProps) {
  if (!trades || trades.length === 0) {
    return (
      <div className="h-36 flex items-center justify-center text-xs text-slate-500">
        No hay operaciones cerradas registradas en esta serie.
      </div>
    );
  }

  const rets = trades.map((t) => t.returnPct);
  const minR = Math.min(...rets, -2);
  const maxR = Math.max(...rets, 2);
  const span = Math.max(maxR - minR, 1);
  const binsCount = 14;
  const step = span / binsCount;
  const bins = Array.from({ length: binsCount }, (_, i) => {
    const mid = minR + (i + 0.5) * step;
    return { label: `${mid.toFixed(1)}%`, count: 0, isPositive: mid >= 0 };
  });
  for (const r of rets) {
    const idx = Math.max(0, Math.min(binsCount - 1, Math.floor((r - minR) / step)));
    bins[idx].count += 1;
  }
  const maxC = Math.max(...bins.map((b) => b.count), 1);

  return (
    <div className="min-w-0 w-full space-y-3">
      <div className="h-32 flex items-end gap-1.5 pt-2">
        {bins.map((bin, i) => {
          const h = Math.max(5, Math.round((bin.count / maxC) * 100));
          return (
            <div key={i} className="flex-1 flex flex-col items-center gap-1">
              <div className="w-full h-24 flex items-end">
                <div
                  title={`${bin.label}: ${bin.count} trades`}
                  style={{ height: `${h}%` }}
                  className={`w-full rounded-t-sm ${bin.isPositive ? 'bg-sky-500/75' : 'bg-rose-500/70'}`}
                />
              </div>
              <span className="text-[10px] font-mono tabular-nums text-slate-500 truncate max-w-full">
                {i % 3 === 0 ? bin.label : ''}
              </span>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
        Distribución real de {trades.length} operaciones cerradas ({trades.filter((t) => t.returnPct > 0).length} ganadoras · {trades.filter((t) => t.returnPct <= 0).length} perdedoras)
      </div>
    </div>
  );
}

export interface ComparativeCurveItem {
  strategyId: string;
  label: string;
  color: string;
  result: LiveBacktestResponse;
}

export function ComparativeEquityChart({ curves }: { curves: ComparativeCurveItem[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (!curves || curves.length === 0) return null;

  const width = 920;
  const height = 270;
  const padL = 60;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  // Normalizar todas las curvas a Base 100 para comparación equitativa
  const minLen = Math.min(...curves.map((c) => c.result.equitySeries.length));
  if (minLen < 2) return null;

  const normalized = curves.map((c) => {
    const base = Math.max(c.result.equitySeries[0].equity, 1);
    const pts = c.result.equitySeries.slice(0, minLen).map((p) => ({
      date: p.date,
      val: (p.equity / base) * 100,
    }));
    return { ...c, pts };
  });

  const allVals = normalized.flatMap((c) => c.pts.map((p) => p.val));
  const minV = Math.min(...allVals) * 0.96;
  const maxV = Math.max(...allVals) * 1.04;
  const span = Math.max(maxV - minV, 1);

  const xOf = (i: number) => padL + (i / (minLen - 1)) * plotW;
  const yOf = (v: number) => padT + ((maxV - v) / span) * plotH;
  const activeIndex = hoverIdx !== null ? Math.min(minLen - 1, hoverIdx) : minLen - 1;

  return (
    <div className="min-w-0 w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          {normalized.map((c) => (
            <span key={c.strategyId} className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-200">
              <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: c.color }} />
              {c.label}: {c.pts[activeIndex].val.toFixed(1)}
            </span>
          ))}
        </div>
        <span className="font-mono tabular-nums text-slate-400">
          Base 100 · {normalized[0].pts[activeIndex].date}
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full max-w-full h-auto block select-none touch-pan-y"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const norm = Math.max(0, Math.min(1, (relX - padL) / plotW));
          setHoverIdx(Math.round(norm * (minLen - 1)));
        }}
      >
        {[0, 0.5, 1].map((t) => {
          const val = minV + span * t;
          const y = yOf(val);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#1E293B" strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                {val.toFixed(0)}
              </text>
            </g>
          );
        })}

        <line x1={padL} y1={yOf(100)} x2={width - padR} y2={yOf(100)} stroke="#334155" strokeDasharray="4 4" />

        {normalized.map((c) => {
          const path = c.pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.val).toFixed(1)}`)
            .join(' ');
          return <path key={c.strategyId} d={path} fill="none" stroke={c.color} strokeWidth={2} />;
        })}

        <line
          x1={xOf(activeIndex)}
          y1={padT}
          x2={xOf(activeIndex)}
          y2={height - padB}
          stroke="#94A3B8"
          strokeOpacity="0.4"
          strokeDasharray="2 2"
        />
        </svg>
      </div>
    </div>
  );
}
