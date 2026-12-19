import { useEffect, useState } from 'react';
import { Bell, BellRing, Plus, Power, RefreshCw, Trash2 } from 'lucide-react';
import { loadAlertsStoreLocal, saveAlertsStoreLocal } from '../utils/localPersistence';
import type { AlertEvent, AlertRule, AlertRuleType, AssetInfo, Timeframe } from '../types';

interface AlertsMonitorViewProps {
  universe: AssetInfo[];
  timeframes: Timeframe[];
  onNotify?: (msg: string) => void;
}

const RULE_LABELS: Record<AlertRuleType, string> = {
  price_above: 'Precio Spot ≥',
  price_below: 'Precio Spot ≤',
  change_24h_abs_above: 'Movimiento 24h |%| ≥',
  rsi_below: 'RSI(14) Sobreventa ≤',
  rsi_above: 'RSI(14) Sobrecompra ≥',
};

export function AlertsMonitorView({ universe, timeframes, onNotify }: AlertsMonitorViewProps) {
  const [rules, setRules] = useState<AlertRule[]>(() => loadAlertsStoreLocal().rules);
  const [events, setEvents] = useState<AlertEvent[]>(() => loadAlertsStoreLocal().events);
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [type, setType] = useState<AlertRuleType>('rsi_below');
  const [threshold, setThreshold] = useState('30');
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [browserPush, setBrowserPush] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted',
  );

  const persistStore = (nextRules: AlertRule[], nextEvents: AlertEvent[]) => {
    const saved = saveAlertsStoreLocal({ rules: nextRules, events: nextEvents });
    setRules(saved.rules);
    setEvents(saved.events);
  };

  useEffect(() => {
    const stored = loadAlertsStoreLocal();
    setRules(stored.rules);
    setEvents(stored.events);
  }, []);

  const evaluateNow = async (silent = false) => {
    if (rules.every((r) => !r.enabled)) return;
    if (!silent) setEvaluating(true);
    try {
      const resp = await fetch('/api/alerts/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Error evaluando alertas');

      const updatedRules = Array.isArray(json.rules) ? (json.rules as AlertRule[]) : rules;
      const newlyTriggered = Array.isArray(json.newlyTriggered) ? (json.newlyTriggered as AlertEvent[]) : [];
      const mergedEvents = [...newlyTriggered, ...events].slice(0, 100);
      persistStore(updatedRules, mergedEvents);

      if (newlyTriggered.length > 0) {
        const first = newlyTriggered[0];
        onNotify?.(`Alerta disparada: ${first.message}`);
        if (browserPush && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('QuantAudit Alerta de Mercado', { body: first.message });
        }
      }
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : 'Fallo evaluando mercado');
    } finally {
      if (!silent) setEvaluating(false);
    }
  };

  // Auto-evaluación periódica cada 60s si hay reglas activas
  useEffect(() => {
    if (rules.every((r) => !r.enabled)) return;
    const timer = setInterval(() => {
      void evaluateNow(true);
    }, 60_000);
    return () => clearInterval(timer);
  }, [rules, events, browserPush]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const num = Number(threshold);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Introduce un umbral numérico positivo.');
      return;
    }
    if ((type === 'rsi_below' || type === 'rsi_above') && (num < 5 || num > 95)) {
      setError('Para alertas RSI el umbral debe estar entre 5 y 95.');
      return;
    }

    const rule: AlertRule = {
      id: `alr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      symbol,
      timeframe,
      type,
      threshold: num,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    persistStore([rule, ...rules], events);
    onNotify?.(`Regla guardada localmente para ${symbol}`);
  };

  const handleToggle = (id: string) => {
    const nextRules = rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    persistStore(nextRules, events);
  };

  const handleDelete = (id: string) => {
    const nextRules = rules.filter((r) => r.id !== id);
    persistStore(nextRules, events);
  };

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const res = await Notification.requestPermission();
    setBrowserPush(res === 'granted');
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-slate-100">
            Monitor de Alertas de Mercado en Tiempo Real
          </h1>
          <p className="text-sm text-slate-400">
            Reglas privadas guardadas en tu navegador y evaluadas contra cotizaciones OKX/Coinbase/Kraken y velas en vivo (solo informativo, no constituye señal de inversión).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof Notification !== 'undefined' && !browserPush && (
            <button
              type="button"
              onClick={() => void requestPushPermission()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#0F172A] border border-slate-800 rounded-lg text-slate-300 hover:text-white cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-sky-400" />
              Activar notificaciones
            </button>
          )}
          <button
            type="button"
            onClick={() => void evaluateNow(false)}
            disabled={evaluating || rules.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${evaluating ? 'animate-spin' : ''}`} />
            {evaluating ? 'Evaluando...' : 'Evaluar ahora'}
          </button>
        </div>
      </div>

      {/* Formulario nueva regla */}
      <form
        onSubmit={handleCreate}
        className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Par</label>
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
          >
            {universe.map((u) => (
              <option key={u.symbol} value={u.symbol}>{u.symbol}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Condición Real</label>
          <select
            value={type}
            onChange={(e) => {
              const next = e.target.value as AlertRuleType;
              setType(next);
              if (next === 'rsi_below') setThreshold('30');
              else if (next === 'rsi_above') setThreshold('70');
              else if (next === 'change_24h_abs_above') setThreshold('5');
              else setThreshold('95000');
            }}
            className="w-full px-3 py-2 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
          >
            {(Object.keys(RULE_LABELS) as AlertRuleType[]).map((k) => (
              <option key={k} value={k}>{RULE_LABELS[k]}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Temporalidad (para RSI)</label>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as Timeframe)}
            disabled={type !== 'rsi_below' && type !== 'rsi_above'}
            className="w-full px-3 py-2 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-100 disabled:opacity-40"
          >
            {timeframes.filter((t) => ['15m', '1h', '4h', '1d'].includes(t)).map((tf) => (
              <option key={tf} value={tf}>{tf}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Umbral</label>
          <input
            type="number"
            step="any"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-lg text-slate-100"
          />
        </div>

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Crear Alerta
        </button>
      </form>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lista de reglas */}
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Reglas Configuradas ({rules.length})</h2>
            <span className="text-[11px] text-slate-500">Auto-chequeo cada 60s</span>
          </div>

          {rules.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No hay reglas activas. Crea una condición arriba para vigilar precios o RSI en tiempo real.
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {rules.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-100">{r.symbol}</span>
                      <span className="text-slate-400">· {RULE_LABELS[r.type]} {r.threshold}</span>
                      {(r.type === 'rsi_below' || r.type === 'rsi_above') && (
                        <span className="font-mono text-sky-400">({r.timeframe})</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {r.lastObservedValue !== undefined
                        ? `Último valor medido: ${r.lastObservedValue}`
                        : 'Pendiente de primera evaluación'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleToggle(r.id)}
                      title={r.enabled ? 'Pausar alerta' : 'Activar alerta'}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        r.enabled
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                          : 'border-slate-800 bg-[#090D16] text-slate-500'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(r.id)}
                      title="Eliminar regla"
                      className="p-1.5 rounded-lg border border-slate-800 bg-[#090D16] text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Historial real de disparos */}
        <div className="min-w-0 w-full p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Historial de Disparos ({events.length})
            </h2>
          </div>

          {events.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Aún no se ha disparado ninguna condición en vivo.
            </div>
          ) : (
            <div className="divide-y divide-slate-800 max-h-[360px] overflow-y-auto pr-1">
              {events.map((ev) => (
                <div key={ev.id} className="py-3 space-y-1">
                  <div className="text-xs font-medium text-slate-200">{ev.message}</div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    {new Date(ev.triggeredAt).toISOString().replace('T', ' ').slice(0, 19)} UTC
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
