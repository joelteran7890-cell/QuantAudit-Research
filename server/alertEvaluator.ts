import { ALL_TIMEFRAMES, fetchLiveTickers, fetchRecentCandlesForAnalysis, UNIVERSE_30 } from './marketData.ts';
import { computeRsi14 } from './quantStrategies.ts';
import type { AlertEvent, AlertRule, AlertRuleType, Timeframe } from './types.ts';

const COOLDOWN_MS = 10 * 60 * 1000;
const VALID_TYPES: AlertRuleType[] = [
  'price_above',
  'price_below',
  'change_24h_abs_above',
  'rsi_below',
  'rsi_above',
];

function sanitizeRules(rawRules: unknown): AlertRule[] {
  if (!Array.isArray(rawRules)) return [];
  const validSymbols = new Set(UNIVERSE_30.map((a) => a.symbol));
  const out: AlertRule[] = [];

  for (const item of rawRules.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<AlertRule>;
    const symbol = String(r.symbol || '').toUpperCase().trim();
    const timeframe = String(r.timeframe || '1h').trim() as Timeframe;
    const type = r.type as AlertRuleType;
    const threshold = Number(r.threshold);

    if (!validSymbols.has(symbol)) continue;
    if (!ALL_TIMEFRAMES.includes(timeframe)) continue;
    if (!VALID_TYPES.includes(type)) continue;
    if (!Number.isFinite(threshold) || threshold <= 0) continue;

    out.push({
      id: String(r.id || `alr_${out.length}`).slice(0, 64),
      symbol,
      timeframe,
      type,
      threshold,
      enabled: Boolean(r.enabled),
      createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
      lastTriggeredAt: typeof r.lastTriggeredAt === 'string' ? r.lastTriggeredAt.slice(0, 40) : undefined,
      lastObservedValue: typeof r.lastObservedValue === 'number' && Number.isFinite(r.lastObservedValue)
        ? r.lastObservedValue
        : undefined,
    });
  }
  return out;
}

function formatRuleMessage(rule: AlertRule, observed: number): string {
  switch (rule.type) {
    case 'price_above':
      return `${rule.symbol} superó $${rule.threshold.toLocaleString('en-US')} (actual: $${observed.toLocaleString('en-US', { maximumFractionDigits: 4 })})`;
    case 'price_below':
      return `${rule.symbol} cayó por debajo de $${rule.threshold.toLocaleString('en-US')} (actual: $${observed.toLocaleString('en-US', { maximumFractionDigits: 4 })})`;
    case 'change_24h_abs_above':
      return `${rule.symbol} registró variación 24h de ${observed >= 0 ? '+' : ''}${observed.toFixed(2)}% (umbral ±${rule.threshold}%)`;
    case 'rsi_below':
      return `${rule.symbol} (${rule.timeframe}) RSI(14) en sobreventa: ${observed.toFixed(1)} ≤ ${rule.threshold}`;
    case 'rsi_above':
      return `${rule.symbol} (${rule.timeframe}) RSI(14) en sobrecompra: ${observed.toFixed(1)} ≥ ${rule.threshold}`;
  }
}

export async function evaluateActiveAlertsStateless(rawRules: unknown): Promise<{
  rules: AlertRule[];
  newlyTriggered: AlertEvent[];
  checkedAt: string;
}> {
  const rules = sanitizeRules(rawRules);
  const activeRules = rules.filter((r) => r.enabled);
  const nowIso = new Date().toISOString();

  if (activeRules.length === 0) {
    return {
      rules,
      newlyTriggered: [],
      checkedAt: nowIso,
    };
  }

  const tickersResp = await fetchLiveTickers(false);
  const tickerBySymbol = new Map(tickersResp.tickers.map((t) => [t.symbol, t]));
  const candleCache = new Map<string, number>();

  const newlyTriggered: AlertEvent[] = [];
  const nowMs = Date.now();

  const updatedRules = await Promise.all(
    rules.map(async (rule) => {
      if (!rule.enabled) return rule;

      let observed: number | undefined;
      let conditionMet = false;

      if (rule.type === 'price_above' || rule.type === 'price_below' || rule.type === 'change_24h_abs_above') {
        const t = tickerBySymbol.get(rule.symbol);
        if (!t) return rule;
        if (rule.type === 'price_above') {
          observed = t.price;
          conditionMet = observed >= rule.threshold;
        } else if (rule.type === 'price_below') {
          observed = t.price;
          conditionMet = observed <= rule.threshold;
        } else {
          observed = t.change24hPct;
          conditionMet = Math.abs(observed) >= rule.threshold;
        }
      } else {
        const key = `${rule.symbol}_${rule.timeframe}`;
        let rsi = candleCache.get(key);
        if (rsi === undefined) {
          const { bars } = await fetchRecentCandlesForAnalysis(rule.symbol, rule.timeframe, 80);
          rsi = computeRsi14(bars);
          candleCache.set(key, rsi);
        }
        observed = rsi;
        conditionMet = rule.type === 'rsi_below' ? observed <= rule.threshold : observed >= rule.threshold;
      }

      const lastTrigMs = rule.lastTriggeredAt ? Date.parse(rule.lastTriggeredAt) : 0;
      const inCooldown = Number.isFinite(lastTrigMs) && nowMs - lastTrigMs < COOLDOWN_MS;

      if (conditionMet && !inCooldown && observed !== undefined) {
        const evt: AlertEvent = {
          id: `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          ruleId: rule.id,
          symbol: rule.symbol,
          timeframe: rule.timeframe,
          type: rule.type,
          threshold: rule.threshold,
          observedValue: Number(observed.toFixed(4)),
          message: formatRuleMessage(rule, observed),
          triggeredAt: nowIso,
        };
        newlyTriggered.push(evt);
        return {
          ...rule,
          lastTriggeredAt: nowIso,
          lastObservedValue: evt.observedValue,
        };
      }

      return observed !== undefined
        ? { ...rule, lastObservedValue: Number(observed.toFixed(4)) }
        : rule;
    }),
  );

  return {
    rules: updatedRules,
    newlyTriggered,
    checkedAt: nowIso,
  };
}
