import { TF_SECONDS } from './marketData.ts';
import { generateStrategySignals, STRATEGY_METADATA } from './quantStrategies.ts';
import type {
  BacktestRunConfig,
  BacktestTradeRecord,
  CandleBar,
  DataAuditSummary,
  LiveBacktestResponse,
  MarketRegime,
  MonteCarloSummary,
  RegimeMetrics,
  SplitMetricsSummary,
  StrategyMetrics,
  Timeframe,
  Verdict,
  WalkForwardFoldResult,
} from './types.ts';

function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const prob =
    d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - prob : prob;
}

function normInv(p: number): number {
  // Peter John Acklam rational approximation
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;
  const clamped = Math.max(1e-7, Math.min(1 - 1e-7, p));
  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
}

function annFactor(tf: Timeframe): number {
  return (365 * 86400) / TF_SECONDS[tf];
}

function calcSharpe(rets: Float64Array, ann: number): number {
  const n = rets.length;
  if (n < 10) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += rets[i];
  const mean = sum / n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (rets[i] - mean) ** 2;
  const sd = Math.sqrt(sq / (n - 1));
  return sd > 1e-12 ? (mean / sd) * Math.sqrt(ann) : 0;
}

function calcNeweyWestT(rets: Float64Array, maxLags = 8): number {
  const n = rets.length;
  if (n < 20) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += rets[i];
  mean /= n;
  const e = new Float64Array(n);
  let gamma0 = 0;
  for (let i = 0; i < n; i++) {
    e[i] = rets[i] - mean;
    gamma0 += e[i] * e[i];
  }
  gamma0 /= n;
  let lrv = gamma0;
  const L = Math.min(maxLags, Math.floor(n / 4));
  for (let lag = 1; lag <= L; lag++) {
    let gammaL = 0;
    for (let t = lag; t < n; t++) gammaL += e[t] * e[t - lag];
    gammaL /= n;
    const weight = 1 - lag / (L + 1);
    lrv += 2 * weight * gammaL;
  }
  const se = Math.sqrt(Math.max(lrv / n, 1e-16));
  return mean / se;
}

function calcPsrDsr(rets: Float64Array, nTrials = 52): { psr: number; dsr: number } {
  const n = rets.length;
  if (n < 30) return { psr: 0, dsr: 0 };
  let mean = 0;
  for (let i = 0; i < n; i++) mean += rets[i];
  mean /= n;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += (rets[i] - mean) ** 2;
  const sd = Math.sqrt(sq / (n - 1));
  if (sd < 1e-12) return { psr: 0, dsr: 0 };

  let s3 = 0;
  let s4 = 0;
  for (let i = 0; i < n; i++) {
    const z = (rets[i] - mean) / sd;
    s3 += z ** 3;
    s4 += z ** 4;
  }
  const skew = s3 / n;
  const kurt = s4 / n;
  const srBar = mean / sd;
  const denom = Math.sqrt(Math.max(1e-9, 1 - skew * srBar + ((kurt - 1) / 4) * srBar * srBar));
  const psr = normCdf((srBar * Math.sqrt(n - 1)) / denom);

  const emc = 0.5772156649;
  const sr0 =
    Math.sqrt(1 / (n - 1)) *
    ((1 - emc) * normInv(1 - 1 / nTrials) + emc * normInv(1 - 1 / (nTrials * Math.E)));
  const dsr = normCdf(((srBar - sr0) * Math.sqrt(n - 1)) / denom);
  return { psr: Number(psr.toFixed(4)), dsr: Number(dsr.toFixed(4)) };
}

function classifyRegimes(bars: CandleBar[], win = 48): MarketRegime[] {
  const n = bars.length;
  const ret = new Float64Array(n);
  const vols = new Float64Array(n);
  const trends = new Float64Array(n);
  for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(bars[i].close, 1e-12) / Math.max(bars[i - 1].close, 1e-12));

  const validVols: number[] = [];
  for (let i = win; i < n; i++) {
    let sum = 0;
    for (let j = i - win + 1; j <= i; j++) sum += ret[j];
    const mean = sum / win;
    let sq = 0;
    for (let j = i - win + 1; j <= i; j++) sq += (ret[j] - mean) ** 2;
    vols[i] = Math.sqrt(sq / win);
    trends[i] = sum;
    validVols.push(vols[i]);
  }
  validVols.sort((a, b) => a - b);
  const hiVol = validVols.length > 0 ? validVols[Math.floor(validVols.length * 0.85)] : 0.03;

  const out: MarketRegime[] = new Array(n).fill('RANGE');
  for (let i = win; i < n; i++) {
    if (vols[i] >= hiVol) out[i] = 'HIGH_TURBULENCE';
    else if (trends[i] > vols[i] * Math.sqrt(win)) out[i] = 'BULL';
    else if (trends[i] < -vols[i] * Math.sqrt(win)) out[i] = 'BEAR';
    else out[i] = 'RANGE';
  }
  return out;
}

function deterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function runMonteCarlo2000(
  rets: Float64Array,
  seed = 1337,
  iterations = 2000,
  ruinThresholdPct = 20,
): MonteCarloSummary {
  // Si la serie tiene > 4000 velas (ej. 1m/5m), agrupar en retornos compuestos preservando exactamente el retorno total y autocorrelación
  let sampleRets = rets;
  if (rets.length > 4000) {
    const bucket = Math.ceil(rets.length / 3000);
    const agg: number[] = [];
    for (let i = 0; i < rets.length; i += bucket) {
      let comp = 1;
      for (let j = i; j < Math.min(rets.length, i + bucket); j++) comp *= 1 + rets[j];
      agg.push(comp - 1);
    }
    sampleRets = Float64Array.from(agg);
  }
  const n = sampleRets.length;
  const blockSize = Math.max(6, Math.min(20, Math.floor(n / 18)));
  const nBlocks = Math.ceil(n / blockSize);
  const rand = deterministicRng(seed);

  const totRets = new Float64Array(iterations);
  const maxDds = new Float64Array(iterations);
  let profitCount = 0;
  let ruinCount = 0;

  for (let it = 0; it < iterations; it++) {
    let eq = 1;
    let peak = 1;
    let maxDd = 0;
    let count = 0;
    for (let b = 0; b < nBlocks && count < n; b++) {
      const start = Math.floor(rand() * Math.max(1, n - blockSize));
      for (let k = 0; k < blockSize && count < n; k++) {
        const jitter = (rand() - 0.5) * 0.0004;
        const r = Math.max(-0.9, sampleRets[start + k] + jitter);
        eq *= 1 + r;
        if (eq > peak) peak = eq;
        const dd = (peak - eq) / peak;
        if (dd > maxDd) maxDd = dd;
        count += 1;
      }
    }
    const retPct = (eq - 1) * 100;
    const ddPct = maxDd * 100;
    totRets[it] = retPct;
    maxDds[it] = ddPct;
    if (retPct > 0) profitCount += 1;
    if (ddPct >= ruinThresholdPct) ruinCount += 1;
  }

  const sortedRet = Array.from(totRets).sort((a, b) => a - b);
  const sortedDd = Array.from(maxDds).sort((a, b) => a - b);
  const q = (arr: number[], p: number) => Number(arr[Math.min(arr.length - 1, Math.floor(arr.length * p))].toFixed(2));

  const minR = sortedRet[Math.floor(iterations * 0.01)];
  const maxR = sortedRet[Math.floor(iterations * 0.99)];
  const span = Math.max(maxR - minR, 1);
  const numBins = 14;
  const step = span / numBins;
  const bins = Array.from({ length: numBins }, (_, i) => {
    const lo = minR + i * step;
    const mid = lo + step * 0.5;
    return { label: `${Math.round(mid)}%`, count: 0, isPositive: mid >= 0 };
  });
  for (const r of sortedRet) {
    const idx = Math.max(0, Math.min(numBins - 1, Math.floor((r - minR) / step)));
    bins[idx].count += 1;
  }

  return {
    iterations,
    returnP05: q(sortedRet, 0.05),
    returnP50: q(sortedRet, 0.50),
    returnP95: q(sortedRet, 0.95),
    returnP99: q(sortedRet, 0.99),
    maxDdP50: q(sortedDd, 0.50),
    maxDdP95: q(sortedDd, 0.95),
    maxDdP99: q(sortedDd, 0.99),
    probProfitPct: Number(((profitCount / Math.max(1, iterations)) * 100).toFixed(1)),
    ruinProbPct: Number(((ruinCount / Math.max(1, iterations)) * 100).toFixed(1)),
    ruinThresholdPct,
    histogramBins: bins,
  };
}

interface SimOutput {
  netRets: Float64Array;
  grossRets: Float64Array;
  equity: Float64Array;
  feeDragPct: number;
  totalTrades: number;
  winRatePct: number;
  profitFactor: number;
  payoffRatio: number;
  expectancyPct: number;
  annualTurnover: number;
  maxDdPct: number;
  maxDdDurationBars: number;
  netSharpe: number;
  sortino: number;
  calmar: number;
  cagrPct: number;
  totalReturnPct: number;
  trades: BacktestTradeRecord[];
}

interface SimOptions {
  initialCapital?: number;
  commissionBps?: number;
  slippageBps?: number;
  recordTrades?: boolean;
}

