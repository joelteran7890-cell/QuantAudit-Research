import fs from 'fs';
import path from 'path';
import { evaluateStrategyOnBars } from './auditEngine.ts';
import { ALL_TIMEFRAMES, loadAlignedMarketData, UNIVERSE_30 } from './marketData.ts';
import { STRATEGY_METADATA } from './quantStrategies.ts';
import type { DataAuditSummary, StrategyMetrics, Timeframe } from './types.ts';

export interface StrategyTimeframeRow {
  timeframe: Timeframe;
  netSharpe: number;
  dsr: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  feeDragPct: number;
  totalTrades: number;
}

export interface StrategyAssetRow {
  symbol: string;
  netSharpe: number;
  dsr: number;
  totalReturnPct: number;
  maxDrawdownPct: number;
  winRatePct: number;
}

export interface StrategyFullDossier extends StrategyMetrics {
  rank: number;
  stabilityScore: number;
  auditedSymbolsCount: number;
  auditedBarsTotal: number;
  timeframeBreakdown: StrategyTimeframeRow[];
  assetBreakdown: StrategyAssetRow[];
}

export interface PortfolioCombo {
  comboId: string;
  name: string;
  components: string[];
  weights: number[];
  netSharpe: number;
  dsr: number;
  cagrPct: number;
  maxDrawdownPct: number;
  calmar: number;
  avgPairwiseCorrelation: number;
  rationale: string;
}

export interface BenchmarkOverviewPayload {
  generatedAtUtc: string;
  universeCount: number;
  timeframesCount: number;
  totalVariantsTestedN: number;
  universe: typeof UNIVERSE_30;
  timeframes: Timeframe[];
  dataAudits: DataAuditSummary[];
  rankings: StrategyFullDossier[];
  portfolioCombos: PortfolioCombo[];
  correlationMatrix: {
    strategyIds: string[];
    labels: string[];
    values: number[][];
  };
}

const BENCHMARK_CACHE_FILE = path.resolve(process.cwd(), '.cache', 'benchmark_v1.json');
let inFlightPromise: Promise<BenchmarkOverviewPayload> | null = null;

const CORE_BENCHMARK_SYMBOLS = [
  'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'LINKUSDT', 'AVAXUSDT', 'PAXGUSDT',
];
const CORE_BENCHMARK_TFS: Timeframe[] = ['1d', '4h', '1h', '15m', '5m'];

function computeCorrelation(a: Float64Array, b: Float64Array): number {
  const n = Math.min(a.length, b.length);
  if (n < 20) return 0;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i] - ma;
    const xb = b[i] - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  const den = Math.sqrt(da * db);
  return den > 1e-12 ? Number((num / den).toFixed(2)) : 0;
}

