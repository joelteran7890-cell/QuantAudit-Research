import { ALL_TIMEFRAMES, loadAlignedMarketData, TF_SECONDS, UNIVERSE_30 } from './marketData.ts';
import { generateStrategySignals, STRATEGY_METADATA } from './quantStrategies.ts';
import type { CandleBar, Timeframe } from './types.ts';

export type EngineMode =
  | 'MATRIX_V5_ONLY'
  | 'QUANTAUDIT_ONLY'
  | 'COMBINED_WEIGHTED'
  | 'COMBINED_FILTER'
  | 'COMBINED_CONFIRM_ALL';

export interface EvaluateComboPayload {
  symbol: string;
  timeframe: Timeframe;
  costMultiplier?: number;
  commissionBps?: number;
  slippageBps?: number;
  config: {
    prob_min: number;
    ensemble: {
      engine_mode: EngineMode;
      matrix_v5_weight: number;
      min_consensus_score: number;
      min_votes_pct: number;
      exit_on_opposite_signal: boolean;
      use_sl_tp_brackets: boolean;
    };
    quantaudit_strategies: {
      id: string;
      enabled: boolean;
      weight: number;
      param_scale: number;
      role: 'signal' | 'filter';
    }[];
    indicators: {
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
    };
    weights: {
      pillar_ema_price: number;
      pillar_ema_trend: number;
      pillar_rsi: number;
      pillar_macd: number;
      pillar_volume: number;
      bonus_sweep: number;
      bonus_fvg: number;
      bonus_poc: number;
    };
    filters: {
      range_lookback: number;
      range_atr_mult: number;
      sweep_lookback: number;
      poc_atr_mult: number;
      sl_atr_mult: number;
      tp_atr_mult: number;
      default_buffer_sl: number;
      symbol_buffers: Record<string, number>;
    };
  };
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function emaArray(values: Float64Array, span: number): Float64Array {
  const n = values.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  const alpha = 2 / (Math.max(1, span) + 1);
  out[0] = values[0];
  for (let i = 1; i < n; i++) {
    out[i] = alpha * values[i] + (1 - alpha) * out[i - 1];
  }
  return out;
}

function computeMatrixV5Series(
  bars: CandleBar[],
  symbol: string,
  cfg: EvaluateComboPayload['config'],
): { signal: Int8Array; probPct: Float64Array; atr: Float64Array } {
  const n = bars.length;
  const close = new Float64Array(n);
  const open = new Float64Array(n);
  const high = new Float64Array(n);
  const low = new Float64Array(n);
  const vol = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    close[i] = bars[i].close;
    open[i] = bars[i].open;
    high[i] = bars[i].high;
    low[i] = bars[i].low;
    vol[i] = bars[i].volume;
  }

  const ind = cfg.indicators;
  const emaFast = emaArray(close, clamp(Math.round(ind.ema_fast), 2, 200));
  const emaSlow = emaArray(close, clamp(Math.round(ind.ema_slow), 5, 400));

