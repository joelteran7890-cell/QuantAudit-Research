export type Timeframe =
  | '1m' | '3m' | '5m' | '15m' | '30m'
  | '1h' | '2h' | '4h' | '6h' | '8h' | '12h'
  | '1d' | '3d' | '1w';

export type Verdict =
  | 'ROBUSTA / LISTA PARA PAPER TRADING'
  | 'VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA'
  | 'DESCARTADA POR SOBREAJUSTE / COSTOS';

export type MarketRegime = 'BULL' | 'BEAR' | 'RANGE' | 'HIGH_TURBULENCE';

export interface AssetInfo {
  symbol: string;
  base: string;
  genesisYm: string;
  perpGenesisYm: string;
  category: string;
  avgDailyVolUsdM: number;
  passesLiquidity: boolean;
}

export interface CandleBar {
  timestampMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  trades: number;
  takerBuyBaseVol: number;
  perpClose: number;
  perpVolume: number;
  perpTakerBuyVol: number;
  fundingRate: number;
}

export interface DataAuditSummary {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  startUtc: string;
  endUtc: string;
  totalBars: number;
  expectedBars: number;
  missingGaps: number;
  zeroVolumeBars: number;
  priceAnomalies: number;
  fundingSettlements: number;
  medianDailyQuoteVolUsd: number;
  passesLiquidityFilter: boolean;
}

export interface RegimeMetrics {
  regime: MarketRegime;
  label: string;
  bars: number;
  sharpe: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  winRatePct: number;
}

export interface MonteCarloSummary {
  iterations: number;
  returnP05: number;
  returnP50: number;
  returnP95: number;
  returnP99: number;
  maxDdP50: number;
  maxDdP95: number;
  maxDdP99: number;
  probProfitPct?: number;
  ruinProbPct?: number;
  ruinThresholdPct?: number;
  histogramBins: { label: string; count: number; isPositive: boolean }[];
}

export interface StrategyParameterSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface BacktestTradeRecord {
  id: number;
  side: 'LONG' | 'SHORT';
  entryTs: number;
  exitTs: number;
  entryDate: string;
  exitDate: string;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  pnlUsd: number;
  barsHeld: number;
  positionWeight: number;
}

export interface SplitMetricsSummary {
  bars: number;
  totalReturnPct: number;
  cagrPct: number;
  netSharpe: number;
  sortino: number;
  calmar: number;
  maxDrawdownPct: number;
  winRatePct: number;
  profitFactor: number;
  totalTrades: number;
}

export interface WalkForwardFoldResult {
  fold: number;
  trainStart: string;
  trainEnd: string;
  testStart: string;
  testEnd: string;
  selectedParamScale: number;
  inSampleSharpe: number;
  outOfSampleSharpe: number;
  outOfSampleReturnPct: number;
  outOfSampleMaxDdPct: number;
  outOfSampleTrades: number;
}

export interface BacktestRunConfig {
  symbol: string;
  timeframe: Timeframe;
  strategyId: string;
  maxMonths?: number;
  initialCapital?: number;
  commissionBps?: number;
  slippageBps?: number;
  costMultiplier?: 1 | 1.5 | 2 | 3;
  trainSplitPct?: number;
  autoOptimize?: boolean;
  optMetric?: 'sharpe' | 'sortino' | 'calmar';
  walkForwardWindows?: number;
  mcIterations?: number;
  ruinThresholdPct?: number;
  paramScale?: number;
}

export interface StrategyMetrics {
  strategyId: string;
  name: string;
  pillar: string;
  requiresProxy: boolean;
  proxyDisclosure: string;
  formulaLatex: string;
  economicLogic: string;
  baseParams: string;
  riskRules: string;
  totalReturnPct: number;
  cagrPct: number;
  netSharpe: number;
  sortino: number;
  calmar: number;
  psr: number;
  dsr: number;
  pbo: number;
  neweyWestT: number;
  profitFactor: number;
  winRatePct: number;
  payoffRatio: number;
  expectancyPct: number;
  maxDrawdownPct: number;
  maxDdDurationBars: number;
  totalTrades: number;
  annualTurnover: number;
  feeDragPct: number;
  cpcvOosSharpeMean: number;
  cpcvOosSharpeStd: number;
  walkForwardOosSharpe: number;
  sharpeCost2x: number;
  sharpeCost3x: number;
  flashCrashReturnPct: number;
  monteCarlo: MonteCarloSummary;
  regimes: RegimeMetrics[];
  weaknessDiagnosis: string;
  verdict: Verdict;
}

