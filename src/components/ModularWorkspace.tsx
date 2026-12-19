import { useEffect, useState } from 'react';
import { Columns2, Eye, EyeOff, GripVertical, RotateCcw } from 'lucide-react';
import {
  loadAlertsStoreLocal,
  loadSavedBacktestsLocal,
  loadWorkspaceModulesLocal,
  resetWorkspaceModulesLocal,
  saveWorkspaceModulesLocal,
} from '../utils/localPersistence';
import type {
  AlertEvent,
  AlertRule,
  BenchmarkOverviewPayload,
  LiveTickersResponse,
  SavedBacktestRecord,
  WorkspaceModule,
} from '../types';

interface ModularWorkspaceProps {
  overview: BenchmarkOverviewPayload;
  tickersData: LiveTickersResponse | null;
  onSelectStrategy: (strategyId: string) => void;
  onOpenLab: () => void;
}

export function ModularWorkspace({
  overview,
  tickersData,
  onSelectStrategy,
  onOpenLab,
}: ModularWorkspaceProps) {
  const [modules, setModules] = useState<WorkspaceModule[]>(() => loadWorkspaceModulesLocal());
  const [savedRuns, setSavedRuns] = useState<SavedBacktestRecord[]>(() => loadSavedBacktestsLocal());
  const [alerts, setAlerts] = useState<{ rules: AlertRule[]; events: AlertEvent[] }>(() => loadAlertsStoreLocal());
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  useEffect(() => {
    setModules(loadWorkspaceModulesLocal());
    setSavedRuns(loadSavedBacktestsLocal());
    setAlerts(loadAlertsStoreLocal());
  }, []);

  const persistModules = (next: WorkspaceModule[]) => {
    const saved = saveWorkspaceModulesLocal(next);
    setModules(saved);
  };

  const handleReset = () => {
    setModules(resetWorkspaceModulesLocal());
  };

  const toggleSpan = (id: string) => {
    void persistModules(
      modules.map((m) => (m.id === id ? { ...m, colSpan: m.colSpan === 2 ? 1 : 2 } : m)),
    );
  };

  const toggleVisible = (id: string) => {
    void persistModules(
      modules.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m)),
    );
  };

  const handleDrop = (targetIdx: number) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const copy = [...modules];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(targetIdx, 0, moved);
    setDragIdx(null);
    void persistModules(copy);
  };

  const renderWidgetBody = (mod: WorkspaceModule) => {
    switch (mod.type) {
      case 'live_watchlist':
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(tickersData?.tickers ?? []).slice(0, 8).map((t) => (
              <div key={t.symbol} className="p-3 bg-[#090D16] border border-slate-800 rounded-lg">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-100">{t.base}</span>
                  <span className={`font-mono tabular-nums ${t.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {t.change24hPct >= 0 ? '+' : ''}{t.change24hPct.toFixed(2)}%
                  </span>
                </div>
                <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-200">
                  ${t.price.toLocaleString('en-US', { maximumFractionDigits: t.price < 1 ? 5 : 2 })}
                </div>
              </div>
            ))}
          </div>
        );

      case 'top_strategies':
        return (
          <div className="divide-y divide-slate-800/70 text-xs">
            {overview.rankings.slice(0, 5).map((r) => (
              <button
                key={r.strategyId}
                type="button"
                onClick={() => onSelectStrategy(r.strategyId)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 px-2 rounded cursor-pointer"
              >
                <span className="truncate text-slate-200">
                  <span className="font-mono text-slate-500 mr-2">#{r.rank}</span>
                  {r.name.split(' (')[0]}
                </span>
                <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                  DSR {r.dsr.toFixed(3)} · Sh {r.netSharpe.toFixed(2)}
                </span>
              </button>
            ))}
          </div>
        );

      case 'saved_backtests':
        return savedRuns.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 space-y-2">
            <div>Aún no hay simulaciones guardadas.</div>
            <button
              type="button"
              onClick={onOpenLab}
              className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
            >
              Ir al Laboratorio para guardar tu primer backtest →
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70 text-xs max-h-56 overflow-y-auto">
            {savedRuns.slice(0, 6).map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="truncate">
                  <div className="font-medium text-slate-200 truncate">{s.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {s.symbol} · {s.timeframe} · {s.totalTrades} trades
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className={s.netSharpe >= 0.6 ? 'text-emerald-400' : 'text-slate-200'}>
                    Sh {s.netSharpe.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-rose-400">-{s.maxDrawdownPct.toFixed(1)}%</div>
                </div>
              </div>
            ))}
          </div>
        );

      case 'alerts_feed':
        return alerts.events.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            {alerts.rules.filter((r) => r.enabled).length} reglas activas · Sin disparos recientes.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70 text-xs max-h-56 overflow-y-auto">
            {alerts.events.slice(0, 5).map((ev) => (
              <div key={ev.id} className="py-2.5 space-y-0.5">
                <div className="text-slate-200">{ev.message}</div>
                <div className="text-[11px] font-mono text-slate-500">
                  {new Date(ev.triggeredAt).toISOString().replace('T', ' ').slice(0, 19)} UTC
                </div>
              </div>
            ))}
          </div>
        );

      case 'portfolio_combos':
        return (
          <div className="space-y-3 text-xs">
            {overview.portfolioCombos.map((c) => (
              <div key={c.comboId} className="p-3 bg-[#090D16] border border-slate-800 rounded-lg space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-100 truncate">{c.name}</span>
                  <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                    Sh {c.netSharpe.toFixed(2)}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] text-slate-400">
                  CAGR {c.cagrPct.toFixed(1)}% · Max DD -{c.maxDrawdownPct.toFixed(1)}% · Correl. {c.avgPairwiseCorrelation.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        );
    }
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-slate-100">
            Espacio de Trabajo Modular
          </h1>
          <p className="text-sm text-slate-400">
            Arrastra los paneles para reordenar, cambia ancho (1x/2x) o muestra/oculta bloques. Se guarda únicamente en tu navegador para aislar tus preferencias.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#0F172A] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer orden
          </button>
        </div>
      </div>

      {/* Chips de visibilidad rápida */}
      <div className="flex flex-wrap gap-2">
        {modules.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => toggleVisible(m.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-colors ${
              m.visible
                ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                : 'bg-[#0F172A] border-slate-800 text-slate-500'
            }`}
          >
            {m.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            {m.title.split(' (')[0]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {modules.map((mod, idx) =>
          !mod.visible ? null : (
            <div
              key={mod.id}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(idx)}
              className={`min-w-0 w-full p-5 bg-[#0F172A] border rounded-lg space-y-4 transition-colors ${
                mod.colSpan === 2 ? 'lg:col-span-2' : ''
              } ${dragIdx === idx ? 'border-sky-500/60 opacity-75' : 'border-slate-800'}`}
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2 text-slate-300">
                  <GripVertical className="w-4 h-4 text-slate-500 cursor-grab shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100">{mod.title}</h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleSpan(mod.id)}
                    title="Alternar ancho 1 o 2 columnas"
                    className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleVisible(mod.id)}
                    title="Ocultar módulo"
                    className="p-1.5 rounded text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {renderWidgetBody(mod)}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
