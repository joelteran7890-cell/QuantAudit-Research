import type { Timeframe } from '../types';

export type BotExecutionMode = 'PAPER_SIGNAL' | 'BINANCE_DEMO_TESTNET' | 'BINANCE_LIVE';

export type BotEngineMode =
  | 'MATRIX_V5_ONLY'
  | 'QUANTAUDIT_ONLY'
  | 'COMBINED_WEIGHTED'
  | 'COMBINED_FILTER'
  | 'COMBINED_CONFIRM_ALL';

export type StrategyRole = 'signal' | 'filter';

export interface QuantAuditStrategyCatalogItem {
  id: string;
  name: string;
  shortName: string;
  pillar: string;
  requiresProxy: boolean;
  summary: string;
}

export interface QuantAuditStrategySlot {
  id: string;
  enabled: boolean;
  weight: number;
  param_scale: number;
  role: StrategyRole;
}

export interface TermuxBotEnsemble {
  engine_mode: BotEngineMode;
  matrix_v5_weight: number;
  min_consensus_score: number;
  min_votes_pct: number;
  exit_on_opposite_signal: boolean;
  use_sl_tp_brackets: boolean;
}

export interface TermuxBotIndicators {
  ema_fast: number;
  ema_slow: number;
  rsi_period: number;
  macd_fast: number;
  macd_slow: number;
  macd_signal: number;
  vol_lookback: number;
  vol_multiplier: number;
  atr_period: number;
  poc_bins: number;
  poc_lookback: number;
}

export interface TermuxBotWeights {
  pillar_ema_price: number;
  pillar_ema_trend: number;
  pillar_rsi: number;
  pillar_macd: number;
  pillar_volume: number;
  bonus_sweep: number;
  bonus_fvg: number;
  bonus_poc: number;
}

export interface TermuxBotFilters {
  range_lookback: number;
  range_atr_mult: number;
  sweep_lookback: number;
  poc_atr_mult: number;
  sl_atr_mult: number;
  tp_atr_mult: number;
  default_buffer_sl: number;
  symbol_buffers: Record<string, number>;
}

export interface TermuxBotTelegram {
  enabled: boolean;
  send_startup: boolean;
  send_updates: boolean;
}

export interface TermuxBotConfig {
  mode: BotExecutionMode;
  allow_live_orders: boolean;
  symbols: string[];
  timeframe: Timeframe;
  poll_seconds: number;
  prob_min: number;
  risk_per_trade_pct: number;
  max_daily_loss_pct: number;
  tracker_kline_limit: number;
  price_decimals: number;
  ensemble: TermuxBotEnsemble;
  quantaudit_strategies: QuantAuditStrategySlot[];
  indicators: TermuxBotIndicators;
  weights: TermuxBotWeights;
  filters: TermuxBotFilters;
  telegram: TermuxBotTelegram;
}

export interface TermuxConfigValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  pillarSum: number;
  bonusSum: number;
  totalPossibleScore: number;
  impliedRrr: number;
  enabledStrategiesCount: number;
  totalEnsembleWeight: number;
}

export interface TermuxPreset {
  id: string;
  name: string;
  description: string;
  badge: string;
  config: TermuxBotConfig;
}

export interface TermuxComboBacktestResponse {
  audit: {
    symbol: string;
    timeframe: Timeframe;
    barsEvaluated: number;
    startUtc: string;
    endUtc: string;
    source: string;
  };
  metrics: {
    totalReturnPct: number;
    buyHoldReturnPct: number;
    cagrPct: number;
    netSharpe: number;
    sortino: number;
    maxDrawdownPct: number;
    winRatePct: number;
    profitFactor: number;
    totalTrades: number;
    feeDragPct: number;
    avgTradePct: number;
  };
  snapshot: {
    finalSignal: 'LONG' | 'SHORT' | 'FLAT';
    finalScore: number;
    matrixV5Signal: 'LONG' | 'SHORT' | 'FLAT';
    matrixV5ProbPct: number;
    perStrategy: {
      id: string;
      name: string;
      role: StrategyRole;
      weight: number;
      signal: 'LONG' | 'SHORT' | 'FLAT';
      rawWeight: number;
    }[];
  };
  equityCurve: { date: string; equity: number; buyHold: number }[];
  costMultiplier: number;
  engineMode: BotEngineMode;
}

export const TERMUX_SCRIPT_PATH = '/api/termux/download?file=script';
export const TERMUX_GUIDE_PATH = '/api/termux/download?file=guide';

export const ALLOWED_BOT_TIMEFRAMES: Timeframe[] = [
  '1m', '3m', '5m', '15m', '30m',
  '1h', '2h', '4h', '6h', '8h', '12h',
  '1d', '3d', '1w',
];