export interface LiveBacktestResponse {
  audit: DataAuditSummary;
  strategy: StrategyMetrics;
  equitySeries: {
    ts: number;
    date: string;
    equity: number;
    buyHoldEquity: number;
    drawdownPct: number;
    regime: MarketRegime;
    isOutOfSample?: boolean;
  }[];
  costComparison: {
    multiplier: string;
    totalReturnPct: number;
    netSharpe: number;
    maxDrawdownPct: number;
    feeDragPct: number;
  }[];
  configUsed?: Required<Omit<BacktestRunConfig, 'maxMonths'>> & { maxMonths?: number };
  trades?: BacktestTradeRecord[];
  inSampleMetrics?: SplitMetricsSummary;
  outOfSampleMetrics?: SplitMetricsSummary;
  walkForwardFolds?: WalkForwardFoldResult[];
  optimizedParamScale?: number;
  optimizerNote?: string;
}

export interface LiveTicker {
  symbol: string;
  base: string;
  category: string;
  price: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  quoteVolume24hUsd: number;
  source: 'OKX Spot' | 'Coinbase Spot' | 'Kraken Spot';
  updatedAt: string;
}

export interface LiveTickersResponse {
  tickers: LiveTicker[];
  dataOrigin: 'live' | 'cache';
  sources: string[];
  latencyMs: number;
  fetchedAt: string;
}

export interface LiveSignalItem {
  strategyId: string;
  name: string;
  pillar: string;
  signal: 'LONG' | 'SHORT' | 'FLAT';
  weight: number;
  recentReturnPct: number;
  recentSharpe: number;
  maxDrawdownPct: number;
}

export interface LiveRankingResponse {
  symbol: string;
  timeframe: Timeframe;
  source: string;
  barsEvaluated: number;
  lastClose: number;
  lastTimestampUtc: string;
  signals: LiveSignalItem[];
}

export interface BacktestJobStatus {
  jobId: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progressPct: number;
  stage: string;
  createdAt: string;
  updatedAt: string;
  config: BacktestRunConfig;
  result?: LiveBacktestResponse;
  error?: string;
}

export interface SavedBacktestRecord {
  id: string;
  name: string;
  createdAt: string;
  symbol: string;
  timeframe: Timeframe;
  strategyId: string;
  strategyName: string;
  netSharpe: number;
  dsr: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  totalTrades: number;
  verdict: Verdict;
  costMultiplier: number;
  optimizedParamScale: number;
}

export type WorkspaceModuleType =
  | 'live_watchlist'
  | 'top_strategies'
  | 'saved_backtests'
  | 'alerts_feed'
  | 'portfolio_combos';

export interface WorkspaceModule {
  id: string;
  type: WorkspaceModuleType;
  title: string;
  colSpan: 1 | 2;
  visible: boolean;
}

export interface WorkspaceConfig {
  updatedAt: string;
  modules: WorkspaceModule[];
}

export type AlertRuleType =
  | 'price_above'
  | 'price_below'
  | 'change_24h_abs_above'
  | 'rsi_below'
  | 'rsi_above';

export interface AlertRule {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  type: AlertRuleType;
  threshold: number;
  enabled: boolean;
  createdAt: string;
  lastTriggeredAt?: string;
  lastObservedValue?: number;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  symbol: string;
  timeframe: Timeframe;
  type: AlertRuleType;
  threshold: number;
  observedValue: number;
  message: string;
  triggeredAt: string;
}
