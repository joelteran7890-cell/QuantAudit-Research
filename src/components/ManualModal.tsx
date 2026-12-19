import { BookOpen, ShieldCheck, X } from 'lucide-react';

interface ManualModalProps {
  open: boolean;
  onClose: () => void;
}

const GLOSSARY: { term: string; desc: string }[] = [
  {
    term: 'Causalidad Estricta (t → t+1)',
    desc: 'Toda señal calculada al cierre de la vela t se evalúa exclusivamente en t+1. Diseñado para evitar look-ahead bias en las simulaciones.',
  },
  {
    term: 'DSR (Deflated Sharpe Ratio)',
    desc: 'Probabilidad de que el Sharpe observado supere el máximo esperado por puro azar tras probar N = 52 variantes (Bailey & López de Prado). Umbral robusto ≥ 0.72.',
  },
  {
    term: 'CPCV & PBO (Probability of Backtest Overfitting)',
    desc: 'Validación cruzada combinatoria con purging/embargo sobre 6 bloques. PBO mide en qué porcentaje de combinaciones el mejor modelo In-Sample queda bajo la mediana Out-of-Sample.',
  },
  {
    term: 'Walk-Forward Out-of-Sample',
    desc: 'Entrenamiento causal sobre la ventana inicial (ej. 70% In-Sample o múltiples folds expansivos) congelando parámetros antes de medir el tramo Out-of-Sample.',
  },
  {
    term: 'Fricciones y Estrés 1x / 1.5x / 2x / 3x',
    desc: 'Cada rebalanceo descuenta comisiones maker/taker, spread proporcional al rango intrabarra, impacto por participación en volumen y flujo real de Funding Rate cada 8h.',
  },
  {
    term: 'Monte Carlo Block Bootstrap (2,000x)',
    desc: 'Remuestrea bloques de retornos reales conservando autocorrelación y colas pesadas para estimar percentiles P05/P50/P95, Max DD P95/P99 y probabilidad de ruina.',
  },
  {
    term: 'Proxies L2/L3 y Opciones',
    desc: 'Sin tick-by-tick histórico L2 ni cadenas de opciones, OBI, OFI/StochLOB y Curtosis Realizada usan aproximaciones causales OHLCV+TakerBuy declaradas explícitamente.',
  },
];

export function ManualModal({ open, onClose }: ManualModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-[#0F172A] border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-sky-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Manual Metodológico de QuantAudit Research
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar manual"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-300 leading-relaxed">
          <div className="p-4 bg-[#090D16] border border-slate-800 rounded-lg space-y-2">
            <div className="flex items-center gap-2 font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              Integridad de Datos y Cero Simulación Inventada
            </div>
            <p className="text-slate-400">
              Las series históricas de precios provienen de feeds públicos (Binance Vision y OKX), y las cotizaciones en tiempo real de OKX Spot, Coinbase Exchange y Kraken Spot. Las operaciones mostradas en los backtests son <strong className="text-slate-200">simulaciones históricas hipotéticas</strong> sobre precios pasados (no órdenes reales ni garantías de rendimiento futuro; Regla CFTC 4.41).
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-100">Glosario de Auditoría Estadística</h3>
            <div className="divide-y divide-slate-800 border border-slate-800 rounded-lg bg-[#090D16]">
              {GLOSSARY.map((item) => (
                <div key={item.term} className="p-3.5 space-y-1">
                  <div className="font-semibold text-slate-100">{item.term}</div>
                  <div className="text-slate-400">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