export const QUANTAUDIT_STRATEGIES_CATALOG: QuantAuditStrategyCatalogItem[] = [
  {
    id: 'obi_microstructure',
    name: 'OBI (Order Book Imbalance Proxy)',
    shortName: 'OBI Proxy',
    pillar: 'Microestructura y Flujo',
    requiresProxy: true,
    summary: 'Presión intrabarra y desequilibrio comprador/vendedor normalizado por volatilidad.',
  },
  {
    id: 'ofi_stochlob',
    name: 'OFI / StochLOB Multinivel',
    shortName: 'OFI / StochLOB',
    pillar: 'Microestructura y Flujo',
    requiresProxy: true,
    summary: 'Flujo neto agresivo en 3 horizontes ponderado por rango implícito.',
  },
  {
    id: 'vpin_toxicity',
    name: 'VPIN (Flujo Tóxico Informado)',
    shortName: 'VPIN Toxicidad',
    pillar: 'Microestructura y Flujo',
    requiresProxy: false,
    summary: 'Bulk Volume Classification para frenar exposición ante flujo tóxico extremo.',
  },
  {
    id: 'cvd_spot_perp',
    name: 'CVD Divergencia Spot vs. Perpetuos',
    shortName: 'CVD Spot-Perp',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: false,
    summary: 'Diferencial de presión taker entre mercado Spot y Futuros Perpetuos USD-M.',
  },
  {
    id: 'funding_carry',
    name: 'Funding Carry Delta-Neutral',
    shortName: 'Funding Carry',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: false,
    summary: 'Cosecha prima de financiación positiva (requiere historial de funding rate).',
  },
  {
    id: 'kurtosis_findpo',
    name: 'Curtosis Realizada & Filtro FinDPO',
    shortName: 'Curtosis FinDPO',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: true,
    summary: 'Alineación por asimetría positiva penalizando colas pesadas (kurtosis > 6.5).',
  },
  {
    id: 'tda_persistent_homology',
    name: 'Homología Persistente (TDA Stress GC)',
    shortName: 'TDA Stress',
    pillar: 'Topología y Geometría de Datos',
    requiresProxy: false,
    summary: 'Detecta cambios de régimen en espacio de fases antes de rupturas bruscas.',
  },
  {
    id: 'cta_multiscale',
    name: 'CTA Multiescala (Tendencia + Vol Target)',
    shortName: 'CTA Multiescala',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    summary: 'Combina EMAs rápida/media/lenta normalizadas por volatilidad realizada.',
  },
  {
    id: 'deepm_evar',
    name: 'DeePM (Tamiz Causal + EVaR)',
    shortName: 'DeePM EVaR',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    summary: 'Tamiz multiescala con freno exponencial ante riesgo de cola Entropic VaR.',
  },
  {
    id: 'mamba_kronos_ssm',
    name: 'Espacio de Estados Selectivo (Mamba / Kronos)',
    shortName: 'Mamba SSM',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    summary: 'Memoria adaptativa guiada por volumen relativo y volatilidad causal.',
  },
  {
    id: 'qubo_qaoa_rebalance',
    name: 'Calendario QUBO/QAOA Penalizado por Costos',
    shortName: 'QUBO/QAOA',
    pillar: 'Optimización Combinatoria',
    requiresProxy: false,
    summary: 'Mezcla CTA + DeePM con histéresis cuadrática para reducir rotación y comisiones.',
  },
  {
    id: 'carry_tda_hybrid',
    name: 'Funding Carry Filtrado por Estrés TDA',
    shortName: 'Carry + TDA',
    pillar: 'Optimización Combinatoria',
    requiresProxy: false,
    summary: 'Activa carry solo cuando el indicador topológico TDA permanece bajo estrés.',
  },
  {
    id: 'ofi_vpin_modulated',
    name: 'Ejecución OFI Modulada por VPIN',
    shortName: 'OFI + VPIN',
    pillar: 'Optimización Combinatoria',
    requiresProxy: true,
    summary: 'Flujo OFI frenado en toxicidad alta con compuerta QUBO contra ruido.',
  },
];

export const ENGINE_MODE_META: Record<BotEngineMode, { label: string; short: string; desc: string }> = {
  MATRIX_V5_ONLY: {
    label: 'Solo Matriz V5',
    short: 'Matriz V5',
    desc: 'Usa únicamente los 5 pilares + 3 bonus editables clásicos del bot.',
  },
  QUANTAUDIT_ONLY: {
    label: 'Solo Estrategias QuantAudit (13)',
    short: 'QuantAudit',
    desc: 'Reemplaza Matriz V5 por el consenso ponderado de tus estrategias activas.',
  },
  COMBINED_WEIGHTED: {
    label: 'Combinado Ponderado (Matriz + QuantAudit)',
    short: 'Ponderado',
    desc: 'Suma el voto de Matriz V5 y cada estrategia habilitada según su peso.',
  },
  COMBINED_FILTER: {
    label: 'Matriz V5 + Filtro QuantAudit',
    short: 'Matriz + Filtro',
    desc: 'Matriz V5 dispara la entrada; las estrategias habilitadas deben confirmar dirección.',
  },
  COMBINED_CONFIRM_ALL: {
    label: 'Unanimidad (Matriz + Todas las Activas)',
    short: 'Unanimidad',
    desc: 'Solo entra cuando Matriz V5 y todas las estrategias activas coinciden (más selectivo).',
  },
};

