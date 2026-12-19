import fs from 'fs';
import path from 'path';
import express from 'express';
import { evaluateActiveAlertsStateless } from './server/alertEvaluator.ts';
import { evaluateStrategyConfigured, evaluateStrategyOnBars } from './server/auditEngine.ts';
import { enqueueBacktestJob, getBacktestJob, sanitizeConfig } from './server/backtestQueue.ts';
import {
  generateCsvReport,
  generateMarkdownReport,
  getBenchmarkOverview,
} from './server/benchmarkRunner.ts';
import {
  ALL_TIMEFRAMES,
  fetchLiveTickers,
  fetchRecentCandlesForAnalysis,
  loadAlignedMarketData,
  UNIVERSE_30,
} from './server/marketData.ts';
import { getStrategySnapshotSignal, STRATEGY_METADATA } from './server/quantStrategies.ts';
import { evaluateTermuxCombo, type EvaluateComboPayload } from './server/termuxEvaluator.ts';
import type {
  BacktestRunConfig,
  LiveBacktestResponse,
  LiveRankingResponse,
  LiveSignalItem,
  Timeframe,
} from './server/types.ts';

function csvEscape(val: unknown, neutralizeFormula = false): string {
  let s = String(val ?? '').replace(/[\r\n]+/g, ' ');
  if (neutralizeFormula && /^[=+\-@\t]/.test(s)) {
    s = `'${s}`;
  }
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(ip) ?? []).filter((t) => t > cutoff);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Límite de solicitudes excedido temporalmente. Intenta nuevamente en unos minutos.',
      });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 1000) {
      for (const [k, v] of hits.entries()) {
        if (v.every((t) => t <= cutoff)) hits.delete(k);
      }
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (req.path.startsWith('/assets/aistudio')) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  const computeRateLimit = createRateLimiter(40, 5 * 60 * 1000);

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      engine: 'QuantAudit Deterministic + Live Market Feed',
      universeCount: UNIVERSE_30.length,
      timeframesCount: ALL_TIMEFRAMES.length,
      strategiesCount: STRATEGY_METADATA.length,
      timestampUtc: new Date().toISOString(),
    });
  });

  // --- Market Tickers & Live Signal Ranking ---
  app.get('/api/market/tickers', async (req, res) => {
    try {
      const refresh = req.query.refresh === 'true';
      const data = await fetchLiveTickers(refresh);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Error consultando tickers en vivo' });
    }
  });

  app.get('/api/market/live-ranking', async (req, res) => {
    try {
      const rawSym = String(req.query.symbol || 'BTCUSDT').toUpperCase().trim();
      const rawTf = String(req.query.timeframe || '4h').trim() as Timeframe;
      const symbol = UNIVERSE_30.some((a) => a.symbol === rawSym) ? rawSym : 'BTCUSDT';
      const timeframe = ALL_TIMEFRAMES.includes(rawTf) ? rawTf : ('4h' as Timeframe);

      const { bars, source } = await fetchRecentCandlesForAnalysis(symbol, timeframe, 220);
      if (bars.length < 40) {
        res.status(422).json({ error: `Velas insuficientes para ${symbol} ${timeframe}` });
        return;
      }

      const miniAudit = {
        symbol,
        timeframe,
        source,
        startUtc: new Date(bars[0].timestampMs).toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
        endUtc: new Date(bars[bars.length - 1].timestampMs).toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
        totalBars: bars.length,
        expectedBars: bars.length,
        missingGaps: 0,
        zeroVolumeBars: 0,
        priceAnomalies: 0,
        fundingSettlements: 0,
        medianDailyQuoteVolUsd: 100_000_000,
        passesLiquidityFilter: true,
      };

      const signals: LiveSignalItem[] = STRATEGY_METADATA.map((meta) => {
        const snap = getStrategySnapshotSignal(meta.strategyId, bars);
        const evalRes = evaluateStrategyOnBars(meta.strategyId, bars, miniAudit, false);
        return {
          strategyId: meta.strategyId,
          name: meta.name,
          pillar: meta.pillar,
          signal: snap.signal,
          weight: snap.weight,
          recentReturnPct: evalRes.strategy.totalReturnPct,
          recentSharpe: evalRes.strategy.netSharpe,
          maxDrawdownPct: evalRes.strategy.maxDrawdownPct,
        };
      }).sort((a, b) => b.recentSharpe - a.recentSharpe);

      const payload: LiveRankingResponse = {
        symbol,
        timeframe,
        source,
        barsEvaluated: bars.length,
        lastClose: bars[bars.length - 1].close,
        lastTimestampUtc: miniAudit.endUtc,
        signals,
      };
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error calculando señales en vivo' });
    }
  });


  // --- Global Benchmark Overview ---
  app.get('/api/overview', async (req, res) => {
    try {
      const refresh = req.query.refresh === 'true';
      const overview = await getBenchmarkOverview(refresh);
      res.json(overview);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error generando auditoría' });
    }
  });

  // --- Synchronous & Asynchronous Backtesting ---
  app.post('/api/backtest/live', computeRateLimit, async (req, res) => {
    try {
      const config = sanitizeConfig((req.body ?? {}) as BacktestRunConfig);
      const { bars, audit } = await loadAlignedMarketData(config.symbol, config.timeframe, config.maxMonths);
      if (bars.length < 40) {
        res.status(422).json({
          error: `Historial insuficiente para ${config.symbol} en ${config.timeframe} (${bars.length} velas encontradas).`,
        });
        return;
      }
      const result = evaluateStrategyConfigured(config, bars, audit);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error en simulación en vivo' });
    }
  });

  app.post('/api/backtests/async', computeRateLimit, (req, res) => {
    try {
      const job = enqueueBacktestJob((req.body ?? {}) as BacktestRunConfig);
      res.status(202).json(job);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Configuración de backtest inválida' });
    }
  });

  app.get('/api/backtests/jobs/:jobId', (req, res) => {
    const job = getBacktestJob(String(req.params.jobId || ''));
    if (!job) {
      res.status(404).json({ error: 'Trabajo de backtest no encontrado o expirado.' });
      return;
    }
    res.json(job);
  });



  // --- Individual Backtest Export (CSV Summary / CSV Trades / JSON) ---
  app.post('/api/backtest/export', (req, res) => {
    try {
      const { format, result } = (req.body ?? {}) as {
        format?: 'csv_summary' | 'csv_trades' | 'json';
        result?: LiveBacktestResponse;
      };
      if (!result || !result.strategy || !result.audit) {
        res.status(400).json({ error: 'Se requiere un resultado de backtest válido.' });
        return;
      }

      const safeSym = UNIVERSE_30.find((a) => a.symbol === result.audit.symbol)?.symbol ?? 'ASSET';
      const safeTf = ALL_TIMEFRAMES.includes(result.audit.timeframe) ? result.audit.timeframe : '4h';
      const safeStrat = STRATEGY_METADATA.find((s) => s.strategyId === result.strategy.strategyId)?.strategyId ?? 'strategy';
      const slug = `${safeSym}_${safeTf}_${safeStrat}`.replace(/[^a-zA-Z0-9_-]/g, '');

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${slug}.json"`);
        res.send(JSON.stringify(result, null, 2));
        return;
      }

      if (format === 'csv_trades') {
        const headers = ['id', 'side', 'entryDate', 'exitDate', 'entryPrice', 'exitPrice', 'returnPct', 'pnlUsd', 'barsHeld', 'positionWeight'];
        const rows = [headers.join(',')];
        for (const tr of result.trades ?? []) {
          rows.push([
            Number(tr.id) || 0,
            tr.side === 'SHORT' ? 'SHORT' : 'LONG',
            csvEscape(tr.entryDate, true),
            csvEscape(tr.exitDate, true),
            Number(tr.entryPrice) || 0,
            Number(tr.exitPrice) || 0,
            Number(tr.returnPct) || 0,
            Number(tr.pnlUsd) || 0,
            Number(tr.barsHeld) || 0,
            Number(tr.positionWeight) || 0,
          ].join(','));
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${slug}_trades.csv"`);
        res.send(rows.join('\n'));
        return;
      }

      const headers = ['symbol', 'timeframe', 'strategyId', 'name', 'netSharpe', 'dsr', 'psr', 'pbo', 'calmar', 'totalReturnPct', 'cagrPct', 'maxDrawdownPct', 'profitFactor', 'winRatePct', 'totalTrades', 'feeDragPct', 'verdict'];
      const row = [
        safeSym, safeTf, safeStrat, csvEscape(result.strategy.name, true),
        Number(result.strategy.netSharpe) || 0, Number(result.strategy.dsr) || 0, Number(result.strategy.psr) || 0, Number(result.strategy.pbo) || 0,
        Number(result.strategy.calmar) || 0, Number(result.strategy.totalReturnPct) || 0, Number(result.strategy.cagrPct) || 0, Number(result.strategy.maxDrawdownPct) || 0,
        Number(result.strategy.profitFactor) || 0, Number(result.strategy.winRatePct) || 0, Number(result.strategy.totalTrades) || 0,
        Number(result.strategy.feeDragPct) || 0, csvEscape(result.strategy.verdict, true),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}_summary.csv"`);
      res.send([headers.join(','), row.join(',')].join('\n'));
    } catch {
      res.status(500).json({ error: 'Error exportando backtest' });
    }
  });

  // --- Stateless Real-Time Market & RSI Alert Evaluation ---
  app.post('/api/alerts/evaluate', computeRateLimit, async (req, res) => {
    try {
      const body = (req.body ?? {}) as { rules?: unknown };
      const result = await evaluateActiveAlertsStateless(body.rules);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Error evaluando alertas' });
    }
  });

  // --- Python Reference Files & Global Reports ---
  app.get('/api/python-files', (_req, res) => {
    try {
      const pyDir = path.resolve(process.cwd(), 'python_engine');
      const files = [
        'data_loader.py',
        'indicators_strategies.py',
        'execution_engine.py',
        'validation_stress.py',
        'report_generator.py',
        'run_audit.py',
        'requirements.txt',
      ];
      const payload = files
        .filter((name) => fs.existsSync(path.join(pyDir, name)))
        .map((name) => ({
          filename: name,
          content: fs.readFileSync(path.join(pyDir, name), 'utf-8'),
        }));
      res.json({ files: payload });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error leyendo archivos Python' });
    }
  });

  app.get('/api/termux/download', (req, res) => {
    const fileKey = String(req.query.file || '');
    const allowlist: Record<string, { diskName: string; downloadName: string; contentType: string }> = {
      script: {
        diskName: 'bot_matriz_v5_termux.py',
        downloadName: 'bot_matriz_v5_termux.py',
        contentType: 'text/x-python; charset=utf-8',
      },
      guide: {
        diskName: 'Instrucciones_Termux_Matriz_V5.md',
        downloadName: 'Instrucciones_Termux_Matriz_V5.md',
        contentType: 'text/markdown; charset=utf-8',
      },
    };
    const entry = allowlist[fileKey];
    if (!entry) {
      res.status(400).json({ error: 'Archivo solicitado no válido.' });
      return;
    }
    const targetPath = path.resolve(process.cwd(), 'server', 'termux', entry.diskName);
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }
    res.setHeader('Content-Type', entry.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${entry.downloadName}"`);
    res.sendFile(targetPath);
  });

  app.post('/api/termux/evaluate-combo', computeRateLimit, async (req, res) => {
    try {
      const body = req.body as EvaluateComboPayload;
      if (!body || !body.config) {
        res.status(400).json({ error: 'Configuración de combinación inválida.' });
        return;
      }
      const result = await evaluateTermuxCombo(body);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Error simulando la combinación en datos reales',
      });
    }
  });

  app.get('/api/report/export', async (req, res) => {
    try {
      const format = String(req.query.format || 'markdown');
      const overview = await getBenchmarkOverview(false);

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="quantaudit_report.json"');
        res.send(JSON.stringify(overview, null, 2));
        return;
      }
      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="quantaudit_ranking.csv"');
        res.send(generateCsvReport(overview));
        return;
      }
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="quantaudit_report.md"');
      res.send(generateMarkdownReport(overview));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Error exportando informe' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QuantAudit unified server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