  // Wilder RSI with zero-loss protection
  const rsiPeriod = clamp(Math.round(ind.rsi_period), 2, 100);
  const rsiAlpha = 1 / rsiPeriod;
  const rsi = new Float64Array(n).fill(50);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < n; i++) {
    const diff = close[i] - close[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    if (i === 1) {
      avgGain = gain;
      avgLoss = loss;
    } else {
      avgGain = rsiAlpha * gain + (1 - rsiAlpha) * avgGain;
      avgLoss = rsiAlpha * loss + (1 - rsiAlpha) * avgLoss;
    }
    if (i >= rsiPeriod) {
      if (avgLoss < 1e-12) rsi[i] = avgGain > 1e-12 ? 100 : 50;
      else rsi[i] = 100 - 100 / (1 + avgGain / avgLoss);
    }
  }

  // MACD Histogram
  const macdFast = emaArray(close, clamp(Math.round(ind.macd_fast), 2, 100));
  const macdSlow = emaArray(close, clamp(Math.round(ind.macd_slow), 3, 200));
  const macdLine = new Float64Array(n);
  for (let i = 0; i < n; i++) macdLine[i] = macdFast[i] - macdSlow[i];
  const macdSig = emaArray(macdLine, clamp(Math.round(ind.macd_signal), 2, 100));
  const macdHist = new Float64Array(n);
  for (let i = 0; i < n; i++) macdHist[i] = macdLine[i] - macdSig[i];

  // Wilder ATR
  const atrPeriod = clamp(Math.round(ind.atr_period), 2, 100);
  const atrAlpha = 1 / atrPeriod;
  const atr = new Float64Array(n);
  let trEma = 0;
  for (let i = 0; i < n; i++) {
    const hl = high[i] - low[i];
    const hc = i > 0 ? Math.abs(high[i] - close[i - 1]) : hl;
    const lc = i > 0 ? Math.abs(low[i] - close[i - 1]) : hl;
    const tr = Math.max(hl, hc, lc);
    if (i === 0) trEma = tr;
    else trEma = atrAlpha * tr + (1 - atrAlpha) * trEma;
    if (i >= atrPeriod - 1) atr[i] = trEma;
  }

  // Volume average
  const volLb = clamp(Math.round(ind.vol_lookback), 2, 200);
  const volMult = clamp(ind.vol_multiplier, 0.1, 10);
  const volPrefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) volPrefix[i + 1] = volPrefix[i] + vol[i];

  const flt = cfg.filters;
  const w = cfg.weights;
  const rLb = clamp(Math.round(flt.range_lookback), 3, 100);
  const swLb = clamp(Math.round(flt.sweep_lookback), 3, 100);
  const pocLb = clamp(Math.round(ind.poc_lookback), 20, 250);
  const pocBins = clamp(Math.round(ind.poc_bins), 5, 60);
  const probMin = clamp(cfg.prob_min, 10, 100);

  // Buffer lookup (validates config parity)
  void symbol;

  const signal = new Int8Array(n);
  const probPct = new Float64Array(n);
  const warmup = Math.max(25, rLb + 2, swLb + 2, atrPeriod + 2);
  const binVol = new Float64Array(pocBins);

  for (let i = warmup; i < n; i++) {
    const curAtr = atr[i];
    if (curAtr <= 0) continue;

    // Range filter
    let rHi = -Infinity;
    let rLo = Infinity;
    for (let j = i - rLb + 1; j <= i; j++) {
      if (high[j] > rHi) rHi = high[j];
      if (low[j] < rLo) rLo = low[j];
    }
    if (rHi - rLo < flt.range_atr_mult * curAtr) continue;

    const c = close[i];
    const p1 = close[i - 1];
    const p2 = close[i - 2];

    const blockLong = c < p1 && p1 < p2 && c < open[i];
    const blockShort = c > p1 && p1 > p2 && c > open[i];

    const volAvg = i >= volLb - 1 ? (volPrefix[i + 1] - volPrefix[i + 1 - volLb]) / volLb : vol[i];
    const volHigh = vol[i] >= volAvg * volMult;

    let pLong = 0;
    let pShort = 0;

    if (!blockLong) {
      if (c > emaFast[i]) pLong += w.pillar_ema_price;
      if (emaFast[i] > emaSlow[i]) pLong += w.pillar_ema_trend;
      if (rsi[i] > 50) pLong += w.pillar_rsi;
      if (macdHist[i] > 0) pLong += w.pillar_macd;
      if (volHigh) pLong += w.pillar_volume;
    }

    if (!blockShort) {
      if (c < emaFast[i]) pShort += w.pillar_ema_price;
      if (emaFast[i] < emaSlow[i]) pShort += w.pillar_ema_trend;
      if (rsi[i] < 50) pShort += w.pillar_rsi;
      if (macdHist[i] < 0) pShort += w.pillar_macd;
      if (volHigh) pShort += w.pillar_volume;
    }

    // Sweep
    let swHi = -Infinity;
    let swLo = Infinity;
    for (let j = i - swLb; j < i; j++) {
      if (j < 0) continue;
      if (high[j] > swHi) swHi = high[j];
      if (low[j] < swLo) swLo = low[j];
    }
    if (!blockLong && low[i] < swLo && c > swLo) pLong += w.bonus_sweep;
    if (!blockShort && high[i] > swHi && c < swHi) pShort += w.bonus_sweep;

    // FVG
    if (!blockLong && low[i] > high[i - 2]) pLong += w.bonus_fvg;
    if (!blockShort && high[i] < low[i - 2]) pShort += w.bonus_fvg;

    // Rolling POC (causal window ending at i)
    const pStart = Math.max(0, i - pocLb + 1);
    let minP = Infinity;
    let maxP = -Infinity;
    for (let j = pStart; j <= i; j++) {
      if (low[j] < minP) minP = low[j];
      if (high[j] > maxP) maxP = high[j];
    }
    let poc = c;
    if (maxP > minP) {
      binVol.fill(0);
      const span = maxP - minP;
      for (let j = pStart; j <= i; j++) {
        const idx = Math.min(pocBins - 1, Math.max(0, Math.floor(((close[j] - minP) / span) * pocBins)));
        binVol[idx] += vol[j];
      }
      let bestIdx = 0;
      for (let b = 1; b < pocBins; b++) {
        if (binVol[b] > binVol[bestIdx]) bestIdx = b;
      }
      poc = minP + ((bestIdx + 0.5) / pocBins) * span;
    }

    if (Math.abs(c - poc) <= flt.poc_atr_mult * curAtr) {
      if (!blockLong && c > p1) pLong += w.bonus_poc;
      else if (!blockShort) pShort += w.bonus_poc;
    }

    pLong = clamp(pLong, 0, 100);
    pShort = clamp(pShort, 0, 100);

    if (pLong >= probMin && pLong >= pShort && !blockLong) {
      signal[i] = 1;
      probPct[i] = pLong;
    } else if (pShort >= probMin && pShort > pLong && !blockShort) {
      signal[i] = -1;
      probPct[i] = pShort;
    } else {
      signal[i] = 0;
      probPct[i] = Math.max(pLong, pShort);
    }
  }

  return { signal, probPct, atr };
}

