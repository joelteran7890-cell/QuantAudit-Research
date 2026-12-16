import { evaluateStrategyConfigured } from './auditEngine.ts';
import { ALL_TIMEFRAMES, loadAlignedMarketData, UNIVERSE_30 } from './marketData.ts';
import { STRATEGY_METADATA } from './quantStrategies.ts';
import type { BacktestJobStatus, BacktestRunConfig, Timeframe } from './types.ts';

const JOB_TTL_MS = 15 * 60 * 1000;
const MAX_CONCURRENT_JOBS = 2;

const jobs = new Map<string, BacktestJobStatus>();
const pendingQueue: string[] = [];
let activeCount = 0;

function cleanupExpiredJobs(): void {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs.entries()) {
    const updatedMs = Date.parse(job.updatedAt);
    if (Number.isFinite(updatedMs) && updatedMs < cutoff && (job.status === 'completed' || job.status === 'failed')) {
      jobs.delete(id);
    }
  }
}

function sanitizeConfig(raw: BacktestRunConfig): BacktestRunConfig {
  const validSymbol = UNIVERSE_30.some((a) => a.symbol === raw.symbol) ? raw.symbol : 'BTCUSDT';
  const validTf = ALL_TIMEFRAMES.includes(raw.timeframe) ? raw.timeframe : ('4h' as Timeframe);
  const validStrategy = STRATEGY_METADATA.some((s) => s.strategyId === raw.strategyId)
    ? raw.strategyId
    : 'cta_multiscale';

  return {
    symbol: validSymbol,
    timeframe: validTf,
    strategyId: validStrategy,
    maxMonths:
      typeof raw.maxMonths === 'number' && raw.maxMonths >= 1 && raw.maxMonths <= 120
        ? Math.floor(raw.maxMonths)
        : undefined,
    initialCapital:
      typeof raw.initialCapital === 'number' && raw.initialCapital >= 1000 && raw.initialCapital <= 100_000_000
        ? raw.initialCapital
        : 100000,
    commissionBps:
      typeof raw.commissionBps === 'number' && raw.commissionBps >= 0 && raw.commissionBps <= 100
        ? raw.commissionBps
        : 4.1,
    slippageBps:
      typeof raw.slippageBps === 'number' && raw.slippageBps >= 0 && raw.slippageBps <= 100
        ? raw.slippageBps
        : 0,
    costMultiplier: ([1, 1.5, 2, 3].includes(Number(raw.costMultiplier))
      ? Number(raw.costMultiplier)
      : 1) as 1 | 1.5 | 2 | 3,
    trainSplitPct:
      typeof raw.trainSplitPct === 'number' && raw.trainSplitPct >= 55 && raw.trainSplitPct <= 85
        ? Math.round(raw.trainSplitPct)
        : 70,
    autoOptimize: Boolean(raw.autoOptimize),
    optMetric:
      raw.optMetric === 'sortino' || raw.optMetric === 'calmar' ? raw.optMetric : 'sharpe',
    walkForwardWindows:
      typeof raw.walkForwardWindows === 'number' && raw.walkForwardWindows >= 2 && raw.walkForwardWindows <= 6
        ? Math.round(raw.walkForwardWindows)
        : 4,
    mcIterations:
      typeof raw.mcIterations === 'number' && raw.mcIterations >= 500 && raw.mcIterations <= 2000
        ? Math.round(raw.mcIterations)
        : 2000,
    ruinThresholdPct:
      typeof raw.ruinThresholdPct === 'number' && raw.ruinThresholdPct >= 10 && raw.ruinThresholdPct <= 50
        ? Math.round(raw.ruinThresholdPct)
        : 20,
    paramScale:
      typeof raw.paramScale === 'number' && raw.paramScale >= 0.5 && raw.paramScale <= 2.0
        ? raw.paramScale
        : 1.0,
  };
}

function yieldTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function processJob(jobId: string): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;

  const update = (patch: Partial<BacktestJobStatus>) => {
    const cur = jobs.get(jobId);
    if (!cur) return;
    jobs.set(jobId, {
      ...cur,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  try {
    update({ status: 'running', progressPct: 12, stage: 'Descargando históricos reales Spot/Perp/Funding (Binance Vision / OKX)...' });
    await yieldTick();

    const { bars, audit } = await loadAlignedMarketData(
      job.config.symbol,
      job.config.timeframe,
      job.config.maxMonths,
    );

    if (bars.length < 40) {
      throw new Error(
        `Historial insuficiente para ${job.config.symbol} en ${job.config.timeframe} (${bars.length} velas).`,
      );
    }

    update({
      progressPct: 48,
      stage: job.config.autoOptimize
        ? 'Optimizando parámetros causales In-Sample y validando Walk-Forward + CPCV...'
        : 'Ejecutando simulación causal (t → t+1), Walk-Forward y CPCV/PBO...',
    });
    await yieldTick();

    const result = evaluateStrategyConfigured(job.config, bars, audit);

    update({ progressPct: 88, stage: 'Consolidando Monte Carlo 2,000x y desglose de fricciones...' });
    await yieldTick();

    update({
      status: 'completed',
      progressPct: 100,
      stage: 'Auditoría completada',
      result,
    });
  } catch (err) {
    update({
      status: 'failed',
      progressPct: 100,
      stage: 'Error en auditoría',
      error: err instanceof Error ? err.message : 'Fallo ejecutando backtest asíncrono',
    });
  }
}

function pumpQueue(): void {
  while (activeCount < MAX_CONCURRENT_JOBS && pendingQueue.length > 0) {
    const nextId = pendingQueue.shift();
    if (!nextId) continue;
    activeCount += 1;
    void processJob(nextId).finally(() => {
      activeCount = Math.max(0, activeCount - 1);
      pumpQueue();
    });
  }
}

export function enqueueBacktestJob(rawConfig: BacktestRunConfig): BacktestJobStatus {
  cleanupExpiredJobs();
  const config = sanitizeConfig(rawConfig);
  const jobId = `bt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  const status: BacktestJobStatus = {
    jobId,
    status: 'queued',
    progressPct: 4,
    stage: 'En cola del motor cuantitativo...',
    createdAt: now,
    updatedAt: now,
    config,
  };

  jobs.set(jobId, status);
  pendingQueue.push(jobId);
  pumpQueue();
  return status;
}

export function getBacktestJob(jobId: string): BacktestJobStatus | null {
  cleanupExpiredJobs();
  return jobs.get(jobId) ?? null;
}

export { sanitizeConfig };
