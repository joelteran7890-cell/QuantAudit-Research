import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { AssetInfo, LiveTicker } from '../types';

interface AssetSelectorProps {
  open: boolean;
  onClose: () => void;
  universe: AssetInfo[];
  selectedSymbol: string;
  onSelect: (symbol: string) => void;
  tickers?: LiveTicker[];
}

export function AssetSelector({
  open,
  onClose,
  universe,
  selectedSymbol,
  onSelect,
  tickers = [],
}: AssetSelectorProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');

  const tickerMap = useMemo(() => new Map(tickers.map((t) => [t.symbol, t])), [tickers]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const a of universe) set.add(a.category);
    return ['ALL', ...Array.from(set)];
  }, [universe]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return universe.filter((a) => {
      const catOk = category === 'ALL' || a.category === category;
      const qOk =
        !q ||
        a.symbol.toLowerCase().includes(q) ||
        a.base.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [universe, query, category]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[82vh] bg-[#0F172A] border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Universo Institucional ({universe.length} Criptoactivos Líquidos)
            </h2>
            <p className="text-xs text-slate-400">
              Filtro estricto &gt;$5M/día · Inclusión dinámica post-génesis sin survivorship bias
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar selector"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar BTC, ETH, SOL, Layer 1, DeFi..."
              autoFocus
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#090D16] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.slice(0, 8).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className={`px-2.5 py-1 text-[11px] rounded-md transition-colors cursor-pointer ${
                  category === c
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                    : 'bg-[#090D16] text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {c === 'ALL' ? 'Todos' : c}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {filtered.map((asset) => {
            const tick = tickerMap.get(asset.symbol);
            const active = asset.symbol === selectedSymbol;
            return (
              <button
                key={asset.symbol}
                type="button"
                onClick={() => {
                  onSelect(asset.symbol);
                  onClose();
                }}
                className={`w-full px-5 py-3 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                  active ? 'bg-sky-500/10' : 'hover:bg-slate-800/40'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-100">{asset.symbol}</span>
                    <span className="text-[11px] text-slate-400">· {asset.category}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    Spot {asset.genesisYm} · Perp {asset.perpGenesisYm} · Vol Med ${asset.avgDailyVolUsdM}M/d
                  </div>
                </div>

                {tick ? (
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-semibold text-slate-100">
                      ${tick.price.toLocaleString('en-US', { maximumFractionDigits: tick.price < 1 ? 5 : 2 })}
                    </div>
                    <div className={`text-[11px] ${tick.change24hPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {tick.change24hPct >= 0 ? '+' : ''}{tick.change24hPct.toFixed(2)}%
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-slate-500 shrink-0">Aprobado</div>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">
              No hay activos que coincidan con "{query}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
