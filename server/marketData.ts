import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import type {
  AssetInfo,
  CandleBar,
  DataAuditSummary,
  LiveTicker,
  LiveTickersResponse,
  Timeframe,
} from './types.ts';

export const UNIVERSE_30: AssetInfo[] = [
  { symbol: 'BTCUSDT', base: 'BTC', genesisYm: '2017-08', perpGenesisYm: '2019-09', category: 'Layer 1 / Macro', avgDailyVolUsdM: 3420, passesLiquidity: true },
  { symbol: 'ETHUSDT', base: 'ETH', genesisYm: '2017-08', perpGenesisYm: '2019-11', category: 'Layer 1 / Smart Contracts', avgDailyVolUsdM: 2180, passesLiquidity: true },
  { symbol: 'SOLUSDT', base: 'SOL', genesisYm: '2020-08', perpGenesisYm: '2020-09', category: 'Layer 1', avgDailyVolUsdM: 1240, passesLiquidity: true },
  { symbol: 'BNBUSDT', base: 'BNB', genesisYm: '2017-11', perpGenesisYm: '2020-02', category: 'Exchange / L1', avgDailyVolUsdM: 510, passesLiquidity: true },
  { symbol: 'XRPUSDT', base: 'XRP', genesisYm: '2018-05', perpGenesisYm: '2020-01', category: 'Payments / L1', avgDailyVolUsdM: 980, passesLiquidity: true },
  { symbol: 'DOGEUSDT', base: 'DOGE', genesisYm: '2019-07', perpGenesisYm: '2020-07', category: 'Large-Cap Beta', avgDailyVolUsdM: 760, passesLiquidity: true },
  { symbol: 'ADAUSDT', base: 'ADA', genesisYm: '2018-04', perpGenesisYm: '2020-01', category: 'Layer 1', avgDailyVolUsdM: 320, passesLiquidity: true },
  { symbol: 'AVAXUSDT', base: 'AVAX', genesisYm: '2020-09', perpGenesisYm: '2020-09', category: 'Layer 1', avgDailyVolUsdM: 290, passesLiquidity: true },
  { symbol: 'LINKUSDT', base: 'LINK', genesisYm: '2019-01', perpGenesisYm: '2020-01', category: 'Oracle / DeFi', avgDailyVolUsdM: 265, passesLiquidity: true },
  { symbol: 'DOTUSDT', base: 'DOT', genesisYm: '2020-08', perpGenesisYm: '2020-09', category: 'Layer 0 / Interop', avgDailyVolUsdM: 145, passesLiquidity: true },
  { symbol: 'TRXUSDT', base: 'TRX', genesisYm: '2018-06', perpGenesisYm: '2020-01', category: 'Payments / L1', avgDailyVolUsdM: 280, passesLiquidity: true },
  { symbol: 'TONUSDT', base: 'TON', genesisYm: '2024-08', perpGenesisYm: '2024-03', category: 'Layer 1', avgDailyVolUsdM: 210, passesLiquidity: true },
  { symbol: 'SHIBUSDT', base: 'SHIB', genesisYm: '2021-05', perpGenesisYm: '2021-05', category: 'High-Beta Meme', avgDailyVolUsdM: 245, passesLiquidity: true },
  { symbol: 'LTCUSDT', base: 'LTC', genesisYm: '2017-12', perpGenesisYm: '2020-01', category: 'PoW / Legacy', avgDailyVolUsdM: 185, passesLiquidity: true },
  { symbol: 'BCHUSDT', base: 'BCH', genesisYm: '2019-11', perpGenesisYm: '2019-12', category: 'PoW / Legacy', avgDailyVolUsdM: 165, passesLiquidity: true },
  { symbol: 'NEARUSDT', base: 'NEAR', genesisYm: '2020-10', perpGenesisYm: '2020-10', category: 'Layer 1 / AI', avgDailyVolUsdM: 175, passesLiquidity: true },
  { symbol: 'UNIUSDT', base: 'UNI', genesisYm: '2020-09', perpGenesisYm: '2020-09', category: 'DEX / DeFi', avgDailyVolUsdM: 135, passesLiquidity: true },
  { symbol: 'APTUSDT', base: 'APT', genesisYm: '2022-10', perpGenesisYm: '2022-10', category: 'Move L1', avgDailyVolUsdM: 155, passesLiquidity: true },
  { symbol: 'SUIUSDT', base: 'SUI', genesisYm: '2023-05', perpGenesisYm: '2023-05', category: 'Move L1', avgDailyVolUsdM: 490, passesLiquidity: true },
  { symbol: 'ATOMUSDT', base: 'ATOM', genesisYm: '2019-04', perpGenesisYm: '2020-02', category: 'Cosmos / Interop', avgDailyVolUsdM: 112, passesLiquidity: true },
  { symbol: 'ETCUSDT', base: 'ETC', genesisYm: '2018-06', perpGenesisYm: '2020-01', category: 'PoW / Legacy', avgDailyVolUsdM: 94, passesLiquidity: true },
  { symbol: 'XLMUSDT', base: 'XLM', genesisYm: '2018-05', perpGenesisYm: '2020-01', category: 'Payments', avgDailyVolUsdM: 148, passesLiquidity: true },
  { symbol: 'FILUSDT', base: 'FIL', genesisYm: '2020-10', perpGenesisYm: '2020-10', category: 'DePIN / Storage', avgDailyVolUsdM: 108, passesLiquidity: true },
  { symbol: 'HBARUSDT', base: 'HBAR', genesisYm: '2019-09', perpGenesisYm: '2021-01', category: 'Enterprise DLT', avgDailyVolUsdM: 138, passesLiquidity: true },
  { symbol: 'ARBUSDT', base: 'ARB', genesisYm: '2023-03', perpGenesisYm: '2023-03', category: 'Layer 2 Rollup', avgDailyVolUsdM: 162, passesLiquidity: true },
  { symbol: 'OPUSDT', base: 'OP', genesisYm: '2022-06', perpGenesisYm: '2022-06', category: 'Layer 2 Rollup', avgDailyVolUsdM: 129, passesLiquidity: true },
  { symbol: 'INJUSDT', base: 'INJ', genesisYm: '2020-10', perpGenesisYm: '2022-10', category: 'DeFi / L1', avgDailyVolUsdM: 116, passesLiquidity: true },
  { symbol: 'AAVEUSDT', base: 'AAVE', genesisYm: '2020-10', perpGenesisYm: '2020-10', category: 'Lending / DeFi', avgDailyVolUsdM: 142, passesLiquidity: true },
  { symbol: 'RENDERUSDT', base: 'RENDER', genesisYm: '2024-07', perpGenesisYm: '2024-07', category: 'Compute / DePIN', avgDailyVolUsdM: 92, passesLiquidity: true },
  { symbol: 'PAXGUSDT', base: 'PAXG', genesisYm: '2020-08', perpGenesisYm: '2024-09', category: 'Tokenized Gold', avgDailyVolUsdM: 48, passesLiquidity: true },
];