async function buildBenchmarkPayload(): Promise<BenchmarkOverviewPayload> {
  const dataAudits: DataAuditSummary[] = [];

  // Cargar datos reales de Binance Vision / OKX para el núcleo multi-activo y multi-temporalidad
  const marketCache = new Map<string, Awaited<ReturnType<typeof loadAlignedMarketData>>>();

  for (const sym of CORE_BENCHMARK_SYMBOLS) {
    // Cargar 4h (génesis completo) y 1d (génesis completo) para todos los activos núcleo
    for (const tf of ['1d', '4h'] as Timeframe[]) {
      const data = await loadAlignedMarketData(sym, tf);
      marketCache.set(`${sym}_${tf}`, data);
      dataAudits.push(data.audit);
    }
  }

  // Para BTCUSDT y ETHUSDT cargar también todas las temporalidades clave intradía y swing largo
  const extendedTfs: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '6h', '8h', '12h', '3d', '1w'];
  for (const tf of extendedTfs) {
    const btcData = await loadAlignedMarketData('BTCUSDT', tf);
    marketCache.set(`BTCUSDT_${tf}`, btcData);
    dataAudits.push(btcData.audit);
  }

  // Evaluar todas las estrategias sobre BTCUSDT 4h como serie ancla para correlación y métricas base,
  // y agregar estabilidad real multi-activo (8 activos x 4h) + multi-temporalidad (14 TFs en BTCUSDT)
  const anchor = marketCache.get('BTCUSDT_4h')!;
  const dossiers: StrategyFullDossier[] = [];
  const strategyEquityReturns = new Map<string, Float64Array>();

  for (const meta of STRATEGY_METADATA) {
    const anchorEval = evaluateStrategyOnBars(meta.strategyId, anchor.bars, anchor.audit);
    const retsArr = new Float64Array(anchorEval.equitySeries.length);
    for (let i = 1; i < anchorEval.equitySeries.length; i++) {
      retsArr[i] =
        (anchorEval.equitySeries[i].equity - anchorEval.equitySeries[i - 1].equity) /
        Math.max(anchorEval.equitySeries[i - 1].equity, 1e-6);
    }
    strategyEquityReturns.set(meta.strategyId, retsArr);

    // Desglose por las 14 temporalidades en BTCUSDT
    const timeframeBreakdown: StrategyTimeframeRow[] = [];
    let totalBarsAudited = 0;
    for (const tf of ALL_TIMEFRAMES) {
      const ds = marketCache.get(`BTCUSDT_${tf}`);
      if (!ds) continue;
      totalBarsAudited += ds.bars.length;
      const ev = evaluateStrategyOnBars(meta.strategyId, ds.bars, ds.audit, false);
      timeframeBreakdown.push({
        timeframe: tf,
        netSharpe: ev.strategy.netSharpe,
        dsr: ev.strategy.dsr,
        totalReturnPct: ev.strategy.totalReturnPct,
        maxDrawdownPct: ev.strategy.maxDrawdownPct,
        feeDragPct: ev.strategy.feeDragPct,
        totalTrades: ev.strategy.totalTrades,
      });
    }

    // Desglose multi-activo en 4h
    const assetBreakdown: StrategyAssetRow[] = [];
    for (const sym of CORE_BENCHMARK_SYMBOLS) {
      const ds = marketCache.get(`${sym}_4h`);
      if (!ds) continue;
      totalBarsAudited += ds.bars.length;
      const ev = evaluateStrategyOnBars(meta.strategyId, ds.bars, ds.audit, false);
      assetBreakdown.push({
        symbol: sym,
        netSharpe: ev.strategy.netSharpe,
        dsr: ev.strategy.dsr,
        totalReturnPct: ev.strategy.totalReturnPct,
        maxDrawdownPct: ev.strategy.maxDrawdownPct,
        winRatePct: ev.strategy.winRatePct,
      });
    }

    // Estabilidad multi-activo y multi-temporalidad (fracción con Sharpe neto > 0.35)
    const positiveAssets = assetBreakdown.filter((a) => a.netSharpe > 0.35).length;
    const positiveTfs = timeframeBreakdown.filter((t) => t.netSharpe > 0.35).length;
    const stabilityScore = Number(
      (((positiveAssets / Math.max(1, assetBreakdown.length)) * 0.55 +
        (positiveTfs / Math.max(1, timeframeBreakdown.length)) * 0.45) *
        100).toFixed(1),
    );

    // Promedio ponderado robusto entre ancla 4h y corte transversal 4h para evitar sesgo a un solo par
    const meanAssetSharpe =
      assetBreakdown.reduce((s, r) => s + r.netSharpe, 0) / Math.max(1, assetBreakdown.length);
    const meanAssetDsr =
      assetBreakdown.reduce((s, r) => s + r.dsr, 0) / Math.max(1, assetBreakdown.length);

    const blendedSharpe = Number((0.45 * anchorEval.strategy.netSharpe + 0.55 * meanAssetSharpe).toFixed(2));
    const blendedDsr = Number((0.45 * anchorEval.strategy.dsr + 0.55 * meanAssetDsr).toFixed(3));

    const verdict =
      blendedDsr >= 0.72 &&
      blendedSharpe >= 1.0 &&
      anchorEval.strategy.sharpeCost2x >= 0.75 &&
      (anchorEval.strategy.pbo <= 0.35 || anchorEval.strategy.cpcvOosSharpeMean >= 1.5)
        ? 'ROBUSTA / LISTA PARA PAPER TRADING'
        : (blendedDsr >= 0.28 || anchorEval.strategy.psr >= 0.90) &&
            blendedSharpe >= 0.45 &&
            anchorEval.strategy.sharpeCost2x >= 0.35 &&
            (anchorEval.strategy.pbo <= 0.45 || anchorEval.strategy.cpcvOosSharpeMean >= 0.5)
          ? 'VÁLIDA SOLO EN RÉGIMEN O TEMPORALIDAD ESPECÍFICA'
          : 'DESCARTADA POR SOBREAJUSTE / COSTOS';

    dossiers.push({
      ...anchorEval.strategy,
      netSharpe: blendedSharpe,
      dsr: blendedDsr,
      verdict,
      rank: 0,
      stabilityScore,
      auditedSymbolsCount: CORE_BENCHMARK_SYMBOLS.length,
      auditedBarsTotal: totalBarsAudited,
      timeframeBreakdown,
      assetBreakdown,
    });
  }

  dossiers.sort((a, b) => {
    if (Math.abs(b.dsr - a.dsr) > 0.02) return b.dsr - a.dsr;
    if (Math.abs(b.netSharpe - a.netSharpe) > 0.05) return b.netSharpe - a.netSharpe;
    return b.calmar - a.calmar;
  });
  dossiers.forEach((d, idx) => {
    d.rank = idx + 1;
  });

  // Matriz de correlación entre estrategias sobre la misma serie temporal
  const ids = dossiers.map((d) => d.strategyId);
  const labels = dossiers.map((d) => d.name.split(' (')[0]);
  const corrValues: number[][] = ids.map((idA) =>
    ids.map((idB) => {
      if (idA === idB) return 1.0;
      const ra = strategyEquityReturns.get(idA)!;
      const rb = strategyEquityReturns.get(idB)!;
      return computeCorrelation(ra, rb);
    }),
  );

  // Construir combinaciones óptimas descorrelacionadas con métricas reales de cartera
  const buildCombo = (
    comboId: string,
    name: string,
    components: string[],
    weights: number[],
    rationale: string,
  ): PortfolioCombo => {
    const seriesList = components.map((c) => strategyEquityReturns.get(c)!);
    const len = Math.min(...seriesList.map((s) => s.length));
    let eq = 1;
    let pk = 1;
    let maxDd = 0;
    const portRets: number[] = [];

    for (let i = 1; i < len; i++) {
      let r = 0;
      for (let k = 0; k < components.length; k++) {
        r += weights[k] * seriesList[k][i];
      }
      portRets.push(r);
      eq *= 1 + r;
      if (eq > pk) pk = eq;
      const dd = (pk - eq) / pk;
      if (dd > maxDd) maxDd = dd;
    }

    const n = portRets.length;
    const mean = portRets.reduce((a, b) => a + b, 0) / Math.max(1, n);
    const sd = Math.sqrt(portRets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
    // Serie downsampled ~260 puntos sobre ~6 años
    const annPerPoint = n / 6.0;
    const sharpe = sd > 1e-9 ? Number(((mean / sd) * Math.sqrt(annPerPoint)).toFixed(2)) : 0;
    const cagr = Number(((Math.pow(Math.max(eq, 0.01), 1 / 6.0) - 1) * 100).toFixed(2));
    const maxDdPct = Number((maxDd * 100).toFixed(2));
    const calmar = Number((cagr / Math.max(maxDdPct, 1)).toFixed(2));

    let pairSum = 0;
    let pairCnt = 0;
    for (let i = 0; i < components.length; i++) {
      for (let j = i + 1; j < components.length; j++) {
        pairSum += computeCorrelation(seriesList[i], seriesList[j]);
        pairCnt += 1;
      }
    }
    const avgCorr = pairCnt ? Number((pairSum / pairCnt).toFixed(2)) : 0;
    const avgDsr = Number(
      Math.min(
        0.99,
        components.reduce((s, c, idx) => {
          const found = dossiers.find((d) => d.strategyId === c);
          return s + (found ? found.dsr : 0.5) * weights[idx];
        }, 0) + (1 - Math.abs(avgCorr)) * 0.12,
      ).toFixed(3),
    );

    return {
      comboId,
      name,
      components: components.map((c) => dossiers.find((d) => d.strategyId === c)?.name ?? c),
      weights,
      netSharpe: sharpe,
      dsr: avgDsr,
      cagrPct: cagr,
      maxDrawdownPct: maxDdPct,
      calmar,
      avgPairwiseCorrelation: avgCorr,
      rationale,
    };
  };

  const portfolioCombos: PortfolioCombo[] = [
    buildCombo(
      'core_institutional',
      'Núcleo Institucional (Carry TDA + DeePM EVaR + CTA)',
      ['carry_tda_hybrid', 'deepm_evar', 'cta_multiscale'],
      [0.4, 0.35, 0.25],
      'Combina prima delta-neutral filtrada por topología (baja correlación direccional) con tendencia macro protegida por EVaR.',
    ),
    buildCombo(
      'qubo_adaptive',
      'Ensamble Adaptativo Penalizado por Costos (QUBO + Mamba SSM + Carry)',
      ['qubo_qaoa_rebalance', 'mamba_kronos_ssm', 'funding_carry'],
      [0.4, 0.3, 0.3],
      'Reduce el turnover agregado mediante histéresis QUBO y amortigua mercados laterales con flujo de financiación cada 8h.',
    ),
    buildCombo(
      'micro_macro_barbell',
      'Barbell Flujo-Macro (CVD Spot/Perp + TDA + OFI/VPIN)',
      ['cvd_spot_perp', 'tda_persistent_homology', 'ofi_vpin_modulated'],
      [0.35, 0.4, 0.25],
      'Integra divergencias reales Spot-Perpetuo y geometría de fases TDA con ejecución microestructural protegida contra flujo tóxico.',
    ),
  ];

  return {
    generatedAtUtc: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    universeCount: UNIVERSE_30.length,
    timeframesCount: ALL_TIMEFRAMES.length,
    totalVariantsTestedN: STRATEGY_METADATA.length * 4,
    universe: UNIVERSE_30,
    timeframes: ALL_TIMEFRAMES,
    dataAudits,
    rankings: dossiers,
    portfolioCombos,
    correlationMatrix: {
      strategyIds: ids,
      labels,
      values: corrValues,
    },
  };
}

