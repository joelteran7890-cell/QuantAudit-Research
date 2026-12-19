import { useEffect, useState } from 'react';
import { ArrowUpRight, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type {
  BenchmarkOverviewPayload,
  LiveRankingResponse,
  LiveTickersResponse,
  Timeframe,
} from '../types';
import { AssetSelector } from './AssetSelector';
import { RealRiskReturnScatterChart } from './Charts';
import { InfoTooltip } from './InfoTooltip';

interface OverviewDashboardProps {
  overview: BenchmarkOverviewPayload;
  tickersData: LiveTickersResponse | null;
  onRefreshTickers: () => void;
  tickersLoading: boolean;
  onSelectStrategy: (strategyId: string) => void;
  onOpenInLab: (symbol: string, timeframe?: Timeframe, strategyId?: string) => void;
}

export function OverviewDashboard({
  overview,
  tickersData,
  onRefreshTickers,
  tickersLoading,
  onSelectStrategy,
  onOpenInLab,
}: OverviewDashboardProps) {
  const [focusSymbol, setFocusSymbol] = useState('BTCUSDT');
  const [focusTf, setFocusTf] = useState<Timeframe>('4h');
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [liveRanking, setLiveRanking] = useState<LiveRankingResponse | null>(null);
  const [rankingLoading, setRankingLoading] = useState(false);

  const robustCount = overview.rankings.filter((r) => r.verdict.startsWith('ROBUSTA')).length;
  const leader = overview.rankings[0];

  const loadLiveSignals = async (sym = focusSymbol, tf = focusTf) => {
    setRankingLoading(true);
    try {
      const resp = await fetch(`/api/market/live-ranking?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(tf)}`);
      if (resp.ok) {
        const json = (await resp.json()) as LiveRankingResponse;
        setLiveRanking(json);
      }
    } finally {
      setRankingLoading(false);
    }
  };

  useEffect(() => {
    void loadLiveSignals(focusSymbol, focusTf);
  }, [focusSymbol, focusTf]);

  return (
    <div className="w-full min-w-0 space-y-8">
      {/* Cabecera ejecutiva */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Terminal de Investigación Cuantitativa
          </h1>
          <p className="text-sm text-slate-400">
            Auditoría determinista multi-activo ({overview.universeCount} pares) · Causalidad t → t+1 · Feed spot en tiempo real sin datos sintéticos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-400">
          <span>Actualizado: {overview.generatedAtUtc}</span>
          {tickersData && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-sky-400">
                Feed: {tickersData.sources.join(' + ')} ({tickersData.latencyMs}ms)
              </span>
            </>
          )}
        </div>
      </div>

      {/* Tira KPI de 4 columnas reales */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span className="truncate">Líder DSR Global</span>
            <InfoTooltip
              title="Deflated Sharpe Ratio (DSR)"
              body="Probabilidad ajustada por múltiples pruebas (N=52 variantes) de que el Sharpe neto real no sea producto del azar."
            />
          </div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-emerald-400">
            {leader ? leader.dsr.toFixed(3) : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-400 truncate">
            {leader ? `${leader.name.split(' (')[0]} · Sharpe ${leader.netSharpe.toFixed(2)}` : ''}
          </div>
        </div>

        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Estrategias Robustas</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-slate-100">
            {robustCount} / {overview.rankings.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            DSR ≥ 0.72 · PBO ≤ 0.35 · Costos 2x ≥ 0.75
          </div>
        </div>

        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Cobertura Auditada</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-sky-400">
            {overview.universeCount} × {overview.timeframesCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            30 activos líquidos · 14 temporalidades (1m–1w)
          </div>
        </div>

        <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-xs text-slate-400">Mejor Portafolio Combinado</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-emerald-400">
            Sharpe {overview.portfolioCombos[0]?.netSharpe.toFixed(2) ?? '—'}
          </div>
          <div className="mt-1 text-xs text-slate-400 truncate">
            {overview.portfolioCombos[0]?.name ?? ''}
          </div>
        </div>
      </div>

      {/* Tarjeta compacta de apoyo opcional */}
      <div className="w-full border border-slate-700/80 bg-slate-900/70 rounded-lg px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-center sm:text-left">
        <div className="space-y-0.5">
          <p className="text-sm text-slate-200">
            ¿Te resulta útil QuantAudit Research? Puedes apoyar su desarrollo de forma opcional con el token del proyecto.
          </p>
          <p className="text-[11px] text-slate-400">
            Enlace externo de terceros. Voluntario; no constituye inversión ni promesa de retorno (activo cripto de alto riesgo).
          </p>
        </div>
        <a
          href="https://launch.o1.exchange/token/0x17b2e72f12afb24a01ef5ccd19af84bae22e1601?chain=8453"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium bg-emerald-600/20 border border-emerald-500/45 text-emerald-300 hover:bg-emerald-600/30 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          Apoyar proyecto (Token en Base) ↗
        </a>
      </div>

      {/* Mapa Riesgo/Retorno Real + Monitor Spot en Vivo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Mapa Real Riesgo vs. Retorno (13 Estrategias Auditadas)
              </h2>
              <p className="text-xs text-slate-400">
                Métricas reales netas de fricciones y funding sobre BTCUSDT 4h + validación multi-activo. Haz clic en cualquier punto para abrir su ficha técnica.
              </p>
            </div>
          </div>
          <RealRiskReturnScatterChart
            rankings={overview.rankings}
            onSelectStrategy={onSelectStrategy}
          />
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Robusta
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Condicional
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> Descartada
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg flex flex-col space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Mercado Spot en Tiempo Real</h2>
              <p className="text-xs text-slate-400">
                {tickersData ? `${tickersData.tickers.length} pares · Origen: ${tickersData.dataOrigin === 'live' ? 'En vivo' : 'Caché 30s'}` : 'Conectando feed real...'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshTickers}
              disabled={tickersLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-300 hover:text-white hover:border-slate-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${tickersLoading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          <div className="flex-1 max-h-[300px] overflow-y-auto divide-y divide-slate-800/70 pr-1">
            {(tickersData?.tickers ?? []).slice(0, 14).map((t) => (
              <div
                key={t.symbol}
                onClick={() => setFocusSymbol(t.symbol)}
                className={`py-2.5 px-2 flex items-center justify-between gap-3 rounded cursor-pointer transition-colors ${
                  focusSymbol === t.symbol ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                }`}
              >
                <div>
                  <div className="text-xs font-mono font-semibold text-slate-100">{t.symbol}</div>
                  <div className="text-[11px] text-slate-500">{t.source}</div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs font-semibold text-slate-100">
                    ${t.price.toLocaleString('en-US', { maximumFractionDigits: t.price < 1 ? 5 : 2 })}
                  </div>
                  <div className={`text-[11px] ${t.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {t.change24hPct >= 0 ? '+' : ''}{t.change24hPct.toFixed(2)}%
                  </div>
                </div>
              </div>
            ))}
            {!tickersData && (
              <div className="py-12 text-center text-xs text-slate-500">
                Cargando cotizaciones reales desde OKX / Coinbase / Kraken...
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Escáner de Señales Causales en Vivo sobre el activo seleccionado */}
      <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-100">
              Escáner de Señales en Vivo ({focusSymbol} · {focusTf})
            </h2>
            <p className="text-xs text-slate-400">
              {liveRanking
                ? `Último cierre: $${liveRanking.lastClose.toLocaleString('en-US', { maximumFractionDigits: 4 })} · ${liveRanking.barsEvaluated} velas recientes (${liveRanking.source}) · ${liveRanking.lastTimestampUtc} · Cálculo estadístico (no asesoría financiera)`
                : 'Calculando señales causales sobre velas recientes reales...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectorOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-200 hover:border-sky-500/60 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              {focusSymbol}
            </button>

            <select
              value={focusTf}
              onChange={(e) => setFocusTf(e.target.value as Timeframe)}
              className="px-2.5 py-1.5 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-200"
            >
              {(['15m', '1h', '4h', '1d'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>{tf}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => onOpenInLab(focusSymbol, focusTf)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-lg cursor-pointer"
            >
              Auditar en Laboratorio
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {rankingLoading && !liveRanking ? (
          <div className="py-8 text-center text-xs text-slate-500">Evaluando las 13 estrategias en velas recientes...</div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-2.5 pr-3">Estrategia</th>
                  <th className="py-2.5 px-3">Pilar</th>
                  <th className="py-2.5 px-3">Señal Actual</th>
                  <th className="py-2.5 px-3 text-right">Peso Causal</th>
                  <th className="py-2.5 px-3 text-right">Sharpe Reciente</th>
                  <th className="py-2.5 px-3 text-right">Retorno Ventana</th>
                  <th className="py-2.5 pl-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(liveRanking?.signals ?? []).map((sig) => (
                  <tr key={sig.strategyId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-medium text-slate-200">{sig.name}</td>
                    <td className="py-2.5 px-3 text-slate-400">{sig.pillar}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      <span
                        className={
                          sig.signal === 'LONG'
                            ? 'text-emerald-400'
                            : sig.signal === 'SHORT'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }
                      >
                        {sig.signal}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                      {sig.weight >= 0 ? '+' : ''}{sig.weight.toFixed(2)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${sig.recentSharpe >= 0.5 ? 'text-emerald-400' : sig.recentSharpe < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                      {sig.recentSharpe.toFixed(2)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${sig.recentReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {sig.recentReturnPct >= 0 ? '+' : ''}{sig.recentReturnPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenInLab(focusSymbol, focusTf, sig.strategyId)}
                        className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                      >
                        Simular →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <AssetSelector
        open={selectorOpen}
        onClose={() => setSelectorOpen(false)}
        universe={overview.universe}
        selectedSymbol={focusSymbol}
        onSelect={setFocusSymbol}
        tickers={tickersData?.tickers}
      />
    </div>
  );
}