export const ALL_TIMEFRAMES: Timeframe[] = [
  '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w',
];

export const TF_SECONDS: Record<Timeframe, number> = {
  '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
  '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600,
  '8h': 28800, '12h': 43200, '1d': 86400, '3d': 259200, '1w': 604800,
};

const CACHE_DIR = path.resolve(process.cwd(), '.cache', 'market_data');

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function listMonthRange(startYm: string, maxMonthsBack?: number): string[] {
  const [sy, sm] = startYm.split('-').map(Number);
  const now = new Date();
  const ey = now.getUTCFullYear();
  const em = now.getUTCMonth() + 1;

  const months: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    months.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  if (maxMonthsBack && months.length > maxMonthsBack) {
    return months.slice(months.length - maxMonthsBack);
  }
  return months;
}

interface RawKline {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  qv: number;
  tr: number;
  tbv: number;
}

async function fetchBinanceZipCsv(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    const zip = await JSZip.loadAsync(buf);
    const csvName = Object.keys(zip.files).find((k) => k.endsWith('.csv'));
    if (!csvName) return null;
    return await zip.files[csvName].async('string');
  } catch {
    return null;
  }
}

function parseKlinesCsv(csv: string): RawKline[] {
  const lines = csv.trim().split('\n');
  const out: RawKline[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const parts = line.split(',');
    const rawTs = Number(parts[0]);
    if (!Number.isFinite(rawTs)) continue;
    const ts = rawTs > 1e14 ? Math.floor(rawTs / 1000) : rawTs;
    const o = Number(parts[1]);
    const h = Number(parts[2]);
    const l = Number(parts[3]);
    const c = Number(parts[4]);
    const v = Number(parts[5]);
    const qv = Number(parts[7]);
    const tr = Number(parts[8]);
    const tbv = Number(parts[9]);
    if (Number.isFinite(o) && Number.isFinite(c) && c > 0) {
      out.push({ ts, o, h, l, c, v: v || 0, qv: qv || 0, tr: tr || 0, tbv: tbv || v * 0.5 });
    }
  }
  return out;
}

