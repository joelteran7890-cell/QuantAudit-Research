import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileJson,
  Layers,
  Lock,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Terminal,
  Trash2,
  Unlock,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { AssetInfo, Timeframe } from '../types';
import {
  loadTermuxBotConfigLocal,
  loadTermuxBridgeUrlLocal,
  loadTermuxChecklistLocal,
  saveTermuxBotConfigLocal,
  saveTermuxBridgeUrlLocal,
  saveTermuxChecklistLocal,
} from '../utils/localPersistence';
import {
  ALLOWED_BOT_TIMEFRAMES,
  cloneTermuxConfig,
  DEFAULT_TERMUX_CONFIG,
  ENGINE_MODE_META,
  isValidBridgeUrl,
  parseAndSanitizeTermuxJson,
  QUANTAUDIT_STRATEGIES_CATALOG,
  TERMUX_GUIDE_PATH,
  TERMUX_PRESETS,
  TERMUX_SCRIPT_PATH,
  TERMUX_VERIFICATION_CHECKLIST,
  validateTermuxConfig,
  type BotEngineMode,
  type BotExecutionMode,
  type StrategyRole,
  type TermuxBotConfig,
  type TermuxComboBacktestResponse,
} from '../utils/termuxBotConfig';

interface TermuxBotViewProps {
  universe: AssetInfo[];
  onNotify?: (msg: string) => void;
}

type SubTabId = 'editor' | 'mixer' | 'json' | 'guide' | 'bridge';

interface BridgeStatusState {
  connected: boolean;
  checking: boolean;
  summary: string;
  logs: string;
  error: string | null;
  lastCheckedAt: string | null;
}

interface ComparisonEntry {
  id: string;
  label: string;
  engineMode: BotEngineMode;
  activeStrategies: number;
  symbol: string;
  timeframe: Timeframe;
  costMultiplier: number;
  metrics: TermuxComboBacktestResponse['metrics'];
  finalSignal: 'LONG' | 'SHORT' | 'FLAT';
}

const MODE_META: Record<BotExecutionMode, { label: string; cls: string; desc: string }> = {
  PAPER_SIGNAL: {
    label: 'PAPER_SIGNAL',
    cls: 'text-sky-300 bg-sky-500/15 border-sky-500/35',
    desc: 'Solo señales, Telegram y bitácora CSV. Sin envío de órdenes.',
  },
  BINANCE_DEMO_TESTNET: {
    label: 'BINANCE_DEMO_TESTNET',
    cls: 'text-amber-300 bg-amber-500/15 border-amber-500/35',
    desc: 'Pruebas en Testnet de Futuros USD-M (testnet.binancefuture.com).',
  },
  BINANCE_LIVE: {
    label: 'BINANCE_LIVE',
    cls: 'text-rose-300 bg-rose-500/15 border-rose-500/35',
    desc: 'Entorno real de Futuros USD-M. Protegido por doble candado.',
  },
};

const SIGNAL_BADGE: Record<'LONG' | 'SHORT' | 'FLAT', string> = {
  LONG: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
  SHORT: 'text-rose-300 bg-rose-500/15 border-rose-500/35',
  FLAT: 'text-slate-300 bg-slate-800 border-slate-700',
};

const ENGINE_MODES: BotEngineMode[] = [
  'MATRIX_V5_ONLY',
  'QUANTAUDIT_ONLY',
  'COMBINED_WEIGHTED',
  'COMBINED_FILTER',
  'COMBINED_CONFIRM_ALL',
];

const STRATEGY_PILLARS = ['Todas', ...Array.from(new Set(QUANTAUDIT_STRATEGIES_CATALOG.map((s) => s.pillar)))];

function CopyButton({
  text,
  label = 'Copiar',
  onCopied,
}: {
  text: string;
  label?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#090D16] border border-slate-700/80 hover:border-slate-600 rounded-md text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? 'Copiado' : label}
    </button>
  );
}

function ComboEquitySvg({ points }: { points: { date: string; equity: number; buyHold: number }[] }) {
  if (!points || points.length < 2) {
    return (
      <div className="h-44 flex items-center justify-center text-xs text-slate-500 bg-[#050810] border border-slate-800 rounded-lg">
        Sin datos suficientes para graficar la curva.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padL = 58;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const vals = points.flatMap((p) => [p.equity, p.buyHold]);
  let minVal = Math.min(...vals);
  let maxVal = Math.max(...vals);
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || maxVal - minVal < 1) {
    minVal = 95000;
    maxVal = 105000;
  } else {
    const pad = (maxVal - minVal) * 0.08;
    minVal -= pad;
    maxVal += pad;
  }

  const xOf = (idx: number) => padL + (idx / Math.max(1, points.length - 1)) * plotW;
  const yOf = (val: number) => padT + ((maxVal - val) / Math.max(1, maxVal - minVal)) * plotH;

  const eqPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.equity).toFixed(1)}`)
    .join(' ');
  const bhPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.buyHold).toFixed(1)}`)
    .join(' ');

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const v = minVal + (maxVal - minVal) * (1 - t);
    return { y: padT + plotH * t, label: `$${Math.round(v / 1000)}k` };
  });

  const firstDate = points[0].date.slice(0, 10);
  const midDate = points[Math.floor(points.length / 2)].date.slice(0, 10);
  const lastDate = points[points.length - 1].date.slice(0, 10);

  return (
    <div className="w-full min-w-0 bg-[#050810] border border-slate-800 rounded-lg p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px]">
        <div className="font-medium text-slate-300">Curva de Capital Simulada (Base $100k · Datos Reales)</div>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-300">
            <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
            Combinación Bot
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <span className="w-3 h-0.5 bg-slate-500 inline-block" />
            Buy &amp; Hold
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-full h-auto block touch-pan-y select-none"
        role="img"
        aria-label="Curva de capital de la combinación del bot frente a Buy and Hold"
      >
        {ticks.map((tk) => (
          <g key={tk.label + tk.y}>
            <line x1={padL} y1={tk.y} x2={width - padR} y2={tk.y} stroke="#1E293B" strokeDasharray="3 3" />
            <text x={padL - 8} y={tk.y + 3} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="monospace">
              {tk.label}
            </text>
          </g>
        ))}
        <path d={bhPath} fill="none" stroke="#64748B" strokeWidth="1.5" strokeDasharray="4 3" />
        <path d={eqPath} fill="none" stroke="#10B981" strokeWidth="2.2" />
        <text x={padL} y={height - 8} textAnchor="start" fontSize="10" fill="#64748B" fontFamily="monospace">
          {firstDate}
        </text>
        <text x={padL + plotW / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="#64748B" fontFamily="monospace">
          {midDate}
        </text>
        <text x={width - padR} y={height - 8} textAnchor="end" fontSize="10" fill="#64748B" fontFamily="monospace">
          {lastDate}
        </text>
      </svg>
    </div>
  );
}