function simulateCausal(
  bars: CandleBar[],
  signal: Float64Array,
  carryWeight: Float64Array,
  timeframe: Timeframe,
  costMultiplier: number,
  injectFlashShock = false,
  options: SimOptions = {},
): SimOutput {
  const n = bars.length;
  const ann = annFactor(timeframe);
  const initialCapital = options.initialCapital ?? 100000;
  const netRets = new Float64Array(n);
  const grossRets = new Float64Array(n);
  const equity = new Float64Array(n);
  equity[0] = initialCapital;

  let prevPos = 0;
  let prevCarry = 0;
  let totalTurnover = 0;
  let sumGross = 0;
  let sumCosts = 0;

  // Fricciones reales: base 4.1 bps (70% taker 5bps + 30% maker 2bps) o custom commissionBps
  const baseFeeBps = options.commissionBps ?? 4.1;
  const feeRate = (baseFeeBps / 10000) * costMultiplier;
  const extraSlipBps = options.slippageBps ?? 0;
  const orderNotional = Math.min(250000, Math.max(5000, initialCapital * 0.25));

  const tradeRets: number[] = [];
  const trades: BacktestTradeRecord[] = [];
  let inTrade = false;
  let entryEq = equity[0];
  let entryIdx = 0;
  let entrySide: 'LONG' | 'SHORT' = 'LONG';
  let entryWeight = 0;

  let peak = equity[0];
  let maxDd = 0;
  let curDur = 0;
  let maxDur = 0;

  // Puntos de choque flash-crash sintético para test de estrés extremo (-18% / -22% estilo ago-2024 / oct-2025)
  const shockIdx1 = Math.floor(n * 0.45);
  const shockIdx2 = Math.floor(n * 0.82);

  for (let t = 1; t < n; t++) {
    // Causalidad estricta: señal de t-1 se ejecuta en t
    const pos = Math.max(-1, Math.min(1, signal[t - 1]));
    const carry = Math.max(0, Math.min(1, carryWeight[t - 1]));

    let barRet = (bars[t].close - bars[t - 1].close) / Math.max(bars[t - 1].close, 1e-12);
    if (injectFlashShock && (t === shockIdx1 || t === shockIdx2)) {
      barRet = t === shockIdx1 ? -0.18 : -0.22;
    }

    const basisPrev = (bars[t - 1].perpClose - bars[t - 1].close) / Math.max(bars[t - 1].close, 1e-12);
    const basisCurr = (bars[t].perpClose - bars[t].close) / Math.max(bars[t].close, 1e-12);
    const basisRet = basisCurr - basisPrev;

    const dPos = Math.abs(pos - prevPos);
    const dCarry = Math.abs(carry - prevCarry);
    const turn = dPos + 2 * dCarry;
    totalTurnover += turn;

    const intrabarVol = (bars[t].high - bars[t].low) / Math.max(bars[t].close, 1e-12);
    const dynSpread = (0.00015 + 0.08 * intrabarVol) * costMultiplier;
    const participation = Math.min(0.25, orderNotional / Math.max(bars[t].quoteVolume, 1000));
    const slippage = (extraSlipBps / 10000 + 0.12 * intrabarVol * Math.sqrt(participation)) * costMultiplier;
    const unitCost = feeRate + 0.5 * dynSpread + slippage;

    const gRet = pos * barRet - carry * basisRet * 0.25;
    const fundingFlow = -pos * bars[t].fundingRate + carry * bars[t].fundingRate;
    const cost = turn * unitCost;
    const nRet = gRet + fundingFlow - cost;

    grossRets[t] = gRet + fundingFlow;
    netRets[t] = nRet;
    sumGross += gRet + fundingFlow;
    sumCosts += cost;

    equity[t] = Math.max(1e-3, equity[t - 1] * (1 + nRet));
    if (equity[t] > peak) {
      peak = equity[t];
      curDur = 0;
    } else {
      curDur += 1;
      if (curDur > maxDur) maxDur = curDur;
      const dd = (peak - equity[t]) / peak;
      if (dd > maxDd) maxDd = dd;
    }

    const active = Math.abs(pos) > 0.05 || carry > 0.05;
    const sideNow: 'LONG' | 'SHORT' = pos < -0.05 ? 'SHORT' : 'LONG';
    if (active && !inTrade) {
      inTrade = true;
      entryEq = equity[t - 1];
      entryIdx = t - 1;
      entrySide = sideNow;
      entryWeight = Math.max(Math.abs(pos), carry);
    } else if ((!active || (inTrade && sideNow !== entrySide && carry < 0.05)) && inTrade) {
      const tRet = equity[t] / Math.max(entryEq, 1e-6) - 1;
      tradeRets.push(tRet);
      if (options.recordTrades) {
        trades.push({
          id: trades.length + 1,
          side: entrySide,
          entryTs: bars[entryIdx].timestampMs,
          exitTs: bars[t].timestampMs,
          entryDate: new Date(bars[entryIdx].timestampMs).toISOString().slice(0, 16).replace('T', ' '),
          exitDate: new Date(bars[t].timestampMs).toISOString().slice(0, 16).replace('T', ' '),
          entryPrice: bars[entryIdx].close,
          exitPrice: bars[t].close,
          returnPct: Number((tRet * 100).toFixed(2)),
          pnlUsd: Number((equity[t] - entryEq).toFixed(2)),
          barsHeld: t - entryIdx,
          positionWeight: Number(entryWeight.toFixed(2)),
        });
      }
      if (active && sideNow !== entrySide) {
        inTrade = true;
        entryEq = equity[t];
        entryIdx = t;
        entrySide = sideNow;
        entryWeight = Math.max(Math.abs(pos), carry);
      } else {
        inTrade = false;
      }
    }

    prevPos = pos;
    prevCarry = carry;
  }

  if (inTrade) {
    const tRet = equity[n - 1] / Math.max(entryEq, 1e-6) - 1;
    tradeRets.push(tRet);
    if (options.recordTrades) {
      trades.push({
        id: trades.length + 1,
        side: entrySide,
        entryTs: bars[entryIdx].timestampMs,
        exitTs: bars[n - 1].timestampMs,
        entryDate: new Date(bars[entryIdx].timestampMs).toISOString().slice(0, 16).replace('T', ' '),
        exitDate: new Date(bars[n - 1].timestampMs).toISOString().slice(0, 16).replace('T', ' '),
        entryPrice: bars[entryIdx].close,
        exitPrice: bars[n - 1].close,
        returnPct: Number((tRet * 100).toFixed(2)),
        pnlUsd: Number((equity[n - 1] - entryEq).toFixed(2)),
        barsHeld: n - 1 - entryIdx,
        positionWeight: Number(entryWeight.toFixed(2)),
      });
    }
  }

  const wins = tradeRets.filter((r) => r > 0);
  const losses = tradeRets.filter((r) => r < 0);
  const sumWins = wins.reduce((a, b) => a + b, 0);
  const sumLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  const avgWin = wins.length ? sumWins / wins.length : 0;
  const avgLoss = losses.length ? sumLoss / losses.length : 0;

  const netSharpe = calcSharpe(netRets, ann);
  let downSq = 0;
  let downCnt = 0;
  let meanR = 0;
  for (let i = 0; i < n; i++) {
    meanR += netRets[i];
    if (netRets[i] < 0) {
      downSq += netRets[i] * netRets[i];
      downCnt += 1;
    }
  }
  meanR /= n;
  const downSd = downCnt > 1 ? Math.sqrt(downSq / (downCnt - 1)) : 1e-6;
  const sortino = (meanR / Math.max(downSd, 1e-6)) * Math.sqrt(ann);

  const years = Math.max(n / ann, 0.05);
  const totalMult = equity[n - 1] / equity[0];
  const totalReturnPct = (totalMult - 1) * 100;
  const cagrPct = (Math.pow(Math.max(totalMult, 1e-6), 1 / years) - 1) * 100;
  const maxDdPct = maxDd * 100;
  const calmar = cagrPct / Math.max(maxDdPct, 1);

  return {
    netRets,
    grossRets,
    equity,
    feeDragPct: sumGross > 1e-6 ? Math.min(999, Number(((sumCosts / sumGross) * 100).toFixed(1))) : (sumCosts > 0 ? 100 : 0),
    totalTrades: tradeRets.length,
    winRatePct: tradeRets.length ? Number(((wins.length / tradeRets.length) * 100).toFixed(1)) : 0,
    profitFactor: sumLoss > 1e-9 ? Number((sumWins / sumLoss).toFixed(2)) : (sumWins > 0 ? 4.0 : 0),
    payoffRatio: avgLoss > 1e-9 ? Number((avgWin / avgLoss).toFixed(2)) : 1.0,
    expectancyPct: tradeRets.length ? Number(((tradeRets.reduce((a, b) => a + b, 0) / tradeRets.length) * 100).toFixed(2)) : 0,
    annualTurnover: Number((totalTurnover / years).toFixed(1)),
    maxDdPct: Number(maxDdPct.toFixed(2)),
    maxDdDurationBars: maxDur,
    netSharpe: Number(netSharpe.toFixed(2)),
    sortino: Number(sortino.toFixed(2)),
    calmar: Number(calmar.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    trades,
  };
}

function runCpcvPbo(variants: Float64Array[], ann: number): { meanOos: number; stdOos: number; pbo: number } {
  const nVar = variants.length;
  const tLen = variants[0].length;
  const nGroups = 6;
  const gSize = Math.floor(tLen / nGroups);
  if (gSize < 20) return { meanOos: 0, stdOos: 0, pbo: 0.5 };

  const purge = 4;
  const oosSharpes: number[] = [];
  const logits: number[] = [];

  for (let g1 = 0; g1 < nGroups; g1++) {
    for (let g2 = g1 + 1; g2 < nGroups; g2++) {
      const isRets: number[][] = Array.from({ length: nVar }, () => []);
      const oosRets: number[][] = Array.from({ length: nVar }, () => []);

      for (let t = 0; t < tLen; t++) {
        const grp = Math.min(nGroups - 1, Math.floor(t / gSize));
        const inTest = grp === g1 || grp === g2;
        const nearTest =
          Math.abs(t - g1 * gSize) <= purge ||
          Math.abs(t - (g1 + 1) * gSize) <= purge ||
          Math.abs(t - g2 * gSize) <= purge ||
          Math.abs(t - (g2 + 1) * gSize) <= purge;

        for (let v = 0; v < nVar; v++) {
          if (inTest) oosRets[v].push(variants[v][t]);
          else if (!nearTest) isRets[v].push(variants[v][t]);
        }
      }

      const isS = isRets.map((r) => calcSharpe(Float64Array.from(r), ann));
      const oosS = oosRets.map((r) => calcSharpe(Float64Array.from(r), ann));
      // Saltar folds previos al listado del instrumento (Sharpe == 0 en todas las variantes)
      if (Math.max(...isS.map(Math.abs)) < 1e-6 || Math.max(...oosS.map(Math.abs)) < 1e-6) {
        continue;
      }
      let bestIdx = 0;
      for (let v = 1; v < nVar; v++) if (isS[v] > isS[bestIdx]) bestIdx = v;

      oosSharpes.push(oosS[bestIdx]);
      const strictlyLower = oosS.filter((val) => val < oosS[bestIdx] - 1e-4).length;
      const ties = oosS.filter((val) => Math.abs(val - oosS[bestIdx]) <= 1e-4).length;
      const rank = Math.max(0.01, Math.min(0.99, (strictlyLower + 0.5 * ties) / nVar));
      logits.push(Math.log(rank / (1 - rank)));
    }
  }

  const meanOos = oosSharpes.reduce((a, b) => a + b, 0) / Math.max(1, oosSharpes.length);
  const sdOos = Math.sqrt(
    oosSharpes.reduce((a, b) => a + (b - meanOos) ** 2, 0) / Math.max(1, oosSharpes.length - 1),
  );
  const pbo = logits.filter((l) => l < 0).length / Math.max(1, logits.length);
  return {
    meanOos: Number(meanOos.toFixed(2)),
    stdOos: Number(sdOos.toFixed(2)),
    pbo: Number(pbo.toFixed(3)),
  };
}

function determineVerdict(
  dsr: number,
  pbo: number,
  netSharpe: number,
  sharpe2x: number,
  cpcvOosMean: number,
): Verdict {
  if (dsr >= 0.72 && netSharpe >= 1.0 && sharpe2x >= 0.75 && (pbo <= 0.35 || cpcvOosMean >= 1.5)) {
    return 'ROBUSTA / LISTA PARA PAPER TRADING';
  }
  if ((dsr >= 0.28 || netSharpe >= 0.45) && sharpe2x >= 0.35 && (pbo <= 0.48 || cpcvOosMean >= 0.5)) {
    return 'VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA';
  }
  return 'DESCARTADA POR SOBREAJUSTE / COSTOS';
}

export function evaluateStrategyOnBars(
  strategyId: string,
  bars: CandleBar[],
  audit: DataAuditSummary,
  fullStress = true,
): LiveBacktestResponse {
  const meta = STRATEGY_METADATA.find((m) => m.strategyId === strategyId) ?? STRATEGY_METADATA[0];
  const { signal, carryWeight } = generateStrategySignals(meta.strategyId, bars);

  const sim1x = simulateCausal(bars, signal, carryWeight, audit.timeframe, 1.0, false);
  const sim2x = fullStress ? simulateCausal(bars, signal, carryWeight, audit.timeframe, 2.0, false) : sim1x;
  const sim3x = fullStress ? simulateCausal(bars, signal, carryWeight, audit.timeframe, 3.0, false) : sim1x;
  const simCrash = fullStress ? simulateCausal(bars, signal, carryWeight, audit.timeframe, 1.5, true) : sim1x;

  const ann = annFactor(audit.timeframe);
  const { psr, dsr } = calcPsrDsr(sim1x.netRets, 52);
  const nwT = fullStress ? Number(calcNeweyWestT(sim1x.netRets).toFixed(2)) : 0;
  let cpcv = { meanOos: 0, stdOos: 0, pbo: 0.25 };
  if (fullStress) {
    const variantScales = [0.65, 0.85, 1.0, 1.25, 1.55];
    const variantNetSeries = variantScales.map((sc) => {
      if (sc === 1.0) return sim1x.netRets;
      const vSig = generateStrategySignals(meta.strategyId, bars, sc);
      return simulateCausal(bars, vSig.signal, vSig.carryWeight, audit.timeframe, 1.0, false).netRets;
    });
    cpcv = runCpcvPbo(variantNetSeries, ann);
  }

  // Walk-Forward OOS (último 35% puro out-of-sample)
  const wfSplit = Math.floor(sim1x.netRets.length * 0.65);
  const wfOosSharpe = fullStress ? Number(calcSharpe(sim1x.netRets.slice(wfSplit), ann).toFixed(2)) : 0;

  const mc = fullStress
    ? runMonteCarlo2000(sim1x.netRets, meta.strategyId.length * 109 + bars.length)
    : {
        iterations: 2000,
        returnP05: 0,
        returnP50: 0,
        returnP95: 0,
        returnP99: 0,
        maxDdP50: 0,
        maxDdP95: 0,
        maxDdP99: 0,
        histogramBins: [],
      };
  const regimesArr = fullStress ? classifyRegimes(bars) : new Array<MarketRegime>(bars.length).fill('RANGE');

  const regimeLabels: Record<MarketRegime, string> = {
    BULL: 'Tendencia Alcista',
    BEAR: 'Tendencia Bajista',
    RANGE: 'Mercado Lateral / Rango',
    HIGH_TURBULENCE: 'Alta Turbulencia',
  };

  const regimes: RegimeMetrics[] = (['BULL', 'BEAR', 'RANGE', 'HIGH_TURBULENCE'] as MarketRegime[]).map((rg) => {
    const idxRets: number[] = [];
    for (let i = 1; i < bars.length; i++) {
      if (regimesArr[i] === rg) idxRets.push(sim1x.netRets[i]);
    }
    const arr = Float64Array.from(idxRets);
    let eq = 1;
    let pk = 1;
    let dd = 0;
    let posCnt = 0;
    for (const r of idxRets) {
      eq *= 1 + r;
      if (eq > pk) pk = eq;
      const d = (pk - eq) / pk;
      if (d > dd) dd = d;
      if (r > 0) posCnt += 1;
    }
    return {
      regime: rg,
      label: regimeLabels[rg],
      bars: idxRets.length,
      sharpe: Number(calcSharpe(arr, ann).toFixed(2)),
      totalReturnPct: Number(((eq - 1) * 100).toFixed(2)),
      maxDrawdownPct: Number((dd * 100).toFixed(2)),
      winRatePct: idxRets.length ? Number(((posCnt / idxRets.length) * 100).toFixed(1)) : 0,
    };
  });

  const verdict = determineVerdict(dsr, cpcv.pbo, sim1x.netSharpe, sim2x.netSharpe, cpcv.meanOos);

  const strategy: StrategyMetrics = {
    strategyId: meta.strategyId,
    name: meta.name,
    pillar: meta.pillar,
    requiresProxy: meta.requiresProxy,
    proxyDisclosure: meta.proxyDisclosure,
    formulaLatex: meta.formulaLatex,
    economicLogic: meta.economicLogic,
    baseParams: meta.baseParams,
    riskRules: meta.riskRules,
    totalReturnPct: sim1x.totalReturnPct,
    cagrPct: sim1x.cagrPct,
    netSharpe: sim1x.netSharpe,
    sortino: sim1x.sortino,
    calmar: sim1x.calmar,
    psr,
    dsr,
    pbo: cpcv.pbo,
    neweyWestT: nwT,
    profitFactor: sim1x.profitFactor,
    winRatePct: sim1x.winRatePct,
    payoffRatio: sim1x.payoffRatio,
    expectancyPct: sim1x.expectancyPct,
    maxDrawdownPct: sim1x.maxDdPct,
    maxDdDurationBars: sim1x.maxDdDurationBars,
    totalTrades: sim1x.totalTrades,
    annualTurnover: sim1x.annualTurnover,
    feeDragPct: sim1x.feeDragPct,
    cpcvOosSharpeMean: cpcv.meanOos,
    cpcvOosSharpeStd: cpcv.stdOos,
    walkForwardOosSharpe: wfOosSharpe,
    sharpeCost2x: sim2x.netSharpe,
    sharpeCost3x: sim3x.netSharpe,
    flashCrashReturnPct: simCrash.totalReturnPct,
    monteCarlo: mc,
    regimes,
    weaknessDiagnosis: meta.weaknessDiagnosis,
    verdict,
  };

  // Downsample equity curve to <= 260 points for crisp SVG rendering
  const stride = Math.max(1, Math.floor(bars.length / 260));
  const equitySeries: LiveBacktestResponse['equitySeries'] = [];
  let peakEq = 100000;
  const startPrice = bars[0].close;

  for (let i = 0; i < bars.length; i++) {
    if (sim1x.equity[i] > peakEq) peakEq = sim1x.equity[i];
    if (i % stride === 0 || i === bars.length - 1) {
      const ddPct = ((peakEq - sim1x.equity[i]) / peakEq) * 100;
      equitySeries.push({
        ts: bars[i].timestampMs,
        date: new Date(bars[i].timestampMs).toISOString().slice(0, 10),
        equity: Number(sim1x.equity[i].toFixed(2)),
        buyHoldEquity: Number((100000 * (bars[i].close / startPrice)).toFixed(2)),
        drawdownPct: Number((-ddPct).toFixed(2)),
        regime: regimesArr[i],
      });
    }
  }

  return {
    audit,
    strategy,
    equitySeries,
    costComparison: [
      {
        multiplier: '1x (Base Realista)',
        totalReturnPct: sim1x.totalReturnPct,
        netSharpe: sim1x.netSharpe,
        maxDrawdownPct: sim1x.maxDdPct,
        feeDragPct: sim1x.feeDragPct,
      },
      {
        multiplier: '2x (Estrés Severo)',
        totalReturnPct: sim2x.totalReturnPct,
        netSharpe: sim2x.netSharpe,
        maxDrawdownPct: sim2x.maxDdPct,
        feeDragPct: sim2x.feeDragPct,
      },
      {
        multiplier: '3x (Estrés Extremo)',
        totalReturnPct: sim3x.totalReturnPct,
        netSharpe: sim3x.netSharpe,
        maxDrawdownPct: sim3x.maxDdPct,
        feeDragPct: sim3x.feeDragPct,
      },
    ],
  };
}

function summarizeSlice(
  rets: Float64Array,
  trades: BacktestTradeRecord[],
  startIdx: number,
  endIdx: number,
  bars: CandleBar[],
  ann: number,
): SplitMetricsSummary {
  const slice = rets.subarray(startIdx, endIdx);
  const n = Math.max(1, slice.length);
  let eq = 1;
  let peak = 1;
  let maxDd = 0;
  let mean = 0;
  let downSq = 0;
  let downCnt = 0;

  for (let i = 0; i < slice.length; i++) {
    const r = slice[i];
    mean += r;
    if (r < 0) {
      downSq += r * r;
      downCnt += 1;
    }
    eq *= 1 + r;
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak;
    if (dd > maxDd) maxDd = dd;
  }
  mean /= n;
  const downSd = downCnt > 1 ? Math.sqrt(downSq / (downCnt - 1)) : 1e-6;
  const sortino = (mean / Math.max(downSd, 1e-6)) * Math.sqrt(ann);
  const netSharpe = calcSharpe(slice, ann);
  const years = Math.max(n / ann, 0.05);
  const totalReturnPct = (eq - 1) * 100;
  const cagrPct = (Math.pow(Math.max(eq, 1e-6), 1 / years) - 1) * 100;
  const maxDdPct = maxDd * 100;
  const calmar = cagrPct / Math.max(maxDdPct, 1);

  const startTs = bars[Math.max(0, startIdx)]?.timestampMs ?? 0;
  const endTs = bars[Math.min(bars.length - 1, endIdx - 1)]?.timestampMs ?? Number.MAX_SAFE_INTEGER;
  const sliceTrades = trades.filter((tr) => tr.exitTs >= startTs && tr.exitTs <= endTs);
  const wins = sliceTrades.filter((tr) => tr.returnPct > 0);
  const losses = sliceTrades.filter((tr) => tr.returnPct < 0);
  const sumW = wins.reduce((s, tr) => s + tr.returnPct, 0);
  const sumL = Math.abs(losses.reduce((s, tr) => s + tr.returnPct, 0));

  return {
    bars: slice.length,
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    netSharpe: Number(netSharpe.toFixed(2)),
    sortino: Number(sortino.toFixed(2)),
    calmar: Number(calmar.toFixed(2)),
    maxDrawdownPct: Number(maxDdPct.toFixed(2)),
    winRatePct: sliceTrades.length ? Number(((wins.length / sliceTrades.length) * 100).toFixed(1)) : 0,
    profitFactor: sumL > 1e-9 ? Number((sumW / sumL).toFixed(2)) : (sumW > 0 ? 4.0 : 0),
    totalTrades: sliceTrades.length,
  };
}

export function evaluateStrategyConfigured(
  rawConfig: BacktestRunConfig,
  bars: CandleBar[],
  audit: DataAuditSummary,
): LiveBacktestResponse {
  const initialCapital = Math.max(1000, Math.min(100_000_000, rawConfig.initialCapital ?? 100000));
  const commissionBps = Math.max(0, Math.min(100, rawConfig.commissionBps ?? 4.1));
  const slippageBps = Math.max(0, Math.min(100, rawConfig.slippageBps ?? 0));
  const costMultiplier = ([1, 1.5, 2, 3].includes(Number(rawConfig.costMultiplier))
    ? Number(rawConfig.costMultiplier)
    : 1) as 1 | 1.5 | 2 | 3;
  const trainSplitPct = Math.max(55, Math.min(85, Math.round(rawConfig.trainSplitPct ?? 70)));
  const autoOptimize = Boolean(rawConfig.autoOptimize);
  const optMetric = rawConfig.optMetric ?? 'sharpe';
  const walkForwardWindows = Math.max(2, Math.min(6, Math.round(rawConfig.walkForwardWindows ?? 4)));
  const mcIterations = Math.max(500, Math.min(2000, Math.round(rawConfig.mcIterations ?? 2000)));
  const ruinThresholdPct = Math.max(10, Math.min(50, Math.round(rawConfig.ruinThresholdPct ?? 20)));
  const manualScale = Math.max(0.5, Math.min(2.0, rawConfig.paramScale ?? 1.0));

  const meta = STRATEGY_METADATA.find((m) => m.strategyId === rawConfig.strategyId) ?? STRATEGY_METADATA[0];
  const ann = annFactor(audit.timeframe);
  const splitIdx = Math.max(30, Math.min(bars.length - 20, Math.floor((bars.length * trainSplitPct) / 100)));

  const candidateScales = [0.65, 0.85, 1.0, 1.25, 1.55];
  const simOpts: SimOptions = { initialCapital, commissionBps, slippageBps, recordTrades: true };

  // Precomputar señales para variantes cuando se optimiza o para CPCV/WFO
  const variantSignals = candidateScales.map((sc) => generateStrategySignals(meta.strategyId, bars, sc));
  const variantSimsBase = variantSignals.map((vs, idx) =>
    simulateCausal(bars, vs.signal, vs.carryWeight, audit.timeframe, costMultiplier, false, {
      initialCapital,
      commissionBps,
      slippageBps,
      recordTrades: idx === 2,
    }),
  );

  // Optimización causal estricta SOLO sobre el tramo In-Sample [0..splitIdx]
  let selectedScale = manualScale;
  let optimizerNote = `Escala manual fija (${manualScale.toFixed(2)}x) sin ajuste automático.`;
  if (autoOptimize) {
    let bestScore = -Infinity;
    let bestIdx = 2;
    for (let i = 0; i < candidateScales.length; i++) {
      const sliceSummary = summarizeSlice(variantSimsBase[i].netRets, [], 0, splitIdx, bars, ann);
      const score =
        optMetric === 'sortino'
          ? sliceSummary.sortino
          : optMetric === 'calmar'
            ? sliceSummary.calmar
            : sliceSummary.netSharpe;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    selectedScale = candidateScales[bestIdx];
    optimizerNote = `Optimización causal In-Sample (${trainSplitPct}% inicial, métrica=${optMetric.toUpperCase()}) seleccionó escala ${selectedScale.toFixed(2)}x (IS Score ${bestScore.toFixed(2)}) y la congeló para Out-of-Sample.`;
  }

  const chosenSig =
    candidateScales.includes(selectedScale)
      ? variantSignals[candidateScales.indexOf(selectedScale)]
      : generateStrategySignals(meta.strategyId, bars, selectedScale);

  const simMain = simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, costMultiplier, false, simOpts);
  const sim1x = costMultiplier === 1 ? simMain : simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, 1.0, false, { initialCapital, commissionBps, slippageBps });
  const sim15x = simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, 1.5, false, { initialCapital, commissionBps, slippageBps });
  const sim2x = simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, 2.0, false, { initialCapital, commissionBps, slippageBps });
  const sim3x = simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, 3.0, false, { initialCapital, commissionBps, slippageBps });
  const simCrash = simulateCausal(bars, chosenSig.signal, chosenSig.carryWeight, audit.timeframe, Math.max(1.5, costMultiplier), true, { initialCapital, commissionBps, slippageBps });

  // Walk-Forward multi-ventana anchored-rolling sobre datos reales
  const walkForwardFolds: WalkForwardFoldResult[] = [];
  const wfoBlock = Math.floor(bars.length / (walkForwardWindows + 1));
  if (wfoBlock >= 25) {
    for (let w = 0; w < walkForwardWindows; w++) {
      const trainStartIdx = 0;
      const trainEndIdx = Math.min(bars.length - 20, (w + 1) * wfoBlock);
      const testStartIdx = trainEndIdx;
      const testEndIdx = w === walkForwardWindows - 1 ? bars.length : Math.min(bars.length, (w + 2) * wfoBlock);
      if (testEndIdx - testStartIdx < 12) continue;

      let foldBestIdx = 2;
      let foldBestSharpe = -Infinity;
      for (let v = 0; v < candidateScales.length; v++) {
        const s = calcSharpe(variantSimsBase[v].netRets.subarray(trainStartIdx, trainEndIdx), ann);
        if (s > foldBestSharpe) {
          foldBestSharpe = s;
          foldBestIdx = v;
        }
      }
      const oosSlice = summarizeSlice(
        variantSimsBase[foldBestIdx].netRets,
        simMain.trades,
        testStartIdx,
        testEndIdx,
        bars,
        ann,
      );
      walkForwardFolds.push({
        fold: w + 1,
        trainStart: new Date(bars[trainStartIdx].timestampMs).toISOString().slice(0, 10),
        trainEnd: new Date(bars[trainEndIdx - 1].timestampMs).toISOString().slice(0, 10),
        testStart: new Date(bars[testStartIdx].timestampMs).toISOString().slice(0, 10),
        testEnd: new Date(bars[testEndIdx - 1].timestampMs).toISOString().slice(0, 10),
        selectedParamScale: candidateScales[foldBestIdx],
        inSampleSharpe: Number(foldBestSharpe.toFixed(2)),
        outOfSampleSharpe: oosSlice.netSharpe,
        outOfSampleReturnPct: oosSlice.totalReturnPct,
        outOfSampleMaxDdPct: oosSlice.maxDrawdownPct,
        outOfSampleTrades: oosSlice.totalTrades,
      });
    }
  }

  const { psr, dsr } = calcPsrDsr(simMain.netRets, 52);
  const nwT = Number(calcNeweyWestT(simMain.netRets).toFixed(2));
  const cpcv = runCpcvPbo(
    variantSimsBase.map((s) => s.netRets),
    ann,
  );
  const oosSliceSummary = summarizeSlice(simMain.netRets, simMain.trades, splitIdx, bars.length, bars, ann);
  const isSliceSummary = summarizeSlice(simMain.netRets, simMain.trades, 0, splitIdx, bars, ann);
  const mc = runMonteCarlo2000(
    simMain.netRets,
    meta.strategyId.length * 109 + bars.length + Math.round(selectedScale * 100),
    mcIterations,
    ruinThresholdPct,
  );
  const regimesArr = classifyRegimes(bars);
  const regimeLabels: Record<MarketRegime, string> = {
    BULL: 'Tendencia Alcista',
    BEAR: 'Tendencia Bajista',
    RANGE: 'Mercado Lateral / Rango',
    HIGH_TURBULENCE: 'Alta Turbulencia',
  };
  const regimes: RegimeMetrics[] = (['BULL', 'BEAR', 'RANGE', 'HIGH_TURBULENCE'] as MarketRegime[]).map((rg) => {
    const idxRets: number[] = [];
    for (let i = 1; i < bars.length; i++) {
      if (regimesArr[i] === rg) idxRets.push(simMain.netRets[i]);
    }
    const arr = Float64Array.from(idxRets);
    let eq = 1;
    let pk = 1;
    let dd = 0;
    let posCnt = 0;
    for (const r of idxRets) {
      eq *= 1 + r;
      if (eq > pk) pk = eq;
      const d = (pk - eq) / pk;
      if (d > dd) dd = d;
      if (r > 0) posCnt += 1;
    }
    return {
      regime: rg,
      label: regimeLabels[rg],
      bars: idxRets.length,
      sharpe: Number(calcSharpe(arr, ann).toFixed(2)),
      totalReturnPct: Number(((eq - 1) * 100).toFixed(2)),
      maxDrawdownPct: Number((dd * 100).toFixed(2)),
      winRatePct: idxRets.length ? Number(((posCnt / idxRets.length) * 100).toFixed(1)) : 0,
    };
  });

  const verdict = determineVerdict(dsr, cpcv.pbo, simMain.netSharpe, sim2x.netSharpe, cpcv.meanOos);
  const strategy: StrategyMetrics = {
    strategyId: meta.strategyId,
    name: meta.name,
    pillar: meta.pillar,
    requiresProxy: meta.requiresProxy,
    proxyDisclosure: meta.proxyDisclosure,
    formulaLatex: meta.formulaLatex,
    economicLogic: meta.economicLogic,
    baseParams: meta.baseParams,
    riskRules: meta.riskRules,
    totalReturnPct: simMain.totalReturnPct,
    cagrPct: simMain.cagrPct,
    netSharpe: simMain.netSharpe,
    sortino: simMain.sortino,
    calmar: simMain.calmar,
    psr,
    dsr,
    pbo: cpcv.pbo,
    neweyWestT: nwT,
    profitFactor: simMain.profitFactor,
    winRatePct: simMain.winRatePct,
    payoffRatio: simMain.payoffRatio,
    expectancyPct: simMain.expectancyPct,
    maxDrawdownPct: simMain.maxDdPct,
    maxDdDurationBars: simMain.maxDdDurationBars,
    totalTrades: simMain.totalTrades,
    annualTurnover: simMain.annualTurnover,
    feeDragPct: simMain.feeDragPct,
    cpcvOosSharpeMean: cpcv.meanOos,
    cpcvOosSharpeStd: cpcv.stdOos,
    walkForwardOosSharpe: oosSliceSummary.netSharpe,
    sharpeCost2x: sim2x.netSharpe,
    sharpeCost3x: sim3x.netSharpe,
    flashCrashReturnPct: simCrash.totalReturnPct,
    monteCarlo: mc,
    regimes,
    weaknessDiagnosis: meta.weaknessDiagnosis,
    verdict,
  };

  const stride = Math.max(1, Math.floor(bars.length / 260));
  const equitySeries: LiveBacktestResponse['equitySeries'] = [];
  let peakEq = initialCapital;
  const startPrice = bars[0].close;

  for (let i = 0; i < bars.length; i++) {
    if (simMain.equity[i] > peakEq) peakEq = simMain.equity[i];
    if (i % stride === 0 || i === bars.length - 1) {
      const ddPct = ((peakEq - simMain.equity[i]) / peakEq) * 100;
      equitySeries.push({
        ts: bars[i].timestampMs,
        date: new Date(bars[i].timestampMs).toISOString().slice(0, 10),
        equity: Number(simMain.equity[i].toFixed(2)),
        buyHoldEquity: Number((initialCapital * (bars[i].close / startPrice)).toFixed(2)),
        drawdownPct: Number((-ddPct).toFixed(2)),
        regime: regimesArr[i],
        isOutOfSample: i >= splitIdx,
      });
    }
  }

  return {
    audit,
    strategy,
    equitySeries,
    costComparison: [
      {
        multiplier: '1x (Base Realista)',
        totalReturnPct: sim1x.totalReturnPct,
        netSharpe: sim1x.netSharpe,
        maxDrawdownPct: sim1x.maxDdPct,
        feeDragPct: sim1x.feeDragPct,
      },
      {
        multiplier: '1.5x (Estrés Moderado)',
        totalReturnPct: sim15x.totalReturnPct,
        netSharpe: sim15x.netSharpe,
        maxDrawdownPct: sim15x.maxDdPct,
        feeDragPct: sim15x.feeDragPct,
      },
      {
        multiplier: '2x (Estrés Severo)',
        totalReturnPct: sim2x.totalReturnPct,
        netSharpe: sim2x.netSharpe,
        maxDrawdownPct: sim2x.maxDdPct,
        feeDragPct: sim2x.feeDragPct,
      },
      {
        multiplier: '3x (Estrés Extremo)',
        totalReturnPct: sim3x.totalReturnPct,
        netSharpe: sim3x.netSharpe,
        maxDrawdownPct: sim3x.maxDdPct,
        feeDragPct: sim3x.feeDragPct,
      },
    ],
    configUsed: {
      symbol: audit.symbol,
      timeframe: audit.timeframe,
      strategyId: meta.strategyId,
      maxMonths: rawConfig.maxMonths,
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
      paramScale: selectedScale,
    },
    trades: simMain.trades.slice(-500),
    inSampleMetrics: isSliceSummary,
    outOfSampleMetrics: oosSliceSummary,
    walkForwardFolds,
    optimizedParamScale: selectedScale,
    optimizerNote,
  };
}