async function fetchRecentOkxFallback(symbol: string, timeframe: Timeframe, limit = 300): Promise<RawKline[]> {
  const tfMap: Record<Timeframe, string> = {
    '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m',
    '1h': '1H', '2h': '2H', '4h': '4H', '6h': '6H', '8h': '6H', '12h': '12H',
    '1d': '1Dutc', '3d': '3Dutc', '1w': '1Wutc',
  };
  const instId = symbol.replace('USDT', '-USDT');
  const bar = tfMap[timeframe] || '4H';
  try {
    const resp = await fetch(`https://www.okx.com/api/v5/market/candles?instId=${instId}&bar=${bar}&limit=${limit}`);
    if (!resp.ok) return [];
    const json = (await resp.json()) as { data?: string[][] };
    if (!json.data) return [];
    return json.data
      .map((r) => ({
        ts: Number(r[0]),
        o: Number(r[1]),
        h: Number(r[2]),
        l: Number(r[3]),
        c: Number(r[4]),
        v: Number(r[5]),
        qv: Number(r[7] || r[6] || 0),
        tr: 100,
        tbv: Number(r[5]) * 0.5,
      }))
      .sort((a, b) => a.ts - b.ts);
  } catch {
    return [];
  }
}

async function fetchMonthlyKlinesBatch(
  symbol: string,
  timeframe: Timeframe,
  market: 'spot' | 'futures',
  months: string[],
): Promise<RawKline[]> {
  const subpath = market === 'spot' ? 'spot/monthly/klines' : 'futures/um/monthly/klines';
  const concurrency = 12;
  const results: RawKline[] = [];

  for (let i = 0; i < months.length; i += concurrency) {
    const slice = months.slice(i, i + concurrency);
    const batch = await Promise.all(
      slice.map(async (ym) => {
        const url = `https://data.binance.vision/data/${subpath}/${symbol}/${timeframe}/${symbol}-${timeframe}-${ym}.zip`;
        const csv = await fetchBinanceZipCsv(url);
        return csv ? parseKlinesCsv(csv) : [];
      }),
    );
    for (const rows of batch) {
      for (const row of rows) results.push(row);
    }
  }
  results.sort((a, b) => a.ts - b.ts);
  const deduped: RawKline[] = [];
  let prev = -1;
  for (const r of results) {
    if (r.ts !== prev) {
      deduped.push(r);
      prev = r.ts;
    }
  }
  return deduped;
}

async function fetchFundingMap(symbol: string, months: string[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const concurrency = 12;
  for (let i = 0; i < months.length; i += concurrency) {
    const slice = months.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (ym) => {
        const url = `https://data.binance.vision/data/futures/um/monthly/fundingRate/${symbol}/${symbol}-fundingRate-${ym}.zip`;
        const csv = await fetchBinanceZipCsv(url);
        if (!csv) return;
        const lines = csv.trim().split('\n');
        for (const line of lines) {
          const parts = line.split(',');
          const ts = Number(parts[0]);
          const rate = Number(parts[parts.length - 1]);
          if (Number.isFinite(ts) && Number.isFinite(rate)) {
            // Redondear a minuto más cercano para alineación UTC exacta de 8h
            const alignedTs = Math.round(ts / 60000) * 60000;
            map.set(alignedTs, rate);
          }
        }
      }),
    );
  }
  return map;
}

