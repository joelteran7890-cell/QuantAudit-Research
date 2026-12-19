import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { BenchmarkOverviewPayload } from '../types';

interface DataAuditViewProps {
  overview: BenchmarkOverviewPayload;
}

export function DataAuditView({ overview }: DataAuditViewProps) {
  const [tab, setTab] = useState<'audits' | 'universe'>('audits');
  const [query, setQuery] = useState('');

  const filteredAudits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return overview.dataAudits.filter(
      (a) => !q || a.symbol.toLowerCase().includes(q) || a.timeframe.toLowerCase().includes(q),
    );
  }, [overview.dataAudits, query]);

  const filteredUniverse = useMemo(() => {
    const q = query.trim().toLowerCase();
    return overview.universe.filter(
      (u) => !q || u.symbol.toLowerCase().includes(q) || u.category.toLowerCase().includes(q),
    );
  }, [overview.universe, query]);

  return (
    <div className="w-full min-w-0 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-slate-100">
            Auditoría de Datos, Liquidez y Control de Survivorship Bias
          </h1>
          <p className="text-sm text-slate-400">
            Alineación UTC estricta entre Spot, Futuros Perpetuos USD-M y tasas de financiación históricas cada 8h desde Binance Vision / OKX.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('audits')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'audits' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Series Históricas ({overview.dataAudits.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('universe')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'universe' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Universo 30 Activos
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar par o TF..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#0F172A] border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      </div>

      {tab === 'audits' ? (
        <div className="min-w-0 w-full bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Par</th>
                  <th className="py-3 px-3">TF</th>
                  <th className="py-3 px-3">Inicio UTC</th>
                  <th className="py-3 px-3">Fin UTC</th>
                  <th className="py-3 px-3 text-right">Velas</th>
                  <th className="py-3 px-3 text-right">Gaps</th>
                  <th className="py-3 px-3 text-right">Vol=0</th>
                  <th className="py-3 px-3 text-right">Anomalías</th>
                  <th className="py-3 px-3 text-right">Funding 8h</th>
                  <th className="py-3 px-4 text-right">Volumen Diario Med.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredAudits.map((a, idx) => (
                  <tr key={`${a.symbol}-${a.timeframe}-${idx}`} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-100">{a.symbol}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-300">{a.timeframe}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{a.startUtc}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{a.endUtc}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-100">
                      {a.totalBars.toLocaleString('en-US')}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${a.missingGaps > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                      {a.missingGaps}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-400">
                      {a.zeroVolumeBars}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${a.priceAnomalies > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                      {a.priceAnomalies}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                      {a.fundingSettlements}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-400">
                      ${(a.medianDailyQuoteVolUsd / 1e6).toFixed(1)}M
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="min-w-0 w-full bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4">Símbolo</th>
                  <th className="py-3 px-3">Sector / Categoría</th>
                  <th className="py-3 px-3">Génesis Spot</th>
                  <th className="py-3 px-3">Génesis Perpetuo</th>
                  <th className="py-3 px-3 text-right">Volumen Diario Prom.</th>
                  <th className="py-3 px-4">Filtro Liquidez (&gt;$5M/día)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredUniverse.map((u) => (
                  <tr key={u.symbol} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-100">{u.symbol}</td>
                    <td className="py-2.5 px-3 text-slate-300">{u.category}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{u.genesisYm}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">{u.perpGenesisYm}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                      ${u.avgDailyVolUsdM.toLocaleString('en-US')}M
                    </td>
                    <td className="py-2.5 px-4 text-emerald-400 font-medium">
                      Aprobado · Inclusión dinámica post-génesis
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