function getSymbolBuffer(symbol: string, filters: EvaluateComboPayload['config']['filters']): number {
  const map = filters.symbol_buffers ?? {};
  for (const [k, v] of Object.entries(map)) {
    if (k && symbol.includes(k.toUpperCase()) && Number.isFinite(Number(v)) && Number(v) >= 0) {
      return Number(v);
    }
  }
  return Math.max(0, Number(filters.default_buffer_sl) || 0);
}

export async function evaluateTermuxCombo(payload: EvaluateComboPayload) {
  const rawSym = String(payload.symbol || 'BTCUSDT').toUpperCase().trim();
  const symbol = UNIVERSE_30.some((a) => a.symbol === rawSym) ? rawSym : 'BTCUSDT';
  const tfRaw = String(payload.timeframe || '15m') as Timeframe;
  const timeframe = ALL_TIMEFRAMES.includes(tfRaw) ? tfRaw : ('15m' as Timeframe);
  const costMult = clamp(Number(payload.costMultiplier ?? 1), 0.5, 5);
  const feeRate = ((Number(payload.commissionBps ?? 4.1) + Number(payload.slippageBps ?? 1.5)) * costMult) / 10000;

  const { bars, audit } = await loadAlignedMarketData(symbol, timeframe, 24);
  if (bars.length < 80) {
    throw new Error(`Datos históricos insuficientes para ${symbol} ${timeframe}.`);
  }

  const cfg = payload.config;
  const matrix = computeMatrixV5Series(bars, symbol, cfg);
  const validIds = new Set(STRATEGY_METADATA.map((m) => m.strategyId));

  const enabledSlots = (cfg.quantaudit_strategies ?? []).filter(
    (s) => s.enabled && validIds.has(s.id),
  );

  const stratArrays = enabledSlots.map((slot) => {
    const meta = STRATEGY_METADATA.find((m) => m.strategyId === slot.id);
    const scale = clamp(Number(slot.param_scale || 1), 0.5, 2.0);
    const { signal, carryWeight } = generateStrategySignals(slot.id, bars, scale);
    const eff = new Float64Array(bars.length);
    for (let i = 0; i < bars.length; i++) {
      const s = signal[i] ?? 0;
      const cw = carryWeight[i] ?? 0;
      eff[i] = Math.abs(s) >= Math.abs(cw) ? s : cw;
    }
    return {
      slot,
      name: meta?.name ?? slot.id,
      eff,
    };
  });

  const n = bars.length;
  const mode = cfg.ensemble.engine_mode;
  const matrixWeight = clamp(Number(cfg.ensemble.matrix_v5_weight || 40), 0, 100);
  const minConsensus = clamp(Number(cfg.ensemble.min_consensus_score || 0.35), 0.05, 1.0);
  const minVotesPct = clamp(Number(cfg.ensemble.min_votes_pct || 60), 50, 100) / 100;
  const exitOpposite = cfg.ensemble.exit_on_opposite_signal !== false;
  const useBrackets = cfg.ensemble.use_sl_tp_brackets !== false;

  const bufferSl = getSymbolBuffer(symbol, cfg.filters);
  const slMult = clamp(Number(cfg.filters.sl_atr_mult || 1.2), 0.2, 10);
  const tpMult = clamp(Number(cfg.filters.tp_atr_mult || 1.5), 0.2, 20);

  const desiredDir = new Int8Array(n);
  const combinedScore = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const mDir = matrix.signal[i];
    const mSigned = mDir * Math.max(0.5, matrix.probPct[i] / 100);

    if (mode === 'MATRIX_V5_ONLY') {
      desiredDir[i] = mDir;
      combinedScore[i] = mSigned;
      continue;
    }

    if (mode === 'QUANTAUDIT_ONLY') {
      if (stratArrays.length === 0) continue;
      let num = 0;
      let den = 0;
      for (const s of stratArrays) {
        if (s.slot.role === 'signal' || stratArrays.every((x) => x.slot.role === 'filter')) {
          const w = Math.max(0, Number(s.slot.weight) || 0);
          num += s.eff[i] * w;
          den += w;
        }
      }
      const sc = den > 0 ? num / den : 0;
      combinedScore[i] = sc;
      let candidate: -1 | 0 | 1 = sc >= minConsensus ? 1 : sc <= -minConsensus ? -1 : 0;
      // Apply filter-role strategies as veto
      if (candidate !== 0) {
        for (const s of stratArrays) {
          if (s.slot.role === 'filter') {
            const v = s.eff[i];
            if ((candidate === 1 && v < -0.1) || (candidate === -1 && v > 0.1)) {
              candidate = 0;
              break;
            }
          }
        }
      }
      desiredDir[i] = candidate;
      continue;
    }

    if (mode === 'COMBINED_WEIGHTED') {
      let num = mSigned * matrixWeight;
      let den = matrixWeight;
      for (const s of stratArrays) {
        if (s.slot.role === 'signal') {
          const w = Math.max(0, Number(s.slot.weight) || 0);
          num += s.eff[i] * w;
          den += w;
        }
      }
      const sc = den > 0 ? num / den : 0;
      combinedScore[i] = sc;
      let candidate: -1 | 0 | 1 = sc >= minConsensus ? 1 : sc <= -minConsensus ? -1 : 0;
      if (candidate !== 0) {
        for (const s of stratArrays) {
          if (s.slot.role === 'filter') {
            const v = s.eff[i];
            if ((candidate === 1 && v < -0.1) || (candidate === -1 && v > 0.1)) {
              candidate = 0;
              break;
            }
          }
        }
      }
      desiredDir[i] = candidate;
      continue;
    }

    if (mode === 'COMBINED_FILTER') {
      if (mDir === 0) {
        desiredDir[i] = 0;
        combinedScore[i] = 0;
        continue;
      }
      let agree = 0;
      for (const s of stratArrays) {
        const v = s.eff[i];
        if ((mDir === 1 && v >= 0.05) || (mDir === -1 && v <= -0.05)) agree += 1;
      }
      const ratio = stratArrays.length > 0 ? agree / stratArrays.length : 1;
      combinedScore[i] = mDir * ratio;
      desiredDir[i] = ratio >= minVotesPct ? mDir : 0;
      continue;
    }

    // COMBINED_CONFIRM_ALL
    if (mDir === 0) {
      desiredDir[i] = 0;
      combinedScore[i] = 0;
      continue;
    }
    const allMatch = stratArrays.every((s) => (mDir === 1 ? s.eff[i] > 0.05 : s.eff[i] < -0.05));
    combinedScore[i] = allMatch ? mDir : 0;
    desiredDir[i] = allMatch ? mDir : 0;
  }

  // Causal t -> t+1 simulation with optional real ATR SL/TP brackets
  let equity = 100000;
  let peak = equity;
  let maxDd = 0;
  let totalFees = 0;
  let pos: -1 | 0 | 1 = 0;
  let entryPrice = 0;
  let slPrice = 0;
  let tpPrice = 0;
  let entryEquity = equity;

  const barReturns = new Float64Array(n - 1);
  const tradeReturns: number[] = [];
  const bhStart = bars[0].close;
  const rawSeries: { date: string; equity: number; buyHold: number }[] = [];

  for (let i = 0; i < n - 1; i++) {
    const sig = desiredDir[i];
    const nextBar = bars[i + 1];
    const prevEquity = equity;

    // 1. Intrabar bracket check if position is open
    let closedByBracket = false;
    if (pos !== 0 && useBrackets) {
      let exitP: number | null = null;
      if (pos === 1) {
        if (nextBar.low <= slPrice) exitP = slPrice;
        else if (nextBar.high >= tpPrice) exitP = tpPrice;
      } else {
        if (nextBar.high >= slPrice) exitP = slPrice;
        else if (nextBar.low <= tpPrice) exitP = tpPrice;
      }
      if (exitP !== null) {
        const legRet = pos === 1 ? (exitP - bars[i].close) / Math.max(bars[i].close, 1e-9) : (bars[i].close - exitP) / Math.max(bars[i].close, 1e-9);
        const fee = equity * feeRate;
        totalFees += fee;
        equity = Math.max(1, equity * (1 + legRet) - fee);
        tradeReturns.push(((equity - entryEquity) / Math.max(entryEquity, 1)) * 100);
        pos = 0;
        entryPrice = 0;
        closedByBracket = true;
      }
    }

    // 2. Normal signal transitions (strictly t -> t+1)
    if (!closedByBracket) {
      const sigDir: -1 | 0 | 1 = sig > 0 ? 1 : sig < 0 ? -1 : 0;
      const targetPos: -1 | 0 | 1 = exitOpposite ? sigDir : sigDir !== 0 && pos === 0 ? sigDir : pos;
      if (targetPos !== pos) {
        if (pos !== 0) {
          const fee = equity * feeRate;
          totalFees += fee;
          equity = Math.max(1, equity - fee);
          tradeReturns.push(((equity - entryEquity) / Math.max(entryEquity, 1)) * 100);
        }
        pos = targetPos;
        if (pos !== 0) {
          const fee = equity * feeRate;
          totalFees += fee;
          equity = Math.max(1, equity - fee);
          entryEquity = equity;
          entryPrice = bars[i].close;
          const distSl = Math.max(slMult * Math.max(matrix.atr[i], entryPrice * 0.002), bufferSl);
          const distTp = tpMult * Math.max(matrix.atr[i], entryPrice * 0.002);
          slPrice = pos === 1 ? entryPrice - distSl : entryPrice + distSl;
          tpPrice = pos === 1 ? entryPrice + distTp : entryPrice - distTp;
        }
      }

      if (pos !== 0) {
        const r = (nextBar.close - bars[i].close) / Math.max(bars[i].close, 1e-9);
        const funding = nextBar.fundingRate * (pos === 1 ? -1 : 1);
        equity = Math.max(1, equity * (1 + pos * r + funding));
      }
    }

    barReturns[i] = (equity - prevEquity) / Math.max(prevEquity, 1);
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDd) maxDd = dd;

    if (i % Math.max(1, Math.floor(n / 120)) === 0 || i === n - 2) {
      rawSeries.push({
        date: new Date(nextBar.timestampMs).toISOString().slice(0, 16).replace('T', ' '),
        equity: Number(equity.toFixed(2)),
        buyHold: Number(((nextBar.close / Math.max(bhStart, 1e-9)) * 100000).toFixed(2)),
      });
    }
  }

  // Close open trade stats only mentally without altering final mark-to-market
  const totalReturnPct = ((equity - 100000) / 100000) * 100;
  const buyHoldReturnPct = ((bars[n - 1].close - bhStart) / Math.max(bhStart, 1e-9)) * 100;
  const years = Math.max(0.05, ((n - 1) * TF_SECONDS[timeframe]) / (365 * 86400));
  const cagrPct = (Math.pow(Math.max(equity / 100000, 0.001), 1 / years) - 1) * 100;

  const ann = (365 * 86400) / TF_SECONDS[timeframe];
  let mean = 0;
  for (let i = 0; i < barReturns.length; i++) mean += barReturns[i];
  mean /= Math.max(1, barReturns.length);
  let varSum = 0;
  let downSum = 0;
  for (let i = 0; i < barReturns.length; i++) {
    varSum += (barReturns[i] - mean) ** 2;
    if (barReturns[i] < 0) downSum += barReturns[i] ** 2;
  }
  const sd = Math.sqrt(varSum / Math.max(1, barReturns.length - 1));
  const downSd = Math.sqrt(downSum / Math.max(1, barReturns.length - 1));
  const netSharpe = sd > 1e-12 ? (mean / sd) * Math.sqrt(ann) : 0;
  const sortino = downSd > 1e-12 ? (mean / downSd) * Math.sqrt(ann) : 0;

  const wins = tradeReturns.filter((r) => r > 0);
  const losses = tradeReturns.filter((r) => r <= 0);
  const winRatePct = tradeReturns.length > 0 ? (wins.length / tradeReturns.length) * 100 : 0;
  const sumWin = wins.reduce((a, b) => a + b, 0);
  const sumLoss = Math.abs(losses.reduce((a, b) => a + b, 0));
  const profitFactor = sumLoss > 1e-9 ? sumWin / sumLoss : sumWin > 0 ? 5.0 : 0;
  const avgTradePct = tradeReturns.length > 0 ? tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length : 0;
  const feeDragPct = Math.min(100, (totalFees / 100000) * 100);

  // Latest closed candle snapshot (index n - 2 to match strict iloc[-2] causality)
  const snapIdx = Math.max(0, n - 2);
  const dirLabel = (d: number): 'LONG' | 'SHORT' | 'FLAT' => (d > 0 ? 'LONG' : d < 0 ? 'SHORT' : 'FLAT');

  return {
    audit: {
      symbol,
      timeframe,
      barsEvaluated: n,
      startUtc: audit.startUtc,
      endUtc: audit.endUtc,
      source: audit.source,
    },
    metrics: {
      totalReturnPct: Number(totalReturnPct.toFixed(2)),
      buyHoldReturnPct: Number(buyHoldReturnPct.toFixed(2)),
      cagrPct: Number(cagrPct.toFixed(2)),
      netSharpe: Number(netSharpe.toFixed(2)),
      sortino: Number(sortino.toFixed(2)),
      maxDrawdownPct: Number(maxDd.toFixed(2)),
      winRatePct: Number(winRatePct.toFixed(1)),
      profitFactor: Number(Math.min(20, profitFactor).toFixed(2)),
      totalTrades: tradeReturns.length,
      feeDragPct: Number(feeDragPct.toFixed(2)),
      avgTradePct: Number(avgTradePct.toFixed(2)),
    },
    snapshot: {
      finalSignal: dirLabel(desiredDir[snapIdx]),
      finalScore: Number(combinedScore[snapIdx].toFixed(3)),
      matrixV5Signal: dirLabel(matrix.signal[snapIdx]),
      matrixV5ProbPct: Number(matrix.probPct[snapIdx].toFixed(0)),
      perStrategy: stratArrays.map((s) => {
        const rawW = s.eff[snapIdx] ?? 0;
        const vote: 'LONG' | 'SHORT' | 'FLAT' = rawW > 0.05 ? 'LONG' : rawW < -0.05 ? 'SHORT' : 'FLAT';
        return {
          id: s.slot.id,
          name: s.name,
          role: s.slot.role,
          weight: s.slot.weight,
          signal: vote,
          rawWeight: Number(rawW.toFixed(3)),
        };
      }),
    },
    equityCurve: rawSeries,
    costMultiplier: costMult,
    engineMode: mode,
  };
}