export function createDefaultStrategySlots(): QuantAuditStrategySlot[] {
  return QUANTAUDIT_STRATEGIES_CATALOG.map((item) => ({
    id: item.id,
    enabled: item.id === 'cta_multiscale' || item.id === 'deepm_evar',
    weight: item.id === 'cta_multiscale' ? 30 : item.id === 'deepm_evar' ? 30 : 20,
    param_scale: 1.0,
    role: item.id === 'vpin_toxicity' || item.id === 'tda_persistent_homology' || item.id === 'kurtosis_findpo'
      ? 'filter'
      : 'signal',
  }));
}

const FORBIDDEN_SECRET_KEYS = [
  'telegram_token',
  'telegram_chat_id',
  'binance_api_key',
  'binance_secret_key',
  'api_key',
  'api_secret',
  'secret_key',
  'secret',
  'token',
  'password',
  'private_key',
];

export const DEFAULT_TERMUX_CONFIG: TermuxBotConfig = {
  mode: 'PAPER_SIGNAL',
  allow_live_orders: false,
  symbols: ['BTCUSDT', 'SOLUSDT'],
  timeframe: '15m',
  poll_seconds: 20,
  prob_min: 70,
  risk_per_trade_pct: 1.0,
  max_daily_loss_pct: 3.0,
  tracker_kline_limit: 200,
  price_decimals: 4,
  ensemble: {
    engine_mode: 'COMBINED_WEIGHTED',
    matrix_v5_weight: 40,
    min_consensus_score: 0.35,
    min_votes_pct: 60,
    exit_on_opposite_signal: true,
    use_sl_tp_brackets: true,
  },
  quantaudit_strategies: createDefaultStrategySlots(),
  indicators: {
    ema_fast: 20,
    ema_slow: 200,
    rsi_period: 14,
    macd_fast: 12,
    macd_slow: 26,
    macd_signal: 9,
    vol_lookback: 20,
    vol_multiplier: 1.1,
    atr_period: 14,
    poc_bins: 25,
    poc_lookback: 100,
  },
  weights: {
    pillar_ema_price: 20,
    pillar_ema_trend: 20,
    pillar_rsi: 20,
    pillar_macd: 20,
    pillar_volume: 20,
    bonus_sweep: 15,
    bonus_fvg: 10,
    bonus_poc: 5,
  },
  filters: {
    range_lookback: 8,
    range_atr_mult: 1.4,
    sweep_lookback: 12,
    poc_atr_mult: 0.8,
    sl_atr_mult: 1.2,
    tp_atr_mult: 1.5,
    default_buffer_sl: 5.0,
    symbol_buffers: {
      BTC: 15.0,
      SOL: 0.35,
    },
  },
  telegram: {
    enabled: true,
    send_startup: true,
    send_updates: true,
  },
};

export function cloneTermuxConfig(cfg: TermuxBotConfig): TermuxBotConfig {
  return JSON.parse(JSON.stringify(cfg)) as TermuxBotConfig;
}

function withEnabledStrategies(
  enabledMap: Record<string, { weight: number; role: StrategyRole; param_scale?: number }>,
): QuantAuditStrategySlot[] {
  return QUANTAUDIT_STRATEGIES_CATALOG.map((item) => {
    const spec = enabledMap[item.id];
    return {
      id: item.id,
      enabled: Boolean(spec),
      weight: spec?.weight ?? 20,
      param_scale: spec?.param_scale ?? 1.0,
      role: spec?.role ?? (item.id === 'vpin_toxicity' || item.id === 'tda_persistent_homology' ? 'filter' : 'signal'),
    };
  });
}