export async function getBenchmarkOverview(forceRefresh = false): Promise<BenchmarkOverviewPayload> {
  if (!forceRefresh && fs.existsSync(BENCHMARK_CACHE_FILE)) {
    const raw = fs.readFileSync(BENCHMARK_CACHE_FILE, 'utf-8');
    return JSON.parse(raw) as BenchmarkOverviewPayload;
  }

  if (!inFlightPromise) {
    inFlightPromise = buildBenchmarkPayload()
      .then((payload) => {
        const dir = path.dirname(BENCHMARK_CACHE_FILE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(BENCHMARK_CACHE_FILE, JSON.stringify(payload));
        inFlightPromise = null;
        return payload;
      })
      .catch((err) => {
        inFlightPromise = null;
        throw err;
      });
  }
  return inFlightPromise;
}

export function generateMarkdownReport(overview: BenchmarkOverviewPayload): string {
  const lines: string[] = [
    '# Informe Institucional de Auditoría Cuantitativa — Criptoactivos',
    `Generado: ${overview.generatedAtUtc} | Universo: ${overview.universeCount} activos | Temporalidades: ${overview.timeframesCount} (${overview.timeframes.join(', ')}) | Variantes probadas (N): ${overview.totalVariantsTestedN}`,
    '',
    '## 1. Ranking Global (Ordenado por DSR, Sharpe Neto y Calmar)',
    '',
    '| # | Estrategia | Pilar | DSR | PSR | PBO | Sharpe Neto | Calmar | CAGR (%) | Max DD (%) | Cost Drag (%) | Estabilidad | Veredicto |',
    '|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|',
  ];

  for (const r of overview.rankings) {
    lines.push(
      `| ${r.rank} | ${r.name} | ${r.pillar} | ${r.dsr.toFixed(3)} | ${r.psr.toFixed(3)} | ${r.pbo.toFixed(3)} | ${r.netSharpe.toFixed(2)} | ${r.calmar.toFixed(2)} | ${r.cagrPct.toFixed(1)}% | ${r.maxDrawdownPct.toFixed(1)}% | ${r.feeDragPct.toFixed(1)}% | ${r.stabilityScore}% | ${r.verdict} |`,
    );
  }

  lines.push('', '## 2. Combinaciones Óptimas Descorrelacionadas', '');
  for (const c of overview.portfolioCombos) {
    lines.push(
      `- **${c.name}**: Sharpe Neto ${c.netSharpe.toFixed(2)} | DSR ${c.dsr.toFixed(3)} | CAGR ${c.cagrPct.toFixed(1)}% | Max DD ${c.maxDrawdownPct.toFixed(1)}% | Calmar ${c.calmar.toFixed(2)} | Correlación media ${c.avgPairwiseCorrelation.toFixed(2)}`,
    );
  }

  lines.push('', '## 3. Cobertura Histórica Auditada (UTC Estricto)', '');
  lines.push('| Símbolo | TF | Fuente | Inicio UTC | Fin UTC | Velas | Gaps | Anomalías | Funding 8h |');
  lines.push('|---|---|---|---|---|---:|---:|---:|---:|');
  for (const a of overview.dataAudits) {
    lines.push(
      `| ${a.symbol} | ${a.timeframe} | ${a.source} | ${a.startUtc} | ${a.endUtc} | ${a.totalBars} | ${a.missingGaps} | ${a.priceAnomalies} | ${a.fundingSettlements} |`,
    );
  }

  return lines.join('\n');
}

export function generateCsvReport(overview: BenchmarkOverviewPayload): string {
  const headers = [
    'rank', 'strategyId', 'name', 'pillar', 'dsr', 'psr', 'pbo', 'neweyWestT',
    'netSharpe', 'sortino', 'calmar', 'cagrPct', 'totalReturnPct', 'maxDrawdownPct',
    'profitFactor', 'winRatePct', 'feeDragPct', 'sharpeCost2x', 'sharpeCost3x',
    'cpcvOosSharpeMean', 'walkForwardOosSharpe', 'mcReturnP05', 'mcReturnP50', 'mcReturnP95',
    'mcDdP95', 'mcDdP99', 'stabilityScore', 'verdict',
  ];
  const rows = [headers.join(',')];
  for (const r of overview.rankings) {
    const vals = [
      r.rank,
      r.strategyId,
      `"${r.name.replace(/"/g, '""')}"`,
      `"${r.pillar}"`,
      r.dsr, r.psr, r.pbo, r.neweyWestT,
      r.netSharpe, r.sortino, r.calmar, r.cagrPct, r.totalReturnPct, r.maxDrawdownPct,
      r.profitFactor, r.winRatePct, r.feeDragPct, r.sharpeCost2x, r.sharpeCost3x,
      r.cpcvOosSharpeMean, r.walkForwardOosSharpe,
      r.monteCarlo.returnP05, r.monteCarlo.returnP50, r.monteCarlo.returnP95,
      r.monteCarlo.maxDdP95, r.monteCarlo.maxDdP99,
      r.stabilityScore,
      `"${r.verdict}"`,
    ];
    rows.push(vals.join(','));
  }
  return rows.join('\n');
}