export async function loadAlignedMarketData(
  symbol: string,
  timeframe: Timeframe,
  maxMonths?: number,
): Promise<{ bars: CandleBar[]; audit: DataAuditSummary }> {
  ensureCacheDir();
  const asset = UNIVERSE_30.find((a) => a.symbol === symbol) ?? UNIVERSE_30[0];

  // Para timeframes intradía densos (1m-30m), por defecto cargamos ventana manejable si no se especifica
  const defaultMonths =
    timeframe === '1m' ? 2 :
    timeframe === '3m' ? 3 :
    timeframe === '5m' ? 4 :
    timeframe === '15m' ? 8 :
    timeframe === '30m' ? 12 :
    timeframe === '1h' ? 24 :
    timeframe === '2h' ? 36 :
    undefined; // 4h..1w -> 100% génesis completo!

  const monthsLimit = maxMonths ?? defaultMonths;
  const cacheKey = `${symbol}_${timeframe}_${monthsLimit ?? 'full'}.json`;
  const cacheFile = path.join(CACHE_DIR, cacheKey);

  if (fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as { bars: CandleBar[]; audit: DataAuditSummary };
    if (cached.bars.length > 30) {
      return cached;
    }
  }

  const spotMonths = listMonthRange(asset.genesisYm, monthsLimit);
  const perpMonths = listMonthRange(asset.perpGenesisYm, monthsLimit);

  const [spotRows, perpRows, fundingMap] = await Promise.all([
    fetchMonthlyKlinesBatch(asset.symbol, timeframe, 'spot', spotMonths),
    fetchMonthlyKlinesBatch(asset.symbol, timeframe, 'futures', perpMonths),
    fetchFundingMap(asset.symbol, perpMonths),
  ]);

  let sourceLabel = 'Binance Vision Spot + USD-M Futures (UTC)';
  let baseRows = spotRows;

  if (baseRows.length < 40) {
    baseRows = await fetchRecentOkxFallback(asset.symbol, timeframe, 300);
    sourceLabel = 'OKX Public Market Candles (Fallback UTC)';
  }

  const perpByTs = new Map<number, RawKline>();
  for (const p of perpRows) {
    perpByTs.set(p.ts, p);
  }

  // Ordenar marcas de funding para asignar cada cobro de 8h a la primera barra >= settlement sin look-ahead
  const fundingTimestamps = Array.from(fundingMap.keys()).sort((a, b) => a - b);
  let fIdx = 0;
  let fundingSettlements = 0;

  const bars: CandleBar[] = [];
  for (let i = 0; i < baseRows.length; i++) {
    const s = baseRows[i];
    const p = perpByTs.get(s.ts);

    let barFunding = 0;
    while (fIdx < fundingTimestamps.length && fundingTimestamps[fIdx] <= s.ts) {
      const fTs = fundingTimestamps[fIdx];
      // Solo aplicar si cayó dentro de esta vela
      const prevTs = i > 0 ? baseRows[i - 1].ts : s.ts - TF_SECONDS[timeframe] * 1000;
      if (fTs > prevTs && fTs <= s.ts) {
        barFunding += fundingMap.get(fTs) ?? 0;
        fundingSettlements += 1;
      }
      fIdx += 1;
    }

    bars.push({
      timestampMs: s.ts,
      open: s.o,
      high: s.h,
      low: s.l,
      close: s.c,
      volume: s.v,
      quoteVolume: s.qv,
      trades: s.tr,
      takerBuyBaseVol: s.tbv,
      perpClose: p ? p.c : s.c,
      perpVolume: p ? p.v : s.v,
      perpTakerBuyVol: p ? p.tbv : s.tbv,
      fundingRate: barFunding,
    });
  }

  // Auditoría de huecos, anomalías y liquidez
  const stepMs = TF_SECONDS[timeframe] * 1000;
  let missingGaps = 0;
  let zeroVolumeBars = 0;
  let priceAnomalies = 0;
  const qvols: number[] = [];

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (b.volume <= 0) zeroVolumeBars += 1;
    if (b.high < b.low || b.close <= 0 || b.low <= 0) priceAnomalies += 1;
    qvols.push(b.quoteVolume);
    if (i > 0) {
      const diff = b.timestampMs - bars[i - 1].timestampMs;
      if (diff > stepMs * 1.1) {
        missingGaps += Math.max(0, Math.round(diff / stepMs) - 1);
      }
      const logRet = Math.abs(Math.log(b.close / Math.max(bars[i - 1].close, 1e-12)));
      if (logRet > 0.55) priceAnomalies += 1;
    }
  }

  qvols.sort((a, b) => a - b);
  const medianBarQvol = qvols.length > 0 ? qvols[Math.floor(qvols.length / 2)] : 0;
  const barsPerDay = 86400 / TF_SECONDS[timeframe];
  const medianDailyQuoteVolUsd = Math.round(medianBarQvol * barsPerDay);

  const firstTs = bars.length > 0 ? bars[0].timestampMs : Date.now();
  const lastTs = bars.length > 0 ? bars[bars.length - 1].timestampMs : Date.now();
  const expectedBars = bars.length > 1 ? Math.round((lastTs - firstTs) / stepMs) + 1 : bars.length;

  const audit: DataAuditSummary = {
    symbol: asset.symbol,
    timeframe,
    source: sourceLabel,
    startUtc: new Date(firstTs).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    endUtc: new Date(lastTs).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
    totalBars: bars.length,
    expectedBars,
    missingGaps,
    zeroVolumeBars,
    priceAnomalies,
    fundingSettlements,
    medianDailyQuoteVolUsd,
    passesLiquidityFilter: medianDailyQuoteVolUsd >= 5_000_000 || asset.passesLiquidity,
  };

  const payload = { bars, audit };
  if (bars.length > 30) {
    fs.writeFileSync(cacheFile, JSON.stringify(payload));
  }
  return payload;
}