export const TERMUX_PRESETS: TermuxPreset[] = [
  {
    id: 'hybrid_cta_deepm',
    name: 'Híbrido Matriz + CTA + DeePM',
    description: 'Combina Matriz V5 (40%) con tendencia multiescala y control EVaR (60%) en BTC y SOL.',
    badge: 'Híbrido',
    config: cloneTermuxConfig(DEFAULT_TERMUX_CONFIG),
  },
  {
    id: 'matrix_v5_classic',
    name: 'Solo Matriz V5 · 15m',
    description: 'Lógica editable original (5 pilares + 3 bonus) sin mezclar estrategias externas.',
    badge: 'Clásico',
    config: {
      ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG),
      ensemble: {
        ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG).ensemble,
        engine_mode: 'MATRIX_V5_ONLY',
        matrix_v5_weight: 100,
      },
      quantaudit_strategies: withEnabledStrategies({}),
    },
  },
  {
    id: 'quantaudit_top3_4h',
    name: 'Solo QuantAudit Top 3 · 4h',
    description: 'Reemplaza Matriz V5 por CTA Multiescala, DeePM EVaR y QUBO/QAOA con baja rotación.',
    badge: 'Rentab.',
    config: {
      ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG),
      symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      timeframe: '4h',
      poll_seconds: 60,
      risk_per_trade_pct: 0.75,
      max_daily_loss_pct: 2.5,
      tracker_kline_limit: 300,
      ensemble: {
        engine_mode: 'QUANTAUDIT_ONLY',
        matrix_v5_weight: 0,
        min_consensus_score: 0.3,
        min_votes_pct: 60,
        exit_on_opposite_signal: true,
        use_sl_tp_brackets: false,
      },
      quantaudit_strategies: withEnabledStrategies({
        cta_multiscale: { weight: 35, role: 'signal', param_scale: 1.0 },
        deepm_evar: { weight: 35, role: 'signal', param_scale: 1.0 },
        qubo_qaoa_rebalance: { weight: 30, role: 'signal', param_scale: 1.0 },
      }),
      filters: {
        ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG).filters,
        sl_atr_mult: 1.5,
        tp_atr_mult: 2.5,
        symbol_buffers: { BTC: 35.0, ETH: 4.0, SOL: 0.5 },
      },
    },
  },
  {
    id: 'demo_high_winrate',
    name: 'Demo Alta Confluencia · 1h',
    description: 'Filtro estricto en Testnet: Matriz V5 + CTA + Mamba + TDA Stress para priorizar calidad.',
    badge: 'Demo',
    config: {
      ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG),
      mode: 'BINANCE_DEMO_TESTNET',
      allow_live_orders: false,
      symbols: ['BTCUSDT', 'ETHUSDT'],
      timeframe: '1h',
      poll_seconds: 30,
      prob_min: 70,
      risk_per_trade_pct: 0.5,
      max_daily_loss_pct: 2.0,
      ensemble: {
        engine_mode: 'COMBINED_FILTER',
        matrix_v5_weight: 50,
        min_consensus_score: 0.35,
        min_votes_pct: 66,
        exit_on_opposite_signal: true,
        use_sl_tp_brackets: true,
      },
      quantaudit_strategies: withEnabledStrategies({
        cta_multiscale: { weight: 35, role: 'filter', param_scale: 1.0 },
        mamba_kronos_ssm: { weight: 35, role: 'filter', param_scale: 1.0 },
        tda_persistent_homology: { weight: 30, role: 'filter', param_scale: 1.0 },
      }),
      filters: {
        ...cloneTermuxConfig(DEFAULT_TERMUX_CONFIG).filters,
        sl_atr_mult: 1.2,
        tp_atr_mult: 2.0,
        symbol_buffers: { BTC: 20.0, ETH: 2.0 },
      },
    },
  },
];