export function TermuxBotView({ universe, onNotify }: TermuxBotViewProps) {
  const [subTab, setSubTab] = useState<SubTabId>('editor');
  const [config, setConfig] = useState<TermuxBotConfig>(() => loadTermuxBotConfigLocal());
  const [newSymbol, setNewSymbol] = useState('');
  const [newBufferKey, setNewBufferKey] = useState('');
  const [newBufferVal, setNewBufferVal] = useState('1.0');

  // Strategy Mixer & Real Evaluator state
  const [pillarFilter, setPillarFilter] = useState('Todas');
  const [simSymbol, setSimSymbol] = useState<string>(() => config.symbols[0] || 'BTCUSDT');
  const [simTimeframe, setSimTimeframe] = useState<Timeframe>(() =>
    ALLOWED_BOT_TIMEFRAMES.includes(config.timeframe) ? config.timeframe : '4h',
  );
  const [simCostMult, setSimCostMult] = useState<number>(1);
  const [simRunning, setSimRunning] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<TermuxComboBacktestResponse | null>(null);
  const [comparisons, setComparisons] = useState<ComparisonEntry[]>([]);
  const [compareLabel, setCompareLabel] = useState('');

  // Import JSON state
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Double-confirmation modal for LIVE mode
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [liveConfirmCheck, setLiveConfirmCheck] = useState(false);
  const [liveConfirmText, setLiveConfirmText] = useState('');

  // Checklist state (persisted per browser)
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => loadTermuxChecklistLocal());

  // Optional remote Termux bridge state (token stays strictly in memory only)
  const [bridgeUrl, setBridgeUrl] = useState<string>(() => loadTermuxBridgeUrlLocal());
  const [bridgeToken, setBridgeToken] = useState('');
  const [killConfirmOpen, setKillConfirmOpen] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatusState>({
    connected: false,
    checking: false,
    summary: '',
    logs: '',
    error: null,
    lastCheckedAt: null,
  });

  const validation = useMemo(() => validateTermuxConfig(config), [config]);
  const jsonOutput = useMemo(() => JSON.stringify(config, null, 2), [config]);

  const completedChecks = useMemo(
    () => TERMUX_VERIFICATION_CHECKLIST.filter((item) => Boolean(checklist[item.id])).length,
    [checklist],
  );

  const selectableSymbols = useMemo(() => {
    const merged = new Set<string>([...config.symbols, ...universe.map((u) => u.symbol)]);
    return Array.from(merged);
  }, [config.symbols, universe]);

  const filteredCatalog = useMemo(() => {
    if (pillarFilter === 'Todas') return QUANTAUDIT_STRATEGIES_CATALOG;
    return QUANTAUDIT_STRATEGIES_CATALOG.filter((item) => item.pillar === pillarFilter);
  }, [pillarFilter]);

  const slotById = useMemo(() => {
    const map = new Map<string, TermuxBotConfig['quantaudit_strategies'][number]>();
    for (const s of config.quantaudit_strategies) {
      map.set(s.id, s);
    }
    return map;
  }, [config.quantaudit_strategies]);

  const updateConfig = (next: TermuxBotConfig) => {
    setConfig(next);
    saveTermuxBotConfigLocal(next);
  };

  const applyPreset = (presetConfig: TermuxBotConfig, name: string) => {
    const next = cloneTermuxConfig(presetConfig);
    updateConfig(next);
    setSimSymbol(next.symbols[0] || 'BTCUSDT');
    setSimTimeframe(next.timeframe);
    onNotify?.(`Preset aplicado: ${name}`);
  };

  const handleReset = () => {
    const next = cloneTermuxConfig(DEFAULT_TERMUX_CONFIG);
    updateConfig(next);
    setSimSymbol(next.symbols[0] || 'BTCUSDT');
    setSimTimeframe(next.timeframe);
    onNotify?.('Configuración restablecida al modo base PAPER_SIGNAL (sin envío de órdenes).');
  };

  const updateStrategySlot = (
    id: string,
    patch: Partial<TermuxBotConfig['quantaudit_strategies'][number]>,
  ) => {
    const nextSlots = QUANTAUDIT_STRATEGIES_CATALOG.map((item) => {
      const existing = slotById.get(item.id) ?? {
        id: item.id,
        enabled: false,
        weight: 20,
        param_scale: 1.0,
        role: 'signal' as StrategyRole,
      };
      return item.id === id ? { ...existing, ...patch } : existing;
    });
    updateConfig({ ...config, quantaudit_strategies: nextSlots });
  };

  const handleQuickSelectStrategies = (mode: 'top3' | 'all_filter' | 'none') => {
    const top3Ids = new Set(['cta_multiscale', 'deepm_evar', 'qubo_qaoa_rebalance']);
    const nextSlots = QUANTAUDIT_STRATEGIES_CATALOG.map((item) => {
      const existing = slotById.get(item.id) ?? {
        id: item.id,
        enabled: false,
        weight: 20,
        param_scale: 1.0,
        role: 'signal' as StrategyRole,
      };
      if (mode === 'top3') {
        return {
          ...existing,
          enabled: top3Ids.has(item.id),
          weight: item.id === 'cta_multiscale' || item.id === 'deepm_evar' ? 35 : item.id === 'qubo_qaoa_rebalance' ? 30 : existing.weight,
          role: top3Ids.has(item.id) ? ('signal' as StrategyRole) : existing.role,
        };
      }
      if (mode === 'all_filter') {
        return existing.enabled ? { ...existing, role: 'filter' as StrategyRole } : existing;
      }
      return { ...existing, enabled: false };
    });
    updateConfig({ ...config, quantaudit_strategies: nextSlots });
    if (mode === 'top3') onNotify?.('Top 3 activado: CTA Multiescala, DeePM EVaR y QUBO/QAOA.');
    if (mode === 'all_filter') onNotify?.('Estrategias activas convertidas en modo filtro.');
    if (mode === 'none') onNotify?.('Se desactivaron las 13 estrategias QuantAudit.');
  };

  const handleRunSimulation = async () => {
    setSimError(null);
    setSimRunning(true);
    try {
      const resp = await fetch('/api/termux/evaluate-combo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: simSymbol,
          timeframe: simTimeframe,
          costMultiplier: simCostMult,
          config: {
            prob_min: config.prob_min,
            ensemble: config.ensemble,
            quantaudit_strategies: config.quantaudit_strategies,
            indicators: config.indicators,
            weights: config.weights,
            filters: config.filters,
          },
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || `HTTP ${resp.status} al evaluar la combinación.`);
      }
      setSimResult(data as TermuxComboBacktestResponse);
      onNotify?.(`Simulación real completada: ${simSymbol} ${simTimeframe} (${simCostMult}x costos).`);
    } catch (e) {
      setSimError(
        e instanceof Error
          ? e.message
          : 'No se pudo completar la simulación con datos reales.',
      );
    } finally {
      setSimRunning(false);
    }
  };

  const handleSaveComparison = () => {
    if (!simResult) return;
    const enabledCount = config.quantaudit_strategies.filter((s) => s.enabled).length;
    const autoLabel = `${ENGINE_MODE_META[simResult.engineMode].short} · ${enabledCount} est.`;
    const entry: ComparisonEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: compareLabel.trim() || autoLabel,
      engineMode: simResult.engineMode,
      activeStrategies: enabledCount,
      symbol: simResult.audit.symbol,
      timeframe: simResult.audit.timeframe,
      costMultiplier: simResult.costMultiplier,
      metrics: simResult.metrics,
      finalSignal: simResult.snapshot.finalSignal,
    };
    setComparisons((prev) => [entry, ...prev].slice(0, 12));
    setCompareLabel('');
    onNotify?.('Combinación añadida a la tabla comparativa de esta sesión.');
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonOutput], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'strategy_config.json';
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Descargado strategy_config.json');
  };

  const handleModeChange = (target: BotExecutionMode) => {
    if (target === 'BINANCE_LIVE') {
      setLiveConfirmCheck(false);
      setLiveConfirmText('');
      setLiveModalOpen(true);
      return;
    }
    updateConfig({ ...config, mode: target, allow_live_orders: false });
    onNotify?.(`Modo actualizado a ${target} (órdenes reales bloqueadas).`);
  };

  const confirmLiveMode = () => {
    if (!liveConfirmCheck || liveConfirmText.trim().toUpperCase() !== 'LIVE') return;
    updateConfig({ ...config, mode: 'BINANCE_LIVE', allow_live_orders: true });
    setLiveModalOpen(false);
    setLiveConfirmCheck(false);
    setLiveConfirmText('');
    onNotify?.('Modo BINANCE_LIVE desbloqueado en JSON. Úsalo con extrema precaución en Termux.');
  };

  const addSymbol = (raw?: string) => {
    const sym = (raw ?? newSymbol).trim().toUpperCase();
    if (!/^[A-Z0-9]{4,16}$/.test(sym)) return;
    if (!config.symbols.includes(sym)) {
      updateConfig({ ...config, symbols: [...config.symbols, sym] });
    }
    setNewSymbol('');
  };

  const removeSymbol = (sym: string) => {
    if (config.symbols.length <= 1) return;
    updateConfig({ ...config, symbols: config.symbols.filter((s) => s !== sym) });
  };

  const addBuffer = () => {
    const key = newBufferKey.trim().toUpperCase();
    const val = Number(newBufferVal);
    if (!key || !Number.isFinite(val) || val < 0) return;
    updateConfig({
      ...config,
      filters: {
        ...config.filters,
        symbol_buffers: { ...config.filters.symbol_buffers, [key]: val },
      },
    });
    setNewBufferKey('');
    setNewBufferVal('1.0');
  };

  const removeBuffer = (key: string) => {
    const nextBuffers = { ...config.filters.symbol_buffers };
    delete nextBuffers[key];
    updateConfig({
      ...config,
      filters: { ...config.filters, symbol_buffers: nextBuffers },
    });
  };

  const handleImportJson = (raw: string) => {
    setImportError(null);
    setImportNotice(null);
    if (!raw.trim()) {
      setImportError('Pega un JSON válido o selecciona un archivo strategy_config.json.');
      return;
    }
    const res = parseAndSanitizeTermuxJson(raw);
    if (res.error || !res.config) {
      setImportError(res.error ?? 'No se pudo importar el archivo.');
      return;
    }
    updateConfig(res.config);
    if (res.strippedSecrets.length > 0) {
      setImportNotice(
        `Configuración importada, pero se ignoraron claves sensibles detectadas: ${res.strippedSecrets.join(', ')}. Guárdalas solo en .env en Termux.`,
      );
    } else {
      setImportNotice('Configuración importada y validada correctamente (incluyendo ensamble y estrategias).');
    }
    onNotify?.('strategy_config.json importado al editor.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      handleImportJson(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toggleChecklist = (id: string) => {
    const next = { ...checklist, [id]: !checklist[id] };
    setChecklist(next);
    saveTermuxChecklistLocal(next);
  };

  const bridgeHeaders = (): HeadersInit => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (bridgeToken.trim()) {
      headers.Authorization = `Bearer ${bridgeToken.trim()}`;
    }
    return headers;
  };

  const handleCheckBridge = async () => {
    const cleaned = bridgeUrl.trim().replace(/\/+$/, '');
    saveTermuxBridgeUrlLocal(cleaned);
    if (!isValidBridgeUrl(cleaned)) {
      setBridgeStatus((prev) => ({
        ...prev,
        connected: false,
        checking: false,
        error: 'Introduce una URL válida que empiece por http:// o https://.',
      }));
      return;
    }

    setBridgeStatus((prev) => ({ ...prev, checking: true, error: null }));
    try {
      const statusResp = await fetch(`${cleaned}/status`, { headers: bridgeHeaders() });
      if (!statusResp.ok) throw new Error(`HTTP ${statusResp.status} en /status`);
      const statusText = await statusResp.text();

      let logsText = '';
      try {
        const logsResp = await fetch(`${cleaned}/logs`, { headers: bridgeHeaders() });
        if (logsResp.ok) logsText = await logsResp.text();
      } catch {
        // Optional endpoint
      }

      setBridgeStatus({
        connected: true,
        checking: false,
        summary: statusText.slice(0, 1200),
        logs: logsText.slice(0, 3000),
        error: null,
        lastCheckedAt: new Date().toLocaleTimeString('es-ES'),
      });
      onNotify?.('Puente Termux conectado correctamente.');
    } catch (e) {
      setBridgeStatus({
        connected: false,
        checking: false,
        summary: '',
        logs: '',
        error: e instanceof Error
          ? `Sin conexión al puente (${e.message}). El modo offline / export-import sigue operativo.`
          : 'Sin conexión al puente Termux. Verifica CORS, túnel HTTPS o estado de la API.',
        lastCheckedAt: new Date().toLocaleTimeString('es-ES'),
      });
    }
  };

  const handleRemoteKill = async () => {
    const cleaned = bridgeUrl.trim().replace(/\/+$/, '');
    if (!isValidBridgeUrl(cleaned)) return;
    setKillConfirmOpen(false);
    try {
      const resp = await fetch(`${cleaned}/kill`, {
        method: 'POST',
        headers: bridgeHeaders(),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      onNotify?.('Señal de parada (kill-switch) enviada al puente Termux.');
      await handleCheckBridge();
    } catch (e) {
      setBridgeStatus((prev) => ({
        ...prev,
        error: e instanceof Error ? `Fallo al enviar kill-switch: ${e.message}` : 'Fallo enviando kill-switch.',
      }));
    }
  };

  // Dynamic Termux command blocks
  const cmdPrepare = `pkg update -y && pkg upgrade -y
pkg install -y python termux-api tmux nano
mkdir -p ~/bot_matriz_v5 && cd ~/bot_matriz_v5`;

  const cmdConfigHeredoc = `cat << 'EOF' > ~/bot_matriz_v5/strategy_config.json
${jsonOutput}
EOF`;

  const cmdEnv = `cat << 'EOF' > ~/bot_matriz_v5/.env
export TELEGRAM_TOKEN="TU_TOKEN_DE_TELEGRAM"
export TELEGRAM_CHAT_ID="TU_CHAT_ID"
export BINANCE_API_KEY="TU_API_KEY_DEMO_O_TESTNET"
export BINANCE_SECRET_KEY="TU_SECRET_KEY_DEMO_O_TESTNET"
EOF`;

  const cmdInstall = `pip install --upgrade pip
pip install numpy pandas requests`;

  const cmdRun = `termux-wake-lock
tmux new -s matriz_v5
cd ~/bot_matriz_v5 && set -a && source .env && set +a && python bot_matriz_v5_termux.py`;

  const cmdManage = `# Salir sin detener el bot: Ctrl + b, luego d
tmux attach -t matriz_v5
tail -f ~/bot_matriz_v5/bot_v5_live.log
# Detener: entra a la sesión y presiona Ctrl + c`;

  const modeInfo = MODE_META[config.mode];
  const engineMeta = ENGINE_MODE_META[config.ensemble.engine_mode];

  return (
    <div className="w-full min-w-0 space-y-6">
      {/* Cabecera unificada */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 font-medium">
              <Terminal className="w-3.5 h-3.5" />
              Runner único: Termux (Android)
            </span>
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border font-mono text-[11px] font-semibold ${modeInfo.cls}`}>
              {config.mode === 'BINANCE_LIVE' && config.allow_live_orders ? (
                <Unlock className="w-3 h-3" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              {modeInfo.label}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-sky-500/30 bg-sky-500/10 text-sky-300 font-mono text-[11px]">
              <Layers className="w-3 h-3" />
              {engineMeta.short} · {validation.enabledStrategiesCount}/13 est.
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Bot Matriz V5 + 13 Estrategias — Editor, Simulador Demo y Termux
          </h1>
          <p className="text-sm text-slate-400 max-w-3xl">
            Combina o reemplaza la lógica editable de <strong className="text-slate-200">Matriz V5</strong> con las <strong className="text-slate-200">13 estrategias reales de QuantAudit</strong>, valida cada mezcla en datos históricos reales y expórtala a <strong className="text-slate-200">Termux (Android)</strong> para pruebas Demo/Testnet 24/7.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CopyButton
            text={jsonOutput}
            label="Copiar JSON"
            onCopied={() => onNotify?.('strategy_config.json copiado al portapapeles.')}
          />
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar JSON
          </button>
          <a
            href={TERMUX_SCRIPT_PATH}
            download="bot_matriz_v5_termux.py"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0F172A] border border-slate-700/80 hover:border-sky-500/60 text-slate-200 hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <FileCode2 className="w-3.5 h-3.5 text-sky-400" />
            Descargar .py
          </a>
        </div>
      </div>

      {/* Tira KPI de estado rápido */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="min-w-0 p-3.5 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Activos y Temporalidad</div>
          <div className="mt-1 text-sm font-mono font-semibold text-slate-100 truncate">
            {config.symbols.join(', ')}
          </div>
          <div className="text-[11px] font-mono text-sky-400 mt-0.5">
            TF {config.timeframe} · Ciclo {config.poll_seconds}s
          </div>
        </div>

        <div className="min-w-0 p-3.5 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Motor de Ensamble Activo</div>
          <div className="mt-1 text-sm font-semibold text-sky-300 truncate">
            {engineMeta.short}
          </div>
          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
            {validation.enabledStrategiesCount}/13 QuantAudit · Peso total {validation.totalEnsembleWeight}
          </div>
        </div>

        <div className="min-w-0 p-3.5 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Relación Beneficio / Riesgo Base</div>
          <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-emerald-400">
            1 : {validation.impliedRrr.toFixed(2)}
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            SL {config.filters.sl_atr_mult}x · TP {config.filters.tp_atr_mult}x ATR
          </div>
        </div>

        <div className="min-w-0 p-3.5 bg-[#0F172A] border border-slate-800 rounded-lg">
          <div className="text-[11px] text-slate-400">Estado de Validación</div>
          <div className={`mt-1 text-sm font-semibold flex items-center gap-1.5 ${validation.valid ? 'text-emerald-400' : 'text-rose-400'}`}>
            {validation.valid ? <ShieldCheck className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
            <span>{validation.valid ? 'Listo para Termux' : `${validation.errors.length} error(es)`}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {validation.warnings.length} advertencia(s) · {completedChecks}/{TERMUX_VERIFICATION_CHECKLIST.length} checks
          </div>
        </div>
      </div>

      {/* Sub-navegación interna intuitiva (5 pasos dentro de una sola sección) */}
      <div className="w-full overflow-x-auto">
        <div className="inline-flex items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg min-w-max">
          {[
            { id: 'editor' as SubTabId, label: '1. Configurar', icon: Sliders },
            { id: 'mixer' as SubTabId, label: '2. Estrategias (13) & Mezcla', icon: Layers },
            { id: 'json' as SubTabId, label: '3. Exportar / Importar JSON', icon: FileJson },
            { id: 'guide' as SubTabId, label: '4. Guía Termux & Script', icon: Terminal },
            { id: 'bridge' as SubTabId, label: '5. Puente & Checklist', icon: Wifi },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== TAB 1: CONFIGURAR ==================== */}
      {subTab === 'editor' && (
        <div className="w-full min-w-0 space-y-6">
          {/* Alertas de validación */}
          {(validation.errors.length > 0 || validation.warnings.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {validation.errors.length > 0 && (
                <div className="min-w-0 p-4 bg-rose-500/10 border border-rose-500/35 rounded-lg space-y-1.5 text-xs">
                  <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    Errores que debes corregir antes de exportar
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-rose-200/90">
                    {validation.errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
              {validation.warnings.length > 0 && (
                <div className="min-w-0 p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-1.5 text-xs">
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Advertencias técnicas
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-amber-200/90">
                    {validation.warnings.map((warn) => (
                      <li key={warn}>{warn}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Acceso rápido al mezclador de 13 estrategias */}
          <div className="min-w-0 p-4 bg-[#0F172A] border border-sky-500/30 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-100">
                <Layers className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Ensamble actual: {engineMeta.label}</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                  {validation.enabledStrategiesCount} / 13 activas
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{engineMeta.desc}</p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('mixer')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Editar 13 Estrategias y Simular</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Presets rápidos */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Presets Listos para Usar</h2>
                <p className="text-xs text-slate-400">
                  Carga una configuración base (clásica, híbrida o solo QuantAudit) y ajústala antes de simular y exportar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-800 hover:border-slate-700 rounded-md text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {TERMUX_PRESETS.map((preset) => {
                const enabledCount = preset.config.quantaudit_strategies.filter((s) => s.enabled).length;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.config, preset.name)}
                    className="min-w-0 p-3.5 text-left bg-[#090D16] border border-slate-800 hover:border-sky-500/50 rounded-lg space-y-1.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 truncate">{preset.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 shrink-0">
                        {preset.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{preset.description}</p>
                    <div className="text-[10px] font-mono text-emerald-400/90 pt-0.5">
                      {ENGINE_MODE_META[preset.config.ensemble.engine_mode].short} · {enabledCount} est. · {preset.config.timeframe}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bloque 1: Modo + Seguridad + Símbolos */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">Modo de Ejecución y Candado de Seguridad</h2>
              <div className="space-y-2">
                {(['PAPER_SIGNAL', 'BINANCE_DEMO_TESTNET', 'BINANCE_LIVE'] as BotExecutionMode[]).map((m) => {
                  const active = config.mode === m;
                  const meta = MODE_META[m];
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleModeChange(m)}
                      className={`w-full p-3 text-left rounded-lg border transition-colors cursor-pointer ${
                        active ? `${meta.cls}` : 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono font-semibold">
                        <span>{meta.label}</span>
                        {m === 'BINANCE_LIVE' && !config.allow_live_orders && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-sans text-slate-400">
                            <Lock className="w-3 h-3" /> Bloqueado
                          </span>
                        )}
                        {active && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">{meta.desc}</p>
                    </button>
                  );
                })}
              </div>
              <div className="p-3 bg-[#090D16] border border-slate-800 rounded-lg text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>Campo de seguridad <code className="text-slate-200">allow_live_orders</code></span>
                <span className={`font-mono font-semibold ${config.allow_live_orders ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {String(config.allow_live_orders)}
                </span>
              </div>
            </div>

            {/* Símbolos y buffers SL por activo */}
            <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">Activos Monitoreados y Buffers SL por Par</h2>
              <div className="flex flex-wrap gap-2">
                {config.symbols.map((sym) => (
                  <span
                    key={sym}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono bg-[#090D16] border border-slate-700 rounded-md text-slate-100"
                  >
                    {sym}
                    <button
                      type="button"
                      onClick={() => removeSymbol(sym)}
                      disabled={config.symbols.length <= 1}
                      aria-label={`Quitar ${sym}`}
                      className="text-slate-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSymbol}
                  onChange={(e) => setNewSymbol(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSymbol();
                    }
                  }}
                  placeholder="Añadir par (ej. ETHUSDT)"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => addSymbol()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Añadir
                </button>
              </div>
              {universe.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {universe.slice(0, 8).map((u) => (
                    <button
                      key={u.symbol}
                      type="button"
                      onClick={() => addSymbol(u.symbol)}
                      className="px-2 py-0.5 text-[10px] font-mono rounded border border-slate-800 bg-[#090D16] text-slate-400 hover:text-sky-300 hover:border-sky-500/40 cursor-pointer"
                    >
                      + {u.symbol}
                    </button>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-slate-800 space-y-2.5">
                <div className="text-xs font-medium text-slate-300">Buffer mínimo SL por símbolo (<code className="text-sky-300">symbol_buffers</code>)</div>
                <div className="space-y-1.5">
                  {Object.entries(config.filters.symbol_buffers).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#090D16] border border-slate-800 rounded-md text-xs font-mono">
                      <span className="text-slate-200">{k}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-emerald-400">{v}</span>
                        <button
                          type="button"
                          onClick={() => removeBuffer(k)}
                          className="text-slate-500 hover:text-rose-400 cursor-pointer"
                          aria-label={`Eliminar buffer ${k}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  <input
                    type="text"
                    value={newBufferKey}
                    onChange={(e) => setNewBufferKey(e.target.value.toUpperCase())}
                    placeholder="Prefijo (ETH)"
                    className="col-span-2 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={newBufferVal}
                    onChange={(e) => setNewBufferVal(e.target.value)}
                    placeholder="Valor"
                    className="col-span-2 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={addBuffer}
                    className="px-2 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bloque 2: Ciclo, Riesgo e Indicadores */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">Ejecución, Riesgo y Seguimiento CSV</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Temporalidad</span>
                  <select
                    value={config.timeframe}
                    onChange={(e) => updateConfig({ ...config, timeframe: e.target.value as Timeframe })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  >
                    {ALLOWED_BOT_TIMEFRAMES.map((tf) => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Ciclo (seg)</span>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={config.poll_seconds}
                    onChange={(e) => updateConfig({ ...config, poll_seconds: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Prob. mínima (%)</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={config.prob_min}
                    onChange={(e) => updateConfig({ ...config, prob_min: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Riesgo / trade (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.1}
                    max={10}
                    value={config.risk_per_trade_pct}
                    onChange={(e) => updateConfig({ ...config, risk_per_trade_pct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Pérdida máx. diaria (%)</span>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={30}
                    value={config.max_daily_loss_pct}
                    onChange={(e) => updateConfig({ ...config, max_daily_loss_pct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Velas tracker CSV</span>
                  <input
                    type="number"
                    min={50}
                    max={1000}
                    value={config.tracker_kline_limit}
                    onChange={(e) => updateConfig({ ...config, tracker_kline_limit: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Decimales precio</span>
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={config.price_decimals}
                    onChange={(e) => updateConfig({ ...config, price_decimals: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">SL (× ATR)</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.2}
                    value={config.filters.sl_atr_mult}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, sl_atr_mult: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">TP (× ATR)</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.2}
                    value={config.filters.tp_atr_mult}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, tp_atr_mult: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Range LB</span>
                  <input
                    type="number"
                    min={3}
                    value={config.filters.range_lookback}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, range_lookback: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Range ATR×</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.2}
                    value={config.filters.range_atr_mult}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, range_atr_mult: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">Sweep LB</span>
                  <input
                    type="number"
                    min={3}
                    value={config.filters.sweep_lookback}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, sweep_lookback: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] text-slate-400">POC ATR×</span>
                  <input
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={config.filters.poc_atr_mult}
                    onChange={(e) =>
                      updateConfig({
                        ...config,
                        filters: { ...config.filters, poc_atr_mult: Number(e.target.value) },
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                  />
                </label>
              </div>
              <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.telegram.enabled}
                    onChange={(e) =>
                      updateConfig({ ...config, telegram: { ...config.telegram, enabled: e.target.checked } })
                    }
                  />
                  Telegram activo
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.telegram.send_startup}
                    onChange={(e) =>
                      updateConfig({ ...config, telegram: { ...config.telegram, send_startup: e.target.checked } })
                    }
                  />
                  Aviso inicio
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.telegram.send_updates}
                    onChange={(e) =>
                      updateConfig({ ...config, telegram: { ...config.telegram, send_updates: e.target.checked } })
                    }
                  />
                  Updates TP/SL
                </label>
              </div>
            </div>

            {/* Indicadores */}
            <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
              <h2 className="text-sm font-semibold text-slate-100">Indicadores Técnicos de Matriz V5 (Vela Cerrada)</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                {[
                  { key: 'ema_fast', label: 'EMA Rápida', step: '1' },
                  { key: 'ema_slow', label: 'EMA Lenta', step: '1' },
                  { key: 'rsi_period', label: 'RSI Periodo', step: '1' },
                  { key: 'macd_fast', label: 'MACD Rápida', step: '1' },
                  { key: 'macd_slow', label: 'MACD Lenta', step: '1' },
                  { key: 'macd_signal', label: 'MACD Señal', step: '1' },
                  { key: 'vol_lookback', label: 'Vol. Lookback', step: '1' },
                  { key: 'vol_multiplier', label: 'Vol. Mult. (×)', step: '0.1' },
                  { key: 'atr_period', label: 'ATR Periodo', step: '1' },
                  { key: 'poc_bins', label: 'POC Bins', step: '1' },
                  { key: 'poc_lookback', label: 'POC Lookback', step: '5' },
                ].map((field) => {
                  const k = field.key as keyof TermuxBotConfig['indicators'];
                  return (
                    <label key={field.key} className="space-y-1">
                      <span className="block text-[11px] text-slate-400">{field.label}</span>
                      <input
                        type="number"
                        step={field.step}
                        value={config.indicators[k]}
                        onChange={(e) =>
                          updateConfig({
                            ...config,
                            indicators: { ...config.indicators, [k]: Number(e.target.value) },
                          })
                        }
                        className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                      />
                    </label>
                  );
                })}
              </div>
              <label className="block space-y-1 text-xs pt-2 border-t border-slate-800">
                <span className="block text-[11px] text-slate-400">Buffer SL por defecto (<code className="text-sky-300">default_buffer_sl</code>)</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={config.filters.default_buffer_sl}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      filters: { ...config.filters, default_buffer_sl: Number(e.target.value) },
                    })
                  }
                  className="w-full sm:w-48 px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                />
              </label>
            </div>
          </div>

          {/* Bloque 3: Pesos de confluencia */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Pesos de la Matriz de Confluencia V5</h2>
                <p className="text-xs text-slate-400">
                  Puntaje acotado 0–100. Pilares base: <span className="font-mono text-slate-200">{validation.pillarSum}</span> · Bonus estructurales: <span className="font-mono text-sky-300">{validation.bonusSum}</span>.
                </p>
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded bg-[#090D16] border border-slate-800 text-emerald-400">
                Umbral actual: {config.prob_min}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
              {[
                { key: 'pillar_ema_price', label: 'Pilar Precio/EMA' },
                { key: 'pillar_ema_trend', label: 'Pilar Tend. EMA' },
                { key: 'pillar_rsi', label: 'Pilar RSI' },
                { key: 'pillar_macd', label: 'Pilar MACD' },
                { key: 'pillar_volume', label: 'Pilar Volumen' },
                { key: 'bonus_sweep', label: 'Bonus Sweep' },
                { key: 'bonus_fvg', label: 'Bonus FVG' },
                { key: 'bonus_poc', label: 'Bonus POC' },
              ].map((item) => {
                const k = item.key as keyof TermuxBotConfig['weights'];
                return (
                  <label key={item.key} className="space-y-1">
                    <span className="block text-[11px] text-slate-400 truncate">{item.label}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={config.weights[k]}
                      onChange={(e) =>
                        updateConfig({
                          ...config,
                          weights: { ...config.weights, [k]: Number(e.target.value) },
                        })
                      }
                      className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: ESTRATEGIAS (13) & MEZCLA ==================== */}
      {subTab === 'mixer' && (
        <div className="w-full min-w-0 space-y-6">
          {/* Paso A: Modo de Ensamble + Reglas */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">A. Cómo Combinar Matriz V5 con las 13 Estrategias</h2>
                <p className="text-xs text-slate-400">
                  Elige si quieres usar solo el bot clásico, reemplazarlo por estrategias de QuantAudit o combinar ambos en tiempo real.
                </p>
              </div>
              <span className="text-xs font-mono px-2.5 py-1 rounded bg-[#090D16] border border-slate-800 text-sky-300">
                Activas: {validation.enabledStrategiesCount}/13 · Peso ensamble: {validation.totalEnsembleWeight}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {ENGINE_MODES.map((m) => {
                const meta = ENGINE_MODE_META[m];
                const active = config.ensemble.engine_mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateConfig({ ...config, ensemble: { ...config.ensemble, engine_mode: m } })}
                    className={`min-w-0 p-3 text-left rounded-lg border transition-colors cursor-pointer space-y-1 ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/50 text-slate-100'
                        : 'bg-[#090D16] border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                      <span className="truncate">{meta.short}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{meta.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs items-end">
              <label className="space-y-1">
                <span className="block text-[11px] text-slate-400">Peso Matriz V5 (0–100)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={config.ensemble.engine_mode === 'QUANTAUDIT_ONLY'}
                  value={config.ensemble.matrix_v5_weight}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      ensemble: {
                        ...config.ensemble,
                        matrix_v5_weight: Math.max(0, Math.min(100, Number(e.target.value))),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100 disabled:opacity-40"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] text-slate-400">Consenso mín. (0.05–1.0)</span>
                <input
                  type="number"
                  step="0.05"
                  min={0.05}
                  max={1.0}
                  value={config.ensemble.min_consensus_score}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      ensemble: {
                        ...config.ensemble,
                        min_consensus_score: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] text-slate-400">Votos mín. (%)</span>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={config.ensemble.min_votes_pct}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      ensemble: {
                        ...config.ensemble,
                        min_votes_pct: Math.round(Number(e.target.value)),
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100"
                />
              </label>

              <label className="inline-flex items-center gap-2 py-2 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={config.ensemble.exit_on_opposite_signal}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      ensemble: { ...config.ensemble, exit_on_opposite_signal: e.target.checked },
                    })
                  }
                />
                <span>Salir en señal opuesta</span>
              </label>

              <label className="inline-flex items-center gap-2 py-2 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={config.ensemble.use_sl_tp_brackets}
                  onChange={(e) =>
                    updateConfig({
                      ...config,
                      ensemble: { ...config.ensemble, use_sl_tp_brackets: e.target.checked },
                    })
                  }
                />
                <span>Brackets SL/TP ATR</span>
              </label>
            </div>
          </div>

          {/* Paso B: Simulador Real con Datos Auditados */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-emerald-500/30 rounded-lg space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-slate-100">B. Simulador Real de Combinación (Datos Históricos Reales)</h2>
                </div>
                <p className="text-xs text-slate-400">
                  Evalúa tu combinación actual vela a vela (<code className="text-sky-300">t → t+1</code> estricto, sin look-ahead) con comisiones, slippage y funding reales antes de probarla en Demo/Testnet.
                </p>
              </div>

              <div className="flex flex-wrap items-end gap-2 shrink-0">
                <label className="text-xs space-y-1">
                  <span className="block text-[10px] text-slate-400">Par</span>
                  <select
                    value={simSymbol}
                    onChange={(e) => setSimSymbol(e.target.value)}
                    className="px-2.5 py-1.5 font-mono text-xs bg-[#090D16] border border-slate-700 rounded-md text-slate-100"
                  >
                    {selectableSymbols.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>

                <label className="text-xs space-y-1">
                  <span className="block text-[10px] text-slate-400">TF</span>
                  <select
                    value={simTimeframe}
                    onChange={(e) => setSimTimeframe(e.target.value as Timeframe)}
                    className="px-2.5 py-1.5 font-mono text-xs bg-[#090D16] border border-slate-700 rounded-md text-slate-100"
                  >
                    {ALLOWED_BOT_TIMEFRAMES.map((tf) => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                </label>

                <label className="text-xs space-y-1">
                  <span className="block text-[10px] text-slate-400">Costos</span>
                  <select
                    value={simCostMult}
                    onChange={(e) => setSimCostMult(Number(e.target.value))}
                    className="px-2.5 py-1.5 font-mono text-xs bg-[#090D16] border border-slate-700 rounded-md text-slate-100"
                  >
                    <option value={1}>1x (Base)</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2x (Estrés)</option>
                    <option value={3}>3x (Severo)</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => void handleRunSimulation()}
                  disabled={simRunning || !validation.valid}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer h-[30px]"
                >
                  {simRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  {simRunning ? 'Simulando...' : 'Simular Combinación'}
                </button>
              </div>
            </div>

            {!validation.valid && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/35 rounded-md text-xs text-rose-300">
                Corrige los errores de validación antes de simular: {validation.errors[0]}
              </div>
            )}

            {simError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/35 rounded-md text-xs text-rose-300">
                {simError}
              </div>
            )}

            {simResult && (
              <div className="space-y-4 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <div className="font-mono">
                    {simResult.audit.symbol} · {simResult.audit.timeframe} · {simResult.audit.barsEvaluated} velas · {simResult.audit.startUtc.slice(0, 10)} → {simResult.audit.endUtc.slice(0, 10)} · {simResult.audit.source}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={compareLabel}
                      onChange={(e) => setCompareLabel(e.target.value)}
                      placeholder="Etiqueta opcional (ej. Prueba Demo A)"
                      className="px-2.5 py-1 text-xs bg-[#090D16] border border-slate-700 rounded-md text-slate-100 placeholder:text-slate-500 w-52 max-w-full"
                    />
                    <button
                      type="button"
                      onClick={handleSaveComparison}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-sky-600/20 border border-sky-500/40 text-sky-300 hover:bg-sky-600/30 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Guardar en comparativa
                    </button>
                  </div>
                </div>

                {/* KPIs del backtest real */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
                  {[
                    {
                      label: 'Retorno Neto',
                      val: `${simResult.metrics.totalReturnPct >= 0 ? '+' : ''}${simResult.metrics.totalReturnPct.toFixed(2)}%`,
                      cls: simResult.metrics.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400',
                    },
                    {
                      label: 'Buy & Hold',
                      val: `${simResult.metrics.buyHoldReturnPct >= 0 ? '+' : ''}${simResult.metrics.buyHoldReturnPct.toFixed(2)}%`,
                      cls: 'text-slate-200',
                    },
                    {
                      label: 'Win Rate',
                      val: `${simResult.metrics.winRatePct.toFixed(1)}%`,
                      cls: simResult.metrics.winRatePct >= 50 ? 'text-emerald-300' : 'text-amber-300',
                    },
                    {
                      label: 'Sharpe Neto',
                      val: simResult.metrics.netSharpe.toFixed(2),
                      cls: simResult.metrics.netSharpe >= 1 ? 'text-emerald-400' : 'text-slate-200',
                    },
                    {
                      label: 'Profit Factor',
                      val: simResult.metrics.profitFactor.toFixed(2),
                      cls: simResult.metrics.profitFactor >= 1.2 ? 'text-emerald-400' : 'text-slate-200',
                    },
                    {
                      label: 'Max DD',
                      val: `-${simResult.metrics.maxDrawdownPct.toFixed(2)}%`,
                      cls: 'text-rose-300',
                    },
                    {
                      label: 'Trades',
                      val: String(simResult.metrics.totalTrades),
                      cls: 'text-slate-100',
                    },
                    {
                      label: 'Cost Drag',
                      val: `${simResult.metrics.feeDragPct.toFixed(2)}%`,
                      cls: 'text-amber-300',
                    },
                  ].map((kpi) => (
                    <div key={kpi.label} className="min-w-0 p-2.5 bg-[#090D16] border border-slate-800 rounded-lg">
                      <div className="text-[10px] text-slate-400 truncate">{kpi.label}</div>
                      <div className={`mt-0.5 text-sm font-mono font-semibold tabular-nums ${kpi.cls}`}>
                        {kpi.val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Curva de capital SVG */}
                <ComboEquitySvg points={simResult.equityCurve} />

                {/* Desglose de votos en la última vela cerrada */}
                <div className="min-w-0 p-4 bg-[#090D16] border border-slate-800 rounded-lg space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-100">
                      Votos en la Última Vela Cerrada (<code className="text-sky-300">iloc[-2]</code>)
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-slate-400">Score: {simResult.snapshot.finalScore.toFixed(3)}</span>
                      <span className={`px-2 py-0.5 rounded border font-semibold ${SIGNAL_BADGE[simResult.snapshot.finalSignal]}`}>
                        Consenso: {simResult.snapshot.finalSignal}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                    <div className="p-2.5 bg-[#0F172A] border border-slate-800 rounded-md flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 truncate">Matriz V5 (Clásica)</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          Prob: {simResult.snapshot.matrixV5ProbPct}% · Peso: {config.ensemble.matrix_v5_weight}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded border font-mono text-[10px] font-semibold shrink-0 ${SIGNAL_BADGE[simResult.snapshot.matrixV5Signal]}`}>
                        {simResult.snapshot.matrixV5Signal}
                      </span>
                    </div>

                    {simResult.snapshot.perStrategy.map((st) => (
                      <div key={st.id} className="p-2.5 bg-[#0F172A] border border-slate-800 rounded-md flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100 truncate">{st.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {st.role === 'filter' ? 'Filtro' : 'Señal'} · Peso {st.weight} · w={st.rawWeight}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded border font-mono text-[10px] font-semibold shrink-0 ${SIGNAL_BADGE[st.signal]}`}>
                          {st.signal}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  <strong>Aviso (Regla CFTC 4.41):</strong> Simulación histórica hipotética con fines exclusivamente de investigación; no representa operaciones reales ni garantiza rendimientos futuros. Los costes, la liquidez y la latencia reales pueden generar pérdidas sustancialmente mayores. Valida siempre en PAPER_SIGNAL o BINANCE_DEMO_TESTNET.
                </p>
              </div>
            )}

            {/* Tabla comparativa de la sesión */}
            {comparisons.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-200">Comparativa de Combinaciones (Esta Sesión)</h3>
                  <button
                    type="button"
                    onClick={() => setComparisons([])}
                    className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    Limpiar tabla
                  </button>
                </div>
                <div className="w-full overflow-x-auto border border-slate-800 rounded-lg">
                  <table className="w-full text-xs text-left min-w-[780px]">
                    <thead className="bg-[#090D16] text-slate-400 text-[11px] border-b border-slate-800">
                      <tr>
                        <th className="py-2 px-3 font-medium">Etiqueta / Mezcla</th>
                        <th className="py-2 px-2 font-medium">Par · TF</th>
                        <th className="py-2 px-2 font-medium text-right">Costos</th>
                        <th className="py-2 px-2 font-medium text-right">Retorno</th>
                        <th className="py-2 px-2 font-medium text-right">B&amp;H</th>
                        <th className="py-2 px-2 font-medium text-right">Win Rate</th>
                        <th className="py-2 px-2 font-medium text-right">Sharpe</th>
                        <th className="py-2 px-2 font-medium text-right">PF</th>
                        <th className="py-2 px-2 font-medium text-right">Max DD</th>
                        <th className="py-2 px-2 font-medium text-right">Trades</th>
                        <th className="py-2 px-2 font-medium text-center">Señal</th>
                        <th className="py-2 px-2 font-medium text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 bg-[#050810] font-mono">
                      {comparisons.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-900/50">
                          <td className="py-2 px-3 font-sans text-slate-100">
                            <div className="font-medium truncate max-w-[200px]">{row.label}</div>
                            <div className="text-[10px] text-slate-500">
                              {ENGINE_MODE_META[row.engineMode].short} · {row.activeStrategies} est.
                            </div>
                          </td>
                          <td className="py-2 px-2 text-slate-300">{row.symbol} {row.timeframe}</td>
                          <td className="py-2 px-2 text-right text-slate-400">{row.costMultiplier}x</td>
                          <td className={`py-2 px-2 text-right font-semibold ${row.metrics.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {row.metrics.totalReturnPct >= 0 ? '+' : ''}{row.metrics.totalReturnPct.toFixed(2)}%
                          </td>
                          <td className="py-2 px-2 text-right text-slate-400">
                            {row.metrics.buyHoldReturnPct >= 0 ? '+' : ''}{row.metrics.buyHoldReturnPct.toFixed(2)}%
                          </td>
                          <td className="py-2 px-2 text-right text-slate-200">{row.metrics.winRatePct.toFixed(1)}%</td>
                          <td className="py-2 px-2 text-right text-sky-300">{row.metrics.netSharpe.toFixed(2)}</td>
                          <td className="py-2 px-2 text-right text-slate-200">{row.metrics.profitFactor.toFixed(2)}</td>
                          <td className="py-2 px-2 text-right text-rose-300">-{row.metrics.maxDrawdownPct.toFixed(2)}%</td>
                          <td className="py-2 px-2 text-right text-slate-300">{row.metrics.totalTrades}</td>
                          <td className="py-2 px-2 text-center">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] ${SIGNAL_BADGE[row.finalSignal]}`}>
                              {row.finalSignal}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => setComparisons((prev) => prev.filter((c) => c.id !== row.id))}
                              className="text-slate-500 hover:text-rose-400 cursor-pointer"
                              aria-label="Eliminar fila"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Paso C: Catálogo Editable de las 13 Estrategias */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">C. Catálogo de las 13 Estrategias Reales de QuantAudit</h2>
                <p className="text-xs text-slate-400">
                  Activa, cambia el rol (Señal o Filtro), ajusta peso (0–100) y escala de parámetros (0.5–2.0). Todo se guarda automáticamente y se exporta al JSON de Termux.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleQuickSelectStrategies('top3')}
                  className="px-2.5 py-1.5 text-xs bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 rounded-md cursor-pointer"
                >
                  Solo Top 3
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickSelectStrategies('all_filter')}
                  className="px-2.5 py-1.5 text-xs bg-sky-600/20 border border-sky-500/40 text-sky-300 hover:bg-sky-600/30 rounded-md cursor-pointer"
                >
                  Activas → Filtro
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickSelectStrategies('none')}
                  className="px-2.5 py-1.5 text-xs bg-[#090D16] border border-slate-700 text-slate-300 hover:text-white rounded-md cursor-pointer"
                >
                  Desactivar todas
                </button>
              </div>
            </div>

            {/* Filtro por pilar */}
            <div className="w-full overflow-x-auto">
              <div className="inline-flex items-center gap-1.5 min-w-max pb-1">
                {STRATEGY_PILLARS.map((pillar) => {
                  const active = pillarFilter === pillar;
                  return (
                    <button
                      key={pillar}
                      type="button"
                      onClick={() => setPillarFilter(pillar)}
                      className={`px-2.5 py-1 text-[11px] rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-slate-800 border-slate-600 text-white font-medium'
                          : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pillar}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Grid de estrategias */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredCatalog.map((item) => {
                const slot = slotById.get(item.id) ?? {
                  id: item.id,
                  enabled: false,
                  weight: 20,
                  param_scale: 1.0,
                  role: 'signal' as StrategyRole,
                };
                return (
                  <div
                    key={item.id}
                    className={`min-w-0 p-4 rounded-lg border space-y-3 transition-colors ${
                      slot.enabled
                        ? 'bg-[#090D16] border-emerald-500/45'
                        : 'bg-[#090D16]/60 border-slate-800 opacity-85 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-100 leading-snug">{item.shortName}</span>
                          {item.requiresProxy && (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300">
                              Proxy OHLCV
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-sky-400/80">{item.pillar}</div>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={slot.enabled}
                          onChange={(e) => updateStrategySlot(item.id, { enabled: e.target.checked })}
                        />
                        <span className={slot.enabled ? 'text-emerald-300' : 'text-slate-500'}>
                          {slot.enabled ? 'Activa' : 'Off'}
                        </span>
                      </label>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-snug">{item.summary}</p>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                      <label className="space-y-1">
                        <span className="block text-[10px] text-slate-500">Rol</span>
                        <select
                          value={slot.role}
                          onChange={(e) => updateStrategySlot(item.id, { role: e.target.value as StrategyRole })}
                          disabled={!slot.enabled}
                          className="w-full px-1.5 py-1 font-mono text-[11px] bg-[#0F172A] border border-slate-700 rounded text-slate-100 disabled:opacity-40"
                        >
                          <option value="signal">Señal</option>
                          <option value="filter">Filtro</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] text-slate-500">Peso (0–100)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={slot.weight}
                          onChange={(e) =>
                            updateStrategySlot(item.id, {
                              weight: Math.max(0, Math.min(100, Number(e.target.value))),
                            })
                          }
                          disabled={!slot.enabled}
                          className="w-full px-2 py-1 font-mono text-[11px] bg-[#0F172A] border border-slate-700 rounded text-slate-100 disabled:opacity-40"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="block text-[10px] text-slate-500">Escala (0.5–2)</span>
                        <input
                          type="number"
                          step="0.1"
                          min={0.5}
                          max={2.0}
                          value={slot.param_scale}
                          onChange={(e) =>
                            updateStrategySlot(item.id, {
                              param_scale: Math.max(0.5, Math.min(2.0, Number(e.target.value))),
                            })
                          }
                          disabled={!slot.enabled}
                          className="w-full px-2 py-1 font-mono text-[11px] bg-[#0F172A] border border-slate-700 rounded text-slate-100 disabled:opacity-40"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: JSON EXPORT / IMPORT ==================== */}
      {subTab === 'json' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Vista Previa: strategy_config.json</h2>
                <p className="text-xs text-slate-400">
                  Incluye <code className="text-sky-300">ensemble</code> y las <code className="text-sky-300">13 quantaudit_strategies</code> (sin credenciales).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CopyButton
                  text={jsonOutput}
                  label="Copiar"
                  onCopied={() => onNotify?.('JSON copiado al portapapeles.')}
                />
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Guardar
                </button>
              </div>
            </div>
            <pre className="w-full p-4 bg-[#050810] border border-slate-800 rounded-lg text-xs font-mono text-emerald-200/90 overflow-x-auto max-h-[520px]">
              <code>{jsonOutput}</code>
            </pre>
          </div>

          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Importar Configuración Existente</h2>
                <p className="text-xs text-slate-400">Pega o sube un JSON previo; se validan rangos y se filtran claves secretas recursivamente.</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#090D16] border border-slate-700 hover:border-sky-500/60 text-slate-200 rounded-md cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-sky-400" />
                Subir .json
              </button>
            </div>

            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={14}
              placeholder='{\n  "mode": "BINANCE_DEMO_TESTNET",\n  "symbols": ["BTCUSDT", "SOLUSDT"],\n  "timeframe": "4h"\n}'
              className="w-full p-3 bg-[#050810] border border-slate-800 rounded-lg text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-500"
            />

            <button
              type="button"
              onClick={() => handleImportJson(importText)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white rounded-md cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Validar y Aplicar al Editor
            </button>

            {importError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/35 rounded-md text-xs text-rose-300">
                {importError}
              </div>
            )}
            {importNotice && (
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/35 rounded-md text-xs text-emerald-300">
                {importNotice}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: GUÍA TERMUX & SCRIPT ==================== */}
      {subTab === 'guide' && (
        <div className="w-full min-w-0 space-y-5">
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-100">
                Runner Termux Actualizado (Matriz V5 + 13 Estrategias QuantAudit)
              </h2>
              <p className="text-xs text-slate-400">
                Descarga el script Python listo para Android/Termux y sigue los comandos de abajo. El paso 2 ya incluye tu mezcla, ensamble y estrategias activas.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <a
                href={TERMUX_SCRIPT_PATH}
                download="bot_matriz_v5_termux.py"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-md"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                bot_matriz_v5_termux.py
              </a>
              <a
                href={TERMUX_GUIDE_PATH}
                download="Instrucciones_Termux_Matriz_V5.md"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#090D16] border border-slate-700 hover:border-slate-500 text-slate-200 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Guía .md
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              { step: 'Paso 1 · Preparar Termux', cmd: cmdPrepare, note: 'Instala Python, tmux y utilidades de persistencia.' },
              { step: 'Paso 3 · Credenciales en .env', cmd: cmdEnv, note: 'Nunca subas .env ni pegues claves dentro de la web.' },
              { step: 'Paso 4 · Dependencias Python', cmd: cmdInstall, note: 'Instala numpy, pandas y requests (necesarios para las 13 estrategias).' },
              { step: 'Paso 5 · Ejecutar 24/7 (tmux + wake-lock)', cmd: cmdRun, note: 'Mantiene el bot activo incluso con la pantalla apagada.' },
              { step: 'Paso 6 · Control y logs en vivo', cmd: cmdManage, note: 'Recarga strategy_config.json en caliente al editarlo.' },
            ].map((block) => (
              <div key={block.step} className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-100">{block.step}</div>
                  <CopyButton text={block.cmd} onCopied={() => onNotify?.(`${block.step} copiado.`)} />
                </div>
                <pre className="w-full p-3 bg-[#050810] border border-slate-800 rounded text-[11px] font-mono text-sky-200 overflow-x-auto">
                  <code>{block.cmd}</code>
                </pre>
                <p className="text-[11px] text-slate-400">{block.note}</p>
              </div>
            ))}

            <div className="min-w-0 p-4 bg-[#0F172A] border border-slate-800 rounded-lg space-y-2.5 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-100">Paso 2 · Crear strategy_config.json con tu combinación actual</div>
                <CopyButton text={cmdConfigHeredoc} label="Copiar comando" onCopied={() => onNotify?.('Comando strategy_config.json copiado.')} />
              </div>
              <pre className="w-full p-3 bg-[#050810] border border-slate-800 rounded text-[11px] font-mono text-emerald-200 overflow-x-auto max-h-72">
                <code>{cmdConfigHeredoc}</code>
              </pre>
              <p className="text-[11px] text-slate-400">
                Guarda también el archivo descargado <code className="text-slate-200">bot_matriz_v5_termux.py</code> dentro de <code className="text-slate-200">~/bot_matriz_v5/</code>. Al cambiar este archivo, Termux detecta el nuevo timestamp y recarga sin perder <code className="text-slate-200">ultimas_velas</code>.
              </p>
            </div>
          </div>

          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">Capacidades y Correcciones Integradas en bot_matriz_v5_termux.py</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {[
                ['13 estrategias causales', 'Incluye las fórmulas causales de QuantAudit (CTA, DeePM, QUBO, Mamba, OBI, OFI, VPIN, CVD, Funding, Curtosis, TDA y sus híbridos).'],
                ['Ensamble flexible', 'Soporta los 5 modos (Solo Matriz V5, Solo QuantAudit, Ponderado, Filtro y Unanimidad) directamente desde JSON.'],
                ['Causalidad estricta', 'Evalúa indicadores y estrategias únicamente sobre velas cerradas (df.iloc[:-1] / iloc[-2]).'],
                ['Bitácora CSV con Motor', 'Registra la columna "Motor" y usa cfg["timeframe"] real con tracker_kline_limit configurable.'],
                ['Votos en Telegram y logs', 'Cada alerta detalla el voto individual de Matriz V5, cada estrategia activa, RRR real y buffer_sl del par.'],
                ['Seguridad y hot-reload', 'Credenciales solo en .env, RSI protegido contra división por cero y recarga en caliente por mtime.'],
              ].map(([title, desc]) => (
                <div key={title} className="p-3 bg-[#090D16] border border-slate-800 rounded-lg space-y-1">
                  <div className="font-medium text-emerald-300">{title}</div>
                  <div className="text-[11px] text-slate-400">{desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: PUENTE REMOTO & CHECKLIST ==================== */}
      {subTab === 'bridge' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Puente HTTP opcional */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Puente Remoto Opcional (Termux API)</h2>
                <p className="text-xs text-slate-400">
                  Si no habilitas un puente HTTP en Termux, el modo offline (exportar/importar JSON) funciona sin conexión al puente.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                  bridgeStatus.connected
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                {bridgeStatus.connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {bridgeStatus.connected ? 'Conectado' : 'Offline / Export-Import'}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">URL del puente (solo http:// o https://)</span>
                <input
                  type="url"
                  value={bridgeUrl}
                  onChange={(e) => setBridgeUrl(e.target.value)}
                  placeholder="https://tu-tunel-termux.ejemplo.com"
                  className="w-full px-3 py-2 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-slate-400">Bearer Token (opcional — solo en memoria de esta pestaña, no se guarda)</span>
                <input
                  type="password"
                  value={bridgeToken}
                  onChange={(e) => setBridgeToken(e.target.value)}
                  placeholder="Token temporal de tu puente Termux"
                  autoComplete="off"
                  className="w-full px-3 py-2 font-mono bg-[#090D16] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCheckBridge()}
                  disabled={bridgeStatus.checking || !bridgeUrl.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white rounded-md cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${bridgeStatus.checking ? 'animate-spin' : ''}`} />
                  {bridgeStatus.checking ? 'Consultando...' : 'Probar conexión'}
                </button>
                <button
                  type="button"
                  onClick={() => setKillConfirmOpen(true)}
                  disabled={!bridgeStatus.connected}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-medium bg-rose-600/20 border border-rose-500/40 text-rose-300 hover:bg-rose-600/30 disabled:opacity-40 rounded-md cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  Kill-Switch
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Endpoints esperados en tu puente opcional: <code>GET /status</code>, <code>GET /logs</code>, <code>POST /kill</code>.
              </p>
            </div>

            {bridgeStatus.error && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-md text-xs text-amber-200">
                {bridgeStatus.error}
              </div>
            )}

            {bridgeStatus.summary && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">Estado recibido ({bridgeStatus.lastCheckedAt})</div>
                <pre className="p-3 bg-[#050810] border border-slate-800 rounded text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-36">
                  <code>{bridgeStatus.summary}</code>
                </pre>
              </div>
            )}

            {bridgeStatus.logs && (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">Logs recientes</div>
                <pre className="p-3 bg-[#050810] border border-slate-800 rounded text-[11px] font-mono text-slate-300 overflow-x-auto max-h-44">
                  <code>{bridgeStatus.logs}</code>
                </pre>
              </div>
            )}

            {killConfirmOpen && (
              <div className="p-4 bg-rose-500/15 border border-rose-500/40 rounded-lg space-y-3 text-xs">
                <div className="font-semibold text-rose-200">¿Confirmar envío de Kill-Switch al puente Termux?</div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRemoteKill()}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-md font-medium cursor-pointer"
                  >
                    Sí, detener bot
                  </button>
                  <button
                    type="button"
                    onClick={() => setKillConfirmOpen(false)}
                    className="px-3 py-1.5 bg-slate-800 text-slate-200 rounded-md cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Checklist de pruebas */}
          <div className="min-w-0 p-5 bg-[#0F172A] border border-slate-800 rounded-lg space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Checklist de Pruebas Antes de Live</h2>
                <p className="text-xs text-slate-400">Se guarda localmente en tu navegador.</p>
              </div>
              <span className="text-xs font-mono font-semibold text-emerald-400">
                {completedChecks}/{TERMUX_VERIFICATION_CHECKLIST.length}
              </span>
            </div>

            <div className="h-1.5 bg-[#090D16] rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.round((completedChecks / TERMUX_VERIFICATION_CHECKLIST.length) * 100)}%` }}
              />
            </div>

            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {TERMUX_VERIFICATION_CHECKLIST.map((item) => {
                const done = Boolean(checklist[item.id]);
                return (
                  <label
                    key={item.id}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      done
                        ? 'bg-emerald-500/5 border-emerald-500/30'
                        : 'bg-[#090D16] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleChecklist(item.id)}
                      className="mt-0.5 shrink-0"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-medium ${done ? 'text-emerald-300 line-through' : 'text-slate-100'}`}>
                          {item.title}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                          {item.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">{item.detail}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal doble confirmación BINANCE_LIVE */}
      {liveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setLiveModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#0F172A] border border-rose-500/40 rounded-xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-100">Confirmar desbloqueo BINANCE_LIVE</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Al confirmar, el JSON exportado establecerá <code className="text-rose-300">mode: "BINANCE_LIVE"</code> y <code className="text-rose-300">allow_live_orders: true</code>. El bot base solo registra señales y alertas a menos que añadas ejecución real en Termux. Eres el único responsable de tus claves, pérdidas patrimoniales, cumplimiento legal local y términos de tu exchange.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={liveConfirmCheck}
                onChange={(e) => setLiveConfirmCheck(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Confirmo que ya probé en PAPER_SIGNAL y Demo/Testnet, y que mis API Keys tienen los retiros desactivados.
              </span>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Escribe <strong className="text-rose-300 font-mono">LIVE</strong> para desbloquear</span>
              <input
                type="text"
                value={liveConfirmText}
                onChange={(e) => setLiveConfirmText(e.target.value)}
                placeholder="LIVE"
                className="w-full px-3 py-2 font-mono bg-[#090D16] border border-slate-700 rounded-md text-slate-100"
              />
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLiveModalOpen(false)}
                className="px-3.5 py-2 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md cursor-pointer"
              >
                Mantener bloqueado
              </button>
              <button
                type="button"
                onClick={confirmLiveMode}
                disabled={!liveConfirmCheck || liveConfirmText.trim().toUpperCase() !== 'LIVE'}
                className="px-3.5 py-2 text-xs font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white rounded-md cursor-pointer"
              >
                Desbloquear BINANCE_LIVE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