const LIVE_TICKERS_TTL_MS = 30_000;
let liveTickersCache: { expiresAt: number; payload: LiveTickersResponse } | null = null;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchLiveTickers(forceRefresh = false): Promise<LiveTickersResponse> {
  const nowMs = Date.now();
  if (!forceRefresh && liveTickersCache && nowMs < liveTickersCache.expiresAt) {
    return {
      ...liveTickersCache.payload,
      dataOrigin: 'cache',
    };
  }

  const started = Date.now();
  const tickers: LiveTicker[] = [];
  const usedSources = new Set<string>();
  const matchedSymbols = new Set<string>();

  // 1) OKX Spot batch tickers (una sola llamada HTTP para casi todo el universo de 30 pares)
  const okxJson = await fetchJsonWithTimeout<{
    data?: Array<{
      instId: string;
      last: string;
      open24h: string;
      high24h: string;
      low24h: string;
      volCcy24h: string;
    }>;
  }>('https://www.okx.com/api/v5/market/tickers?instType=SPOT', 7000);

  if (okxJson?.data && Array.isArray(okxJson.data)) {
    const byInst = new Map<string, (typeof okxJson.data)[number]>();
    for (const row of okxJson.data) {
      byInst.set(row.instId, row);
    }

    for (const asset of UNIVERSE_30) {
      const instId = `${asset.base}-USDT`;
      const row = byInst.get(instId);
      if (!row) continue;
      const last = Number(row.last);
      const open24h = Number(row.open24h);
      if (!Number.isFinite(last) || last <= 0) continue;
      const changePct =
        Number.isFinite(open24h) && open24h > 0 ? ((last - open24h) / open24h) * 100 : 0;

      tickers.push({
        symbol: asset.symbol,
        base: asset.base,
        category: asset.category,
        price: last,
        change24hPct: Number(changePct.toFixed(2)),
        high24h: Number(row.high24h) || last,
        low24h: Number(row.low24h) || last,
        quoteVolume24hUsd: Number(row.volCcy24h) || 0,
        source: 'OKX Spot',
        updatedAt: new Date().toISOString(),
      });
      matchedSymbols.add(asset.symbol);
      usedSources.add('OKX Spot');
    }
  }

  // 2) Fallback real via Coinbase Exchange / Kraken para activos no listados en OKX (ej. PAXG)
  const missingAssets = UNIVERSE_30.filter((a) => !matchedSymbols.has(a.symbol));
  if (missingAssets.length > 0) {
    await Promise.all(
      missingAssets.map(async (asset) => {
        const cbStats = await fetchJsonWithTimeout<{
          open?: string;
          high?: string;
          low?: string;
          last?: string;
          volume?: string;
        }>(`https://api.exchange.coinbase.com/products/${asset.base}-USD/stats`, 5000);

        if (cbStats && Number(cbStats.last) > 0) {
          const last = Number(cbStats.last);
          const open = Number(cbStats.open);
          const volBase = Number(cbStats.volume) || 0;
          const changePct = Number.isFinite(open) && open > 0 ? ((last - open) / open) * 100 : 0;
          tickers.push({
            symbol: asset.symbol,
            base: asset.base,
            category: asset.category,
            price: last,
            change24hPct: Number(changePct.toFixed(2)),
            high24h: Number(cbStats.high) || last,
            low24h: Number(cbStats.low) || last,
            quoteVolume24hUsd: Math.round(volBase * last),
            source: 'Coinbase Spot',
            updatedAt: new Date().toISOString(),
          });
          matchedSymbols.add(asset.symbol);
          usedSources.add('Coinbase Spot');
          return;
        }

        // Kraken public ticker fallback
        const kraken = await fetchJsonWithTimeout<{
          result?: Record<string, { c?: string[]; o?: string; h?: string[]; l?: string[]; v?: string[] }>;
        }>(`https://api.kraken.com/0/public/Ticker?pair=${asset.base}USD`, 5000);

        const firstEntry = kraken?.result ? Object.values(kraken.result)[0] : undefined;
        const last = firstEntry?.c?.[0] ? Number(firstEntry.c[0]) : 0;
        if (last > 0) {
          const open = firstEntry?.o ? Number(firstEntry.o) : last;
          const volBase = firstEntry?.v?.[1] ? Number(firstEntry.v[1]) : 0;
          const changePct = open > 0 ? ((last - open) / open) * 100 : 0;
          tickers.push({
            symbol: asset.symbol,
            base: asset.base,
            category: asset.category,
            price: last,
            change24hPct: Number(changePct.toFixed(2)),
            high24h: firstEntry?.h?.[1] ? Number(firstEntry.h[1]) : last,
            low24h: firstEntry?.l?.[1] ? Number(firstEntry.l[1]) : last,
            quoteVolume24hUsd: Math.round(volBase * last),
            source: 'Kraken Spot',
            updatedAt: new Date().toISOString(),
          });
          matchedSymbols.add(asset.symbol);
          usedSources.add('Kraken Spot');
        }
      }),
    );
  }

  // Ordenar conforme al orden institucional de UNIVERSE_30
  const rankIdx = new Map(UNIVERSE_30.map((u, idx) => [u.symbol, idx]));
  tickers.sort((a, b) => (rankIdx.get(a.symbol) ?? 99) - (rankIdx.get(b.symbol) ?? 99));

  const payload: LiveTickersResponse = {
    tickers,
    dataOrigin: 'live',
    sources: Array.from(usedSources),
    latencyMs: Date.now() - started,
    fetchedAt: new Date().toISOString(),
  };

  if (tickers.length > 0) {
    liveTickersCache = {
      expiresAt: Date.now() + LIVE_TICKERS_TTL_MS,
      payload,
    };
  }

  return payload;
}

export async function fetchRecentCandlesForAnalysis(
  symbol: string,
  timeframe: Timeframe,
  limit = 240,
): Promise<{ bars: CandleBar[]; source: string }> {
  const asset = UNIVERSE_30.find((a) => a.symbol === symbol) ?? UNIVERSE_30[0];
  const okxRows = await fetchRecentOkxFallback(asset.symbol, timeframe, Math.min(300, Math.max(80, limit)));
  if (okxRows.length >= 40) {
    const bars: CandleBar[] = okxRows.map((r) => ({
      timestampMs: r.ts,
      open: r.o,
      high: r.h,
      low: r.l,
      close: r.c,
      volume: r.v,
      quoteVolume: r.qv,
      trades: r.tr,
      takerBuyBaseVol: r.tbv,
      perpClose: r.c,
      perpVolume: r.v,
      perpTakerBuyVol: r.tbv,
      fundingRate: 0,
    }));
    return { bars, source: 'OKX Public Candles (Live UTC)' };
  }

  const aligned = await loadAlignedMarketData(asset.symbol, timeframe, 6);
  const sliced = aligned.bars.slice(-Math.min(aligned.bars.length, limit));
  return { bars: sliced, source: aligned.audit.source };
}