export function validateTermuxConfig(cfg: TermuxBotConfig): TermuxConfigValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!['PAPER_SIGNAL', 'BINANCE_DEMO_TESTNET', 'BINANCE_LIVE'].includes(cfg.mode)) {
    errors.push('Modo de ejecución inválido.');
  }

  if (!Array.isArray(cfg.symbols) || cfg.symbols.length === 0) {
    errors.push('Debes incluir al menos un símbolo (ej. BTCUSDT).');
  } else {
    const invalidSymbols = cfg.symbols.filter((s) => !/^[A-Z0-9]{4,16}$/.test(s.trim().toUpperCase()));
    if (invalidSymbols.length > 0) {
      errors.push(`Símbolos con formato inválido: ${invalidSymbols.join(', ')}.`);
    }
    if (cfg.symbols.length > 10) {
      warnings.push('Más de 10 símbolos pueden aumentar la latencia y límites de peticiones en Termux.');
    }
  }

  if (!ALLOWED_BOT_TIMEFRAMES.includes(cfg.timeframe)) {
    errors.push(`Temporalidad no soportada: ${cfg.timeframe}.`);
  }

  if (cfg.poll_seconds < 5 || cfg.poll_seconds > 600) {
    errors.push('poll_seconds debe estar entre 5 y 600 segundos.');
  }

  if (cfg.prob_min < 10 || cfg.prob_min > 100) {
    errors.push('prob_min debe estar entre 10 y 100.');
  }

  if (cfg.risk_per_trade_pct <= 0 || cfg.risk_per_trade_pct > 10) {
    errors.push('risk_per_trade_pct debe estar entre 0.1% y 10%.');
  } else if (cfg.risk_per_trade_pct > 2) {
    warnings.push('Riesgo por operación superior al 2%: recomendable reducirlo en pruebas.');
  }

  if (cfg.max_daily_loss_pct <= 0 || cfg.max_daily_loss_pct > 30) {
    errors.push('max_daily_loss_pct debe estar entre 0.5% y 30%.');
  } else if (cfg.risk_per_trade_pct > cfg.max_daily_loss_pct) {
    warnings.push('El riesgo por operación supera la pérdida máxima diaria configurada.');
  }

  if (cfg.tracker_kline_limit < 50 || cfg.tracker_kline_limit > 1000) {
    errors.push('tracker_kline_limit debe estar entre 50 y 1000 velas.');
  }

  if (cfg.price_decimals < 0 || cfg.price_decimals > 8) {
    errors.push('price_decimals debe estar entre 0 y 8.');
  }

  const ind = cfg.indicators;
  if (ind.ema_fast < 2 || ind.ema_slow <= ind.ema_fast) {
    errors.push('ema_fast debe ser >= 2 y menor que ema_slow.');
  }
  if (ind.rsi_period < 2 || ind.rsi_period > 100) {
    errors.push('rsi_period debe estar entre 2 y 100.');
  }
  if (ind.macd_fast < 2 || ind.macd_slow <= ind.macd_fast || ind.macd_signal < 2) {
    errors.push('Parámetros MACD inválidos (macd_fast < macd_slow y signal >= 2).');
  }
  if (ind.vol_lookback < 2 || ind.vol_multiplier <= 0) {
    errors.push('vol_lookback debe ser >= 2 y vol_multiplier > 0.');
  }
  if (ind.atr_period < 2 || ind.atr_period > 100) {
    errors.push('atr_period debe estar entre 2 y 100.');
  }
  if (ind.poc_bins < 5 || ind.poc_bins > 200 || ind.poc_lookback < 20 || ind.poc_lookback > 500) {
    errors.push('POC inválido: poc_bins [5–200], poc_lookback [20–500].');
  }

  const w = cfg.weights;
  const pillarSum =
    Number(w.pillar_ema_price) +
    Number(w.pillar_ema_trend) +
    Number(w.pillar_rsi) +
    Number(w.pillar_macd) +
    Number(w.pillar_volume);
  const bonusSum = Number(w.bonus_sweep) + Number(w.bonus_fvg) + Number(w.bonus_poc);
  const totalPossibleScore = pillarSum + bonusSum;

  if (
    w.pillar_ema_price < 0 ||
    w.pillar_ema_trend < 0 ||
    w.pillar_rsi < 0 ||
    w.pillar_macd < 0 ||
    w.pillar_volume < 0 ||
    w.bonus_sweep < 0 ||
    w.bonus_fvg < 0 ||
    w.bonus_poc < 0
  ) {
    errors.push('Los pesos de confluencia no pueden ser negativos.');
  }

  if (cfg.ensemble.engine_mode !== 'QUANTAUDIT_ONLY' && totalPossibleScore < cfg.prob_min) {
    errors.push(`Imposible alcanzar prob_min (${cfg.prob_min}%): la suma máxima de pesos es ${totalPossibleScore}.`);
  } else if (cfg.ensemble.engine_mode !== 'QUANTAUDIT_ONLY' && pillarSum !== 100) {
    warnings.push(`La suma de los 5 pilares base es ${pillarSum} (lo estándar es 100 antes de bonus).`);
  }

  const enabledStrategies = (cfg.quantaudit_strategies ?? []).filter((s) => s.enabled);
  const enabledWeightSum = enabledStrategies.reduce((acc, s) => acc + Math.max(0, Number(s.weight) || 0), 0);
  const totalEnsembleWeight =
    cfg.ensemble.engine_mode === 'MATRIX_V5_ONLY'
      ? 100
      : cfg.ensemble.engine_mode === 'QUANTAUDIT_ONLY'
        ? enabledWeightSum
        : Math.max(0, cfg.ensemble.matrix_v5_weight) + enabledWeightSum;

  if (cfg.ensemble.engine_mode !== 'MATRIX_V5_ONLY' && enabledStrategies.length === 0) {
    errors.push(`El modo ${ENGINE_MODE_META[cfg.ensemble.engine_mode].short} requiere activar al menos 1 estrategia de QuantAudit.`);
  }
  if (cfg.ensemble.engine_mode === 'COMBINED_WEIGHTED' && totalEnsembleWeight <= 0) {
    errors.push('El peso total del ensamble ponderado debe ser mayor que 0.');
  }
  if (cfg.ensemble.min_consensus_score < 0.05 || cfg.ensemble.min_consensus_score > 1.0) {
    errors.push('min_consensus_score debe estar entre 0.05 y 1.0.');
  }
  if (enabledStrategies.some((s) => s.id === 'funding_carry' || s.id === 'carry_tda_hybrid')) {
    warnings.push('Las estrategias de Funding Carry dependen de tasas de financiación históricas 8h (proxy disponible en Termux).');
  }

  const flt = cfg.filters;
  if (flt.range_lookback < 3 || flt.sweep_lookback < 3) {
    errors.push('range_lookback y sweep_lookback deben ser >= 3.');
  }
  if (flt.sl_atr_mult <= 0 || flt.tp_atr_mult <= 0) {
    errors.push('sl_atr_mult y tp_atr_mult deben ser mayores a 0.');
  }
  if (flt.default_buffer_sl < 0) {
    errors.push('default_buffer_sl no puede ser negativo.');
  }

  const impliedRrr = flt.sl_atr_mult > 0 ? flt.tp_atr_mult / flt.sl_atr_mult : 0;
  if (impliedRrr > 0 && impliedRrr < 1.0) {
    warnings.push(`RRR base inferior a 1:1 (actual 1:${impliedRrr.toFixed(2)}). Verifica SL/TP.`);
  }

  if (cfg.mode === 'BINANCE_LIVE') {
    if (!cfg.allow_live_orders) {
      warnings.push('BINANCE_LIVE está bloqueado porque allow_live_orders = false. Termux caerá a PAPER_SIGNAL.');
    } else {
      warnings.push('ATENCIÓN: BINANCE_LIVE con allow_live_orders = true habilita ejecución real si el runner añade órdenes.');
    }
  }

  if (cfg.timeframe === '1m' || cfg.timeframe === '3m') {
    warnings.push('En 1m/3m las comisiones y el deslizamiento suelen erosionar la ventaja estadística.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    pillarSum,
    bonusSum,
    totalPossibleScore,
    impliedRrr,
    enabledStrategiesCount: enabledStrategies.length,
    totalEnsembleWeight,
  };
}

