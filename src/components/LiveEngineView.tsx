import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Download,
  GitCompare,
  Play,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  addSavedBacktestLocal,
  deleteSavedBacktestLocal,
  loadSavedBacktestsLocal,
} from '../utils/localPersistence';
import type {
  BacktestJobStatus,
  BacktestRunConfig,
  BenchmarkOverviewPayload,
  LiveBacktestResponse,
  LiveTickersResponse,
  SavedBacktestRecord,
  Timeframe,
} from '../types';
import { AssetSelector } from './AssetSelector';
import {
  ComparativeEquityChart,
  type ComparativeCurveItem,
  EquityCurveChart,
  MonteCarloDistributionChart,
  TradeDistributionChart,
} from './Charts';

interface LiveEngineViewProps {
  overview: BenchmarkOverviewPayload;
  tickersData: LiveTickersResponse | null;
  initialSymbol?: string;
  initialTimeframe?: Timeframe;
  initialStrategyId?: string;
  onNotify?: (msg: string) => void;
}

const COMPARE_COLORS = ['#10B981', '#38BDF8', '#F59E0B', '#A855F7', '#F43F5E'];

export function LiveEngineView({
  overview,
  tickersData,
  initialSymbol = 'BTCUSDT',
  initialTimeframe = '4h',
  initialStrategyId = 'cta_multiscale',
  onNotify,
}: LiveEngineViewProps) {
  const [labMode, setLabMode] = useState<'single' | 'compare' | 'saved'>('single');
  const [symbol, setSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>(initialTimeframe);
  const [strategyId, setStrategyId] = useState(initialStrategyId);
  const [depthMode, setDepthMode] = useState<'default' | 'full'>('default');

  // Parámetros avanzados causales
  const [initialCapital, setInitialCapital] = useState(100000);
  const [commissionBps, setCommissionBps] = useState(4.1);
  const [slippageBps, setSlippageBps] = useState(0);
  const [costMultiplier, setCostMultiplier] = useState<1 | 1.5 | 2 | 3>(1);
  const [trainSplitPct, setTrainSplitPct] = useState(70);
  const [autoOptimize, setAutoOptimize] = useState(true);
  const [optMetric, setOptMetric] = useState<'sharpe' | 'sortino' | 'calmar'>('sharpe');
  const [walkForwardWindows, setWalkForwardWindows] = useState(4);
  const [mcIterations, setMcIterations] = useState(2000);
  const [ruinThresholdPct, setRuinThresholdPct] = useState(20);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);

  // Estado de ejecución asíncrona
  const [job, setJob] = useState<BacktestJobStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LiveBacktestResponse | null>(null);

  // Comparador 5 curvas
  const [compareIds, setCompareIds] = useState<string[]>([
    overview.rankings[0]?.strategyId ?? 'carry_tda_hybrid',
    overview.rankings[1]?.strategyId ?? 'deepm_evar',
    overview.rankings[2]?.strategyId ?? 'cta_multiscale',
  ]);
  const [compareCurves, setCompareCurves] = useState<ComparativeCurveItem[]>([]);
  const [comparing, setComparing] = useState(false);

  // Guardados
  const [savedRuns, setSavedRuns] = useState<SavedBacktestRecord[]>([]);
  const [savingRun, setSavingRun] = useState(false);

  useEffect(() => {
    setSymbol(initialSymbol);
    setTimeframe(initialTimeframe);
    setStrategyId(initialStrategyId);
  }, [initialSymbol, initialTimeframe, initialStrategyId]);

  useEffect(() => {
    setSavedRuns(loadSavedBacktestsLocal());
  }, []);

  const runAsyncSimulation = async (override?: Partial<BacktestRunConfig>) => {
    setRunning(true);
    setError(null);
    const payload: BacktestRunConfig = {
      symbol: override?.symbol ?? symbol,
      timeframe: override?.timeframe ?? timeframe,
      strategyId: override?.strategyId ?? strategyId,
      maxMonths: override?.maxMonths ?? (depthMode === 'full' ? 120 : undefined),
      initialCapital,
      commissionBps,
      slippageBps,
      costMultiplier,
      trainSplitPct,
      autoOptimize,
      optMetric,
      walkForwardWindows,
      mcIterations,
      ruinThresholdPct,
    };

    try {
      const enqueueResp = await fetch('/api/backtests/async', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const queued = (await enqueueResp.json()) as BacktestJobStatus & { error?: string };
      if (!enqueueResp.ok) throw new Error(queued.error || 'Error encolando backtest');

      setJob(queued);

      // Polling limpio del progreso real
      let attempts = 0;
      while (attempts < 180) {
        await new Promise((r) => setTimeout(r, 400));
        attempts += 1;
        const pollResp = await fetch(`/api/backtests/jobs/${encodeURIComponent(queued.jobId)}`);
        if (!pollResp.ok) throw new Error('Trabajo expirado o no encontrado.');
        const current = (await pollResp.json()) as BacktestJobStatus;
        setJob(current);

        if (current.status === 'completed' && current.result) {
          setResult(current.result);
          setRunning(false);
          return;
        }
        if (current.status === 'failed') {
          throw new Error(current.error || 'Error en motor cuantitativo');
        }
      }
      throw new Error('Tiempo de espera agotado en simulación.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fallo ejecutando simulación');
      setRunning(false);
    }
  };

  useEffect(() => {
    void runAsyncSimulation({
      symbol: initialSymbol,
      timeframe: initialTimeframe,
      strategyId: initialStrategyId,
    });
  }, []);

  const runComparison = async () => {
    if (compareIds.length === 0) return;
    setComparing(true);
    setError(null);
    try {
      const items = await Promise.all(
        compareIds.slice(0, 5).map(async (id, idx) => {
          const resp = await fetch('/api/backtest/live', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              symbol,
              timeframe,
              strategyId: id,
              maxMonths: depthMode === 'full' ? 120 : undefined,
              initialCapital,
              commissionBps,
              slippageBps,
              costMultiplier,
              trainSplitPct,
              autoOptimize,
              optMetric,
              walkForwardWindows,
              mcIterations: 500,
            }),
          });
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error || `Error comparando ${id}`);
          const res = json as LiveBacktestResponse;
          return {
            strategyId: id,
            label: res.strategy.name.split(' (')[0],
            color: COMPARE_COLORS[idx % COMPARE_COLORS.length],
            result: res,
          };
        }),
      );
      setCompareCurves(items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fallo ejecutando comparativa');
    } finally {
      setComparing(false);
    }
  };

  const handleSaveRun = () => {
    if (!result) return;
    setSavingRun(true);
    try {
      const items = addSavedBacktestLocal({
        name: `${result.strategy.name} · ${result.audit.symbol} ${result.audit.timeframe}`,
        symbol: result.audit.symbol,
        timeframe: result.audit.timeframe,
        strategyId: result.strategy.strategyId,
        strategyName: result.strategy.name,
        netSharpe: result.strategy.netSharpe,
        dsr: result.strategy.dsr,
        totalReturnPct: result.strategy.totalReturnPct,
        maxDrawdownPct: result.strategy.maxDrawdownPct,
        totalTrades: result.strategy.totalTrades,
        verdict: result.strategy.verdict,
        costMultiplier: result.configUsed?.costMultiplier ?? costMultiplier,
        optimizedParamScale: result.optimizedParamScale ?? 1,
      });
      setSavedRuns(items);
      onNotify?.(`Backtest guardado localmente: ${result.audit.symbol} ${result.audit.timeframe}`);
    } finally {
      setSavingRun(false);
    }
  };

  const handleDeleteSaved = (id: string) => {
    const items = deleteSavedBacktestLocal(id);
    setSavedRuns(items);
  };

  const handleExport = async (format: 'csv_summary' | 'csv_trades' | 'json') => {
    if (!result) return;
    const resp = await fetch('/api/backtest/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ format, result }),
    });
    if (!resp.ok) return;
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ext = format === 'json' ? 'json' : 'csv';
    const suffix = format === 'csv_trades' ? '_trades' : format === 'csv_summary' ? '_summary' : '';
    a.href = url;
    a.download = `${result.audit.symbol}_${result.audit.timeframe}_${result.strategy.strategyId}${suffix}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-slate-100">
            Laboratorio Walk-Forward, Estrés y Comparador
          </h1>
          <p className="text-sm text-slate-400">
            Ejecución asíncrona determinista (t → t+1), optimización causal In-Sample, CPCV/PBO, Monte Carlo con probabilidad de ruina y comparativa de hasta 5 curvas.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg max-w-full overflow-x-auto shrink-0">
          {[
            { id: 'single', label: 'Auditoría Individual' },
            { id: 'compare', label: 'Comparador (5x)' },
            { id: 'saved', label: `Guardados (${savedRuns.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setLabMode(t.id as 'single' | 'compare' | 'saved')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                labMode === t.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Barra principal de configuración */}
      {labMode !== 'saved' && (
        <div className="min-w-0 w-full p-4 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Criptoactivo (30)</label>
              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                className="w-full px-3 py-2 text-xs font-mono text-left bg-[#090D16] border border-slate-800 hover:border-sky-500/60 rounded-lg text-slate-100 flex items-center justify-between cursor-pointer"
              >
                <span>{symbol}</span>
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Temporalidad</label>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                className="w-full px-3 py-2 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
              >
                {overview.timeframes.map((tf) => (
                  <option key={tf} value={tf}>{tf}</option>
                ))}
              </select>
            </div>

            {labMode === 'single' ? (
              <div className="lg:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">Estrategia Cuantitativa</label>
                <select
                  value={strategyId}
                  onChange={(e) => setStrategyId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
                >
                  {overview.rankings.map((r) => (
                    <option key={r.strategyId} value={r.strategyId}>
                      #{r.rank} · {r.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="lg:col-span-2 text-xs text-slate-400 py-2">
                Seleccionadas para comparar: <span className="font-mono text-sky-300">{compareIds.length}/5</span>
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Profundidad</label>
              <select
                value={depthMode}
                onChange={(e) => setDepthMode(e.target.value as 'default' | 'full')}
                className="w-full px-3 py-2 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-200"
              >
                <option value="default">Ventana Óptima</option>
                <option value="full">100% Génesis</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="px-3 py-2 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
                title="Ajustar fricciones, Walk-Forward y Monte Carlo"
              >
                Ajustes
              </button>
              {labMode === 'single' ? (
                <button
                  type="button"
                  onClick={() => void runAsyncSimulation()}
                  disabled={running}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  {running ? 'Auditando...' : 'Ejecutar'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void runComparison()}
                  disabled={comparing || compareIds.length === 0}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  {comparing ? 'Comparando...' : 'Comparar'}
                </button>
              )}
            </div>
          </div>

          {showAdvanced && (
            <div className="pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Capital ($)</label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={initialCapital}
                  onChange={(e) => setInitialCapital(Number(e.target.value) || 100000)}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Comisión (bps)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={commissionBps}
                  onChange={(e) => setCommissionBps(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Slippage extra (bps)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={slippageBps}
                  onChange={(e) => setSlippageBps(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Estrés Costes</label>
                <select
                  value={costMultiplier}
                  onChange={(e) => setCostMultiplier(Number(e.target.value) as 1 | 1.5 | 2 | 3)}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                >
                  <option value={1}>1.0x (Real)</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2.0x</option>
                  <option value={3}>3.0x</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Split IS (%)</label>
                <input
                  type="number"
                  min={55}
                  max={85}
                  value={trainSplitPct}
                  onChange={(e) => setTrainSplitPct(Number(e.target.value) || 70)}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Folds WFO</label>
                <select
                  value={walkForwardWindows}
                  onChange={(e) => setWalkForwardWindows(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                >
                  {[2, 3, 4, 5, 6].map((w) => (
                    <option key={w} value={w}>{w} ventanas</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Métrica IS</label>
                <select
                  value={optMetric}
                  onChange={(e) => setOptMetric(e.target.value as 'sharpe' | 'sortino' | 'calmar')}
                  disabled={!autoOptimize}
                  className="w-full px-2.5 py-1.5 bg-[#090D16] border border-slate-800 rounded text-slate-100 disabled:opacity-40"
                >
                  <option value="sharpe">Sharpe</option>
                  <option value="sortino">Sortino</option>
                  <option value="calmar">Calmar</option>
                </select>
              </div>
              <div className="flex flex-col justify-between">
                <label className="text-[11px] text-slate-400">Umbral Ruina (%)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    max={50}
                    value={ruinThresholdPct}
                    onChange={(e) => setRuinThresholdPct(Number(e.target.value) || 20)}
                    className="w-16 px-2 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded text-slate-100"
                  />
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoOptimize}
                      onChange={(e) => setAutoOptimize(e.target.checked)}
                    />
                    Auto IS
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Barra de progreso asíncrona */}
          {running && job && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-sky-300">{job.stage}</span>
                <span className="font-mono tabular-nums text-slate-300">{job.progressPct}%</span>
              </div>
              <div className="h-1.5 bg-[#090D16] rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${job.progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* MODO INDIVIDUAL */}
      {labMode === 'single' && result && (
        <div className="w-full min-w-0 space-y-6">
          {/* Cabecera auditoría + acciones de guardado y exportación */}
          <div className="min-w-0 w-full p-4 bg-[#0F172A] border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-100">
                {result.audit.symbol} · {result.audit.timeframe} · {result.strategy.name}
              </div>
              <div className="font-mono tabular-nums text-slate-400">
                {result.audit.startUtc} → {result.audit.endUtc} · {result.audit.totalBars.toLocaleString('en-US')} velas · {result.audit.missingGaps} gaps
              </div>
              {result.optimizerNote && (
                <div className="text-[11px] text-sky-400">{result.optimizerNote}</div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveRun()}
                disabled={savingRun}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 rounded-lg cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                {savingRun ? 'Guardando...' : 'Guardar'}
              </button>
              <button
                type="button"
                onClick={() => void handleExport('csv_summary')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Resumen
              </button>
              <button
                type="button"
                onClick={() => void handleExport('csv_trades')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Trades
              </button>
              <button
                type="button"
                onClick={() => void handleExport('json')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
              >
                JSON
              </button>
            </div>
          </div>

          <div className="px-4 py-2.5 bg-amber-500/10 border border-amber-500/25 rounded-lg text-[11px] text-amber-200/90">
            <strong>Desempeño hipotético / simulado (Regla CFTC 4.41):</strong> Estos resultados no representan operaciones reales; las simulaciones históricas, Walk-Forward y Monte Carlo se diseñan con beneficio de retrospectiva y pueden diferir sustancialmente del trading real. Fines exclusivamente educativos y estadísticos, sin asesoría financiera.
          </div>

          <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg">
            <EquityCurveChart series={result.equitySeries} strategyName={result.strategy.name} />
          </div>

          {/* KPIs + In-Sample vs Out-of-Sample + Costes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">
                Estadísticos Auditados ({result.audit.symbol} · {result.audit.timeframe})
              </h3>
              <div className="grid grid-cols-3 gap-4 text-xs">
                {[
                  ['Retorno Neto', `${result.strategy.totalReturnPct >= 0 ? '+' : ''}${result.strategy.totalReturnPct.toFixed(1)}%`],
                  ['CAGR', `${result.strategy.cagrPct.toFixed(2)}%`],
                  ['Sharpe Neto', result.strategy.netSharpe.toFixed(2)],
                  ['DSR', result.strategy.dsr.toFixed(3)],
                  ['PSR', result.strategy.psr.toFixed(3)],
                  ['PBO (CPCV)', result.strategy.pbo.toFixed(3)],
                  ['Calmar', result.strategy.calmar.toFixed(2)],
                  ['Max DD', `-${result.strategy.maxDrawdownPct.toFixed(2)}%`],
                  ['t Newey-West', result.strategy.neweyWestT.toFixed(2)],
                  ['Profit Factor', result.strategy.profitFactor.toFixed(2)],
                  ['Win Rate', `${result.strategy.winRatePct.toFixed(1)}%`],
                  ['Trades / Drag', `${result.strategy.totalTrades} / ${result.strategy.feeDragPct.toFixed(1)}%`],
                ].map(([k, v]) => (
                  <div key={k} className="pb-2 border-b border-slate-800/70">
                    <div className="text-slate-400">{k}</div>
                    <div className="mt-0.5 font-mono font-semibold tabular-nums text-slate-100">{v}</div>
                  </div>
                ))}
              </div>
              <div className="text-xs text-slate-400">
                <strong className="text-slate-200">Veredicto:</strong> {result.strategy.verdict}
              </div>
            </div>

            <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-slate-100">
                Estrés de Fricciones (1x / 1.5x / 2x / 3x) y Choque Flash Crash
              </h3>
              <div className="w-full overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Escenario</th>
                      <th className="py-2 px-2 text-right">Retorno</th>
                      <th className="py-2 px-2 text-right">Sharpe</th>
                      <th className="py-2 px-2 text-right">Max DD</th>
                      <th className="py-2 pl-2 text-right">Cost Drag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {result.costComparison.map((c) => (
                      <tr key={c.multiplier}>
                        <td className="py-2 pr-3 font-sans font-medium text-slate-200">{c.multiplier}</td>
                        <td className="py-2 px-2 text-right text-slate-300">
                          {c.totalReturnPct >= 0 ? '+' : ''}{c.totalReturnPct.toFixed(1)}%
                        </td>
                        <td className={`py-2 px-2 text-right font-semibold ${c.netSharpe >= 0.6 ? 'text-emerald-400' : c.netSharpe < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                          {c.netSharpe.toFixed(2)}
                        </td>
                        <td className="py-2 px-2 text-right text-rose-400">-{c.maxDrawdownPct.toFixed(2)}%</td>
                        <td className="py-2 pl-2 text-right text-slate-400">{c.feeDragPct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pt-2 border-t border-slate-800 text-xs text-slate-400">
                Choque sintético Flash Crash (-18% / -22%):{' '}
                <span className="font-mono font-semibold text-slate-100">
                  {result.strategy.flashCrashReturnPct.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

          {/* Walk-Forward Multi-Fold + Split IS/OOS */}
          {result.inSampleMetrics && result.outOfSampleMetrics && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Validación Causal In-Sample vs. Out-of-Sample ({result.configUsed?.trainSplitPct ?? 70}% / {100 - (result.configUsed?.trainSplitPct ?? 70)}%)
                </h3>
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-sans">
                        <th className="py-2">Métrica</th>
                        <th className="py-2 text-right">In-Sample</th>
                        <th className="py-2 text-right text-sky-400">Out-of-Sample</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      <tr>
                        <td className="py-2 font-sans text-slate-400">Velas</td>
                        <td className="py-2 text-right text-slate-200">{result.inSampleMetrics.bars}</td>
                        <td className="py-2 text-right text-sky-300">{result.outOfSampleMetrics.bars}</td>
                      </tr>
                      <tr>
                        <td className="py-2 font-sans text-slate-400">Sharpe Neto</td>
                        <td className="py-2 text-right text-slate-200">{result.inSampleMetrics.netSharpe.toFixed(2)}</td>
                        <td className="py-2 text-right text-sky-300 font-semibold">{result.outOfSampleMetrics.netSharpe.toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 font-sans text-slate-400">Sortino</td>
                        <td className="py-2 text-right text-slate-200">{result.inSampleMetrics.sortino.toFixed(2)}</td>
                        <td className="py-2 text-right text-sky-300">{result.outOfSampleMetrics.sortino.toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td className="py-2 font-sans text-slate-400">Retorno Tramo</td>
                        <td className="py-2 text-right text-slate-200">{result.inSampleMetrics.totalReturnPct.toFixed(1)}%</td>
                        <td className="py-2 text-right text-sky-300">{result.outOfSampleMetrics.totalReturnPct.toFixed(1)}%</td>
                      </tr>
                      <tr>
                        <td className="py-2 font-sans text-slate-400">Max Drawdown</td>
                        <td className="py-2 text-right text-rose-400">-{result.inSampleMetrics.maxDrawdownPct.toFixed(2)}%</td>
                        <td className="py-2 text-right text-rose-400">-{result.outOfSampleMetrics.maxDrawdownPct.toFixed(2)}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-7 min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Desglose Walk-Forward Multi-Ventana ({result.walkForwardFolds?.length ?? 0} Folds)
                </h3>
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-sans">
                        <th className="py-2 pr-2">Fold</th>
                        <th className="py-2 px-2">Test OOS (Fechas)</th>
                        <th className="py-2 px-2 text-right">Escala</th>
                        <th className="py-2 px-2 text-right">IS Sharpe</th>
                        <th className="py-2 px-2 text-right">OOS Sharpe</th>
                        <th className="py-2 px-2 text-right">OOS Ret.</th>
                        <th className="py-2 pl-2 text-right">OOS DD</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {(result.walkForwardFolds ?? []).map((f) => (
                        <tr key={f.fold}>
                          <td className="py-2 pr-2 text-slate-300">W{f.fold}</td>
                          <td className="py-2 px-2 text-slate-400">{f.testStart} → {f.testEnd}</td>
                          <td className="py-2 px-2 text-right text-slate-300">{f.selectedParamScale.toFixed(2)}x</td>
                          <td className="py-2 px-2 text-right text-slate-300">{f.inSampleSharpe.toFixed(2)}</td>
                          <td className={`py-2 px-2 text-right font-semibold ${f.outOfSampleSharpe >= 0.5 ? 'text-emerald-400' : f.outOfSampleSharpe < 0 ? 'text-rose-400' : 'text-slate-200'}`}>
                            {f.outOfSampleSharpe.toFixed(2)}
                          </td>
                          <td className="py-2 px-2 text-right text-slate-200">
                            {f.outOfSampleReturnPct >= 0 ? '+' : ''}{f.outOfSampleReturnPct.toFixed(1)}%
                          </td>
                          <td className="py-2 pl-2 text-right text-rose-400">-{f.outOfSampleMaxDdPct.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Monte Carlo + Distribución real de trades */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg">
              <MonteCarloDistributionChart mc={result.strategy.monteCarlo} />
            </div>

            <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
              <h3 className="text-sm font-semibold text-slate-100">Distribución Real de Retornos por Trade</h3>
              <TradeDistributionChart trades={result.trades ?? []} />
            </div>
          </div>

          {/* Registro de operaciones cerradas reales */}
          {result.trades && result.trades.length > 0 && (
            <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  Registro Reciente de Operaciones ({result.trades.length} mostradas)
                </h3>
                <span className="text-xs text-slate-500">Precios reales de cierre y causalidad t → t+1</span>
              </div>
              <div className="w-full overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
                  <thead className="sticky top-0 bg-[#0F172A]">
                    <tr className="border-b border-slate-800 text-slate-400 font-sans">
                      <th className="py-2 pr-2">#</th>
                      <th className="py-2 px-2">Lado</th>
                      <th className="py-2 px-2">Entrada</th>
                      <th className="py-2 px-2">Salida</th>
                      <th className="py-2 px-2 text-right">Precio Ent.</th>
                      <th className="py-2 px-2 text-right">Precio Sal.</th>
                      <th className="py-2 px-2 text-right">Retorno</th>
                      <th className="py-2 pl-2 text-right">PnL ($)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {result.trades.slice().reverse().slice(0, 80).map((tr) => (
                      <tr key={tr.id}>
                        <td className="py-1.5 pr-2 text-slate-500">{tr.id}</td>
                        <td className={`py-1.5 px-2 font-semibold ${tr.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tr.side}
                        </td>
                        <td className="py-1.5 px-2 text-slate-400">{tr.entryDate}</td>
                        <td className="py-1.5 px-2 text-slate-400">{tr.exitDate}</td>
                        <td className="py-1.5 px-2 text-right text-slate-300">${tr.entryPrice.toFixed(2)}</td>
                        <td className="py-1.5 px-2 text-right text-slate-300">${tr.exitPrice.toFixed(2)}</td>
                        <td className={`py-1.5 px-2 text-right ${tr.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tr.returnPct >= 0 ? '+' : ''}{tr.returnPct.toFixed(2)}%
                        </td>
                        <td className={`py-1.5 pl-2 text-right ${tr.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {tr.pnlUsd >= 0 ? '+' : ''}${tr.pnlUsd.toFixed(0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODO COMPARADOR 5 CURVAS */}
      {labMode === 'compare' && (
        <div className="space-y-6">
          <div className="p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
            <div className="text-xs font-medium text-slate-300">
              Selecciona hasta 5 estrategias para comparar sobre {symbol} ({timeframe}):
            </div>
            <div className="flex flex-wrap gap-2">
              {overview.rankings.map((r) => {
                const selected = compareIds.includes(r.strategyId);
                return (
                  <button
                    key={r.strategyId}
                    type="button"
                    onClick={() => toggleCompareId(r.strategyId)}
                    className={`px-3 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-500/15 border-sky-500/50 text-sky-200'
                        : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    #{r.rank} {r.name.split(' (')[0]}
                  </button>
                );
              })}
            </div>
          </div>

          {compareCurves.length > 0 && (
            <>
              <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg">
                <ComparativeEquityChart curves={compareCurves} />
              </div>

              <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg">
                <div className="w-full overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Estrategia</th>
                      <th className="py-2 px-2 text-right">Sharpe</th>
                      <th className="py-2 px-2 text-right">DSR</th>
                      <th className="py-2 px-2 text-right">PBO</th>
                      <th className="py-2 px-2 text-right">Retorno</th>
                      <th className="py-2 px-2 text-right">Max DD</th>
                      <th className="py-2 px-2 text-right">Calmar</th>
                      <th className="py-2 pl-2 text-right">Trades</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                    {compareCurves.map((c) => (
                      <tr key={c.strategyId}>
                        <td className="py-2.5 pr-3 font-sans font-medium text-slate-100 flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ backgroundColor: c.color }} />
                          {c.result.strategy.name}
                        </td>
                        <td className="py-2.5 px-2 text-right text-emerald-400 font-semibold">{c.result.strategy.netSharpe.toFixed(2)}</td>
                        <td className="py-2.5 px-2 text-right text-slate-200">{c.result.strategy.dsr.toFixed(3)}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{c.result.strategy.pbo.toFixed(3)}</td>
                        <td className="py-2.5 px-2 text-right text-slate-200">{c.result.strategy.totalReturnPct.toFixed(1)}%</td>
                        <td className="py-2.5 px-2 text-right text-rose-400">-{c.result.strategy.maxDrawdownPct.toFixed(1)}%</td>
                        <td className="py-2.5 px-2 text-right text-slate-300">{c.result.strategy.calmar.toFixed(2)}</td>
                        <td className="py-2.5 pl-2 text-right text-slate-400">{c.result.strategy.totalTrades}</td>
                      </tr>
                    ))}
                  </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODO GUARDADOS */}
      {labMode === 'saved' && (
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Historial de Backtests Guardados ({savedRuns.length})
            </h2>
            <span className="text-[11px] text-slate-500">
              Almacenados únicamente en este navegador (privacidad por usuario)
            </span>
          </div>
          {savedRuns.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No hay simulaciones guardadas todavía. Ejecuta una auditoría individual y pulsa "Guardar".
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3">Nombre</th>
                    <th className="py-2 px-2">Par / TF</th>
                    <th className="py-2 px-2 text-right">Sharpe</th>
                    <th className="py-2 px-2 text-right">DSR</th>
                    <th className="py-2 px-2 text-right">Retorno</th>
                    <th className="py-2 px-2 text-right">Max DD</th>
                    <th className="py-2 pl-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {savedRuns.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3 font-medium text-slate-200">{s.name}</td>
                      <td className="py-2.5 px-2 font-mono text-slate-400">{s.symbol} · {s.timeframe}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-emerald-400">{s.netSharpe.toFixed(2)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-200">{s.dsr.toFixed(3)}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-200">{s.totalReturnPct.toFixed(1)}%</td>
                      <td className="py-2.5 px-2 text-right font-mono text-rose-400">-{s.maxDrawdownPct.toFixed(1)}%</td>
                      <td className="py-2.5 pl-2 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSymbol(s.symbol);
                            setTimeframe(s.timeframe);
                            setStrategyId(s.strategyId);
                            setLabMode('single');
                            void runAsyncSimulation({
                              symbol: s.symbol,
                              timeframe: s.timeframe,
                              strategyId: s.strategyId,
                            });
                          }}
                          className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                        >
                          Re-ejecutar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSaved(s.id)}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <AssetSelector
        open={selectorOpen}
        onClose={() => setSelectorOpen(false)}
        universe={overview.universe}
        selectedSymbol={symbol}
        onSelect={setSymbol}
        tickers={tickersData?.tickers}
      />
    </div>
  );
}