function toFiniteNumber(val: unknown, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

export function parseAndSanitizeTermuxJson(rawText: string): {
  config: TermuxBotConfig | null;
  error: string | null;
  strippedSecrets: string[];
} {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { config: null, error: 'El JSON debe ser un objeto válido ({ ... }).', strippedSecrets: [] };
    }

    const src = parsed as Record<string, unknown>;
    const strippedSecrets: string[] = [];

    const checkForbidden = (obj: Record<string, unknown>, prefix = '') => {
      for (const [key, val] of Object.entries(obj)) {
        const lower = key.toLowerCase();
        const pathKey = prefix ? `${prefix}.${key}` : key;
        if (FORBIDDEN_SECRET_KEYS.some((bad) => lower.includes(bad))) {
          strippedSecrets.push(pathKey);
        } else if (val && typeof val === 'object' && !Array.isArray(val) && !prefix) {
          checkForbidden(val as Record<string, unknown>, pathKey);
        }
      }
    };
    checkForbidden(src);

    const base = cloneTermuxConfig(DEFAULT_TERMUX_CONFIG);
    const modeRaw = String(src.mode ?? base.mode);
    const mode: BotExecutionMode =
      modeRaw === 'BINANCE_DEMO_TESTNET' || modeRaw === 'BINANCE_LIVE' ? modeRaw : 'PAPER_SIGNAL';

    const symbolsRaw = Array.isArray(src.symbols)
      ? src.symbols.map((s) => String(s).trim().toUpperCase()).filter((s) => s.length > 0)
      : base.symbols;

    const tfRaw = String(src.timeframe ?? base.timeframe) as Timeframe;
    const timeframe = ALLOWED_BOT_TIMEFRAMES.includes(tfRaw) ? tfRaw : base.timeframe;

    const ensSrc = (src.ensemble && typeof src.ensemble === 'object' ? src.ensemble : {}) as Record<string, unknown>;
    const engineModeRaw = String(ensSrc.engine_mode ?? base.ensemble.engine_mode);
    const validEngineModes: BotEngineMode[] = [
      'MATRIX_V5_ONLY',
      'QUANTAUDIT_ONLY',
      'COMBINED_WEIGHTED',
      'COMBINED_FILTER',
      'COMBINED_CONFIRM_ALL',
    ];
    const engine_mode: BotEngineMode = validEngineModes.includes(engineModeRaw as BotEngineMode)
      ? (engineModeRaw as BotEngineMode)
      : base.ensemble.engine_mode;

    const rawSlots = Array.isArray(src.quantaudit_strategies) ? src.quantaudit_strategies : null;
    const catalogIds = new Set(QUANTAUDIT_STRATEGIES_CATALOG.map((c) => c.id));
    const slotMap = new Map<string, QuantAuditStrategySlot>();
    for (const defSlot of base.quantaudit_strategies) {
      slotMap.set(defSlot.id, { ...defSlot });
    }
    if (rawSlots) {
      for (const item of rawSlots) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const id = String(rec.id ?? '').trim();
        if (!catalogIds.has(id)) continue;
        const roleRaw = String(rec.role ?? 'signal');
        slotMap.set(id, {
          id,
          enabled: Boolean(rec.enabled),
          weight: Math.max(0, Math.min(100, toFiniteNumber(rec.weight, 20))),
          param_scale: Math.max(0.5, Math.min(2.0, toFiniteNumber(rec.param_scale, 1.0))),
          role: roleRaw === 'filter' ? 'filter' : 'signal',
        });
      }
    }

    const indSrc = (src.indicators && typeof src.indicators === 'object' ? src.indicators : {}) as Record<string, unknown>;
    const wSrc = (src.weights && typeof src.weights === 'object' ? src.weights : {}) as Record<string, unknown>;
    const fltSrc = (src.filters && typeof src.filters === 'object' ? src.filters : {}) as Record<string, unknown>;
    const tgSrc = (src.telegram && typeof src.telegram === 'object' ? src.telegram : {}) as Record<string, unknown>;

    const buffers: Record<string, number> = {};
    if (fltSrc.symbol_buffers && typeof fltSrc.symbol_buffers === 'object' && !Array.isArray(fltSrc.symbol_buffers)) {
      for (const [k, v] of Object.entries(fltSrc.symbol_buffers as Record<string, unknown>)) {
        const cleanKey = k.trim().toUpperCase().slice(0, 12);
        const num = Number(v);
        if (cleanKey && Number.isFinite(num) && num >= 0) {
          buffers[cleanKey] = num;
        }
      }
    } else {
      Object.assign(buffers, base.filters.symbol_buffers);
    }

    const config: TermuxBotConfig = {
      mode,
      allow_live_orders: mode === 'BINANCE_LIVE' ? Boolean(src.allow_live_orders) : false,
      symbols: symbolsRaw.length > 0 ? Array.from(new Set(symbolsRaw)).slice(0, 20) : base.symbols,
      timeframe,
      poll_seconds: Math.round(toFiniteNumber(src.poll_seconds, base.poll_seconds)),
      prob_min: Math.round(toFiniteNumber(src.prob_min, base.prob_min)),
      risk_per_trade_pct: toFiniteNumber(src.risk_per_trade_pct, base.risk_per_trade_pct),
      max_daily_loss_pct: toFiniteNumber(src.max_daily_loss_pct, base.max_daily_loss_pct),
      tracker_kline_limit: Math.round(toFiniteNumber(src.tracker_kline_limit, base.tracker_kline_limit)),
      price_decimals: Math.round(toFiniteNumber(src.price_decimals, base.price_decimals)),
      ensemble: {
        engine_mode,
        matrix_v5_weight: Math.max(0, Math.min(100, toFiniteNumber(ensSrc.matrix_v5_weight, base.ensemble.matrix_v5_weight))),
        min_consensus_score: Math.max(0.05, Math.min(1.0, toFiniteNumber(ensSrc.min_consensus_score, base.ensemble.min_consensus_score))),
        min_votes_pct: Math.max(50, Math.min(100, Math.round(toFiniteNumber(ensSrc.min_votes_pct, base.ensemble.min_votes_pct)))),
        exit_on_opposite_signal:
          ensSrc.exit_on_opposite_signal !== undefined
            ? Boolean(ensSrc.exit_on_opposite_signal)
            : base.ensemble.exit_on_opposite_signal,
        use_sl_tp_brackets:
          ensSrc.use_sl_tp_brackets !== undefined
            ? Boolean(ensSrc.use_sl_tp_brackets)
            : base.ensemble.use_sl_tp_brackets,
      },
      quantaudit_strategies: Array.from(slotMap.values()),
      indicators: {
        ema_fast: Math.round(toFiniteNumber(indSrc.ema_fast, base.indicators.ema_fast)),
        ema_slow: Math.round(toFiniteNumber(indSrc.ema_slow, base.indicators.ema_slow)),
        rsi_period: Math.round(toFiniteNumber(indSrc.rsi_period, base.indicators.rsi_period)),
        macd_fast: Math.round(toFiniteNumber(indSrc.macd_fast, base.indicators.macd_fast)),
        macd_slow: Math.round(toFiniteNumber(indSrc.macd_slow, base.indicators.macd_slow)),
        macd_signal: Math.round(toFiniteNumber(indSrc.macd_signal, base.indicators.macd_signal)),
        vol_lookback: Math.round(toFiniteNumber(indSrc.vol_lookback, base.indicators.vol_lookback)),
        vol_multiplier: toFiniteNumber(indSrc.vol_multiplier, base.indicators.vol_multiplier),
        atr_period: Math.round(toFiniteNumber(indSrc.atr_period, base.indicators.atr_period)),
        poc_bins: Math.round(toFiniteNumber(indSrc.poc_bins, base.indicators.poc_bins)),
        poc_lookback: Math.round(toFiniteNumber(indSrc.poc_lookback, base.indicators.poc_lookback)),
      },
      weights: {
        pillar_ema_price: toFiniteNumber(wSrc.pillar_ema_price, base.weights.pillar_ema_price),
        pillar_ema_trend: toFiniteNumber(wSrc.pillar_ema_trend, base.weights.pillar_ema_trend),
        pillar_rsi: toFiniteNumber(wSrc.pillar_rsi, base.weights.pillar_rsi),
        pillar_macd: toFiniteNumber(wSrc.pillar_macd, base.weights.pillar_macd),
        pillar_volume: toFiniteNumber(wSrc.pillar_volume, base.weights.pillar_volume),
        bonus_sweep: toFiniteNumber(wSrc.bonus_sweep, base.weights.bonus_sweep),
        bonus_fvg: toFiniteNumber(wSrc.bonus_fvg, base.weights.bonus_fvg),
        bonus_poc: toFiniteNumber(wSrc.bonus_poc, base.weights.bonus_poc),
      },
      filters: {
        range_lookback: Math.round(toFiniteNumber(fltSrc.range_lookback, base.filters.range_lookback)),
        range_atr_mult: toFiniteNumber(fltSrc.range_atr_mult, base.filters.range_atr_mult),
        sweep_lookback: Math.round(toFiniteNumber(fltSrc.sweep_lookback, base.filters.sweep_lookback)),
        poc_atr_mult: toFiniteNumber(fltSrc.poc_atr_mult, base.filters.poc_atr_mult),
        sl_atr_mult: toFiniteNumber(fltSrc.sl_atr_mult, base.filters.sl_atr_mult),
        tp_atr_mult: toFiniteNumber(fltSrc.tp_atr_mult, base.filters.tp_atr_mult),
        default_buffer_sl: toFiniteNumber(fltSrc.default_buffer_sl, base.filters.default_buffer_sl),
        symbol_buffers: buffers,
      },
      telegram: {
        enabled: tgSrc.enabled !== undefined ? Boolean(tgSrc.enabled) : base.telegram.enabled,
        send_startup: tgSrc.send_startup !== undefined ? Boolean(tgSrc.send_startup) : base.telegram.send_startup,
        send_updates: tgSrc.send_updates !== undefined ? Boolean(tgSrc.send_updates) : base.telegram.send_updates,
      },
    };

    return { config, error: null, strippedSecrets };
  } catch (e) {
    return {
      config: null,
      error: e instanceof Error ? `JSON inválido: ${e.message}` : 'Error leyendo el JSON.',
      strippedSecrets: [],
    };
  }
}

export function isValidBridgeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface TermuxChecklistItem {
  id: string;
  category: 'Causalidad' | 'Ensamble' | 'Termux' | 'Riesgo' | 'Seguridad';
  title: string;
  detail: string;
}

export const TERMUX_VERIFICATION_CHECKLIST: TermuxChecklistItem[] = [
  {
    id: 'chk_closed_candle',
    category: 'Causalidad',
    title: 'Paridad en vela cerrada (iloc[-2])',
    detail: 'Confirmar que la señal en Termux solo evalúa el timestamp cerrado y coincide con los cierres auditados en QuantAudit.',
  },
  {
    id: 'chk_rrr_match',
    category: 'Causalidad',
    title: 'RRR real alineado en alertas Telegram',
    detail: 'Verificar que el mensaje reporta abs(tp - entrada) / abs(entrada - sl) incluyendo el buffer_sl del activo.',
  },
  {
    id: 'chk_ensemble_test',
    category: 'Ensamble',
    title: 'Simulación previa de la combinación en datos reales',
    detail: 'Probar la mezcla de Matriz V5 + estrategias QuantAudit con costos 1x y 2x antes de exportarla a Demo/Testnet.',
  },
  {
    id: 'chk_ensemble_parity',
    category: 'Ensamble',
    title: 'Votos del ensamble visibles en bot_v5_live.log / Telegram',
    detail: 'Confirmar que Termux imprime el voto individual de Matriz V5 y cada estrategia habilitada en quantaudit_strategies.',
  },
  {
    id: 'chk_hot_reload',
    category: 'Termux',
    title: 'Recarga en caliente de strategy_config.json',
    detail: 'Editar pesos, modo o prob_min en Termux y comprobar en bot_v5_live.log que recarga sin reiniciar ultimas_velas.',
  },
  {
    id: 'chk_tmux_wakelock',
    category: 'Termux',
    title: 'Persistencia tmux + termux-wake-lock',
    detail: 'Desconectar con Ctrl+b, d, apagar pantalla Android y verificar con tail -f que el proceso sigue ejecutando ciclos.',
  },
  {
    id: 'chk_tracker_tf',
    category: 'Termux',
    title: 'Seguimiento CSV en temporalidad activa',
    detail: 'Comprobar que las filas Pendiente en bitacora_matriz_v5_live.csv se actualizan usando el timeframe configurado.',
  },
  {
    id: 'chk_daily_loss',
    category: 'Riesgo',
    title: 'Límite de riesgo por trade y pérdida diaria',
    detail: 'Validar en Testnet que risk_per_trade_pct y max_daily_loss_pct calculan el lote acorde al balance disponible.',
  },
  {
    id: 'chk_symbol_buffer',
    category: 'Riesgo',
    title: 'Buffers SL específicos por par volátil',
    detail: 'Revisar que BTC y activos volátiles (ej. SOL, ETH) tienen un buffer_sl coherente con su precio unitario.',
  },
  {
    id: 'chk_api_perms',
    category: 'Seguridad',
    title: 'Permisos de API restringidos y sin retiros',
    detail: 'En Binance API Management: habilitar solo lectura/futuros cuando aplique, desactivar retiros y guardar claves solo en .env.',
  },
  {
    id: 'chk_live_lock',
    category: 'Seguridad',
    title: 'Candado allow_live_orders verificado',
    detail: 'Confirmar que en PAPER_SIGNAL y BINANCE_DEMO_TESTNET el campo allow_live_orders permanece en false.',
  },
];
