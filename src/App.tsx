import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Code2,
  Database,
  Download,
  FileSpreadsheet,
  FlaskConical,
  LayoutGrid,
  Layers,
  Menu,
  Terminal,
  X,
} from 'lucide-react';
import { AlertsMonitorView } from './components/AlertsMonitorView';
import { DataAuditView } from './components/DataAuditView';
import { DossierView } from './components/DossierView';
import { LegalDisclaimerModal } from './components/LegalDisclaimerModal';
import { LiveEngineView } from './components/LiveEngineView';
import { ManualModal } from './components/ManualModal';
import { ModularWorkspace } from './components/ModularWorkspace';
import { OverviewDashboard } from './components/OverviewDashboard';
import { PythonCodeView } from './components/PythonCodeView';
import { RankingView } from './components/RankingView';
import { TermuxBotView } from './components/TermuxBotView';
import {
  loadLegalConsent,
  saveLegalConsent,
  type LegalConsentRecord,
} from './utils/localPersistence';
import type {
  BenchmarkOverviewPayload,
  LiveTickersResponse,
  NavTabId,
  Timeframe,
} from './types';

const NAV_TABS: { id: NavTabId; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Resumen', icon: Activity },
  { id: 'ranking', label: 'Ranking', icon: BarChart3 },
  { id: 'dossier', label: 'Fichas', icon: Layers },
  { id: 'lab', label: 'Laboratorio', icon: FlaskConical },
  { id: 'workspace', label: 'Workspace', icon: LayoutGrid },
  { id: 'alerts', label: 'Alertas', icon: Bell },
  { id: 'audit', label: 'Datos', icon: Database },
  { id: 'python', label: 'Python', icon: Code2 },
  { id: 'termux_bot', label: 'Bot Termux', icon: Terminal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [selectedStrategyId, setSelectedStrategyId] = useState('cta_multiscale');
  const [labPreset, setLabPreset] = useState<{ symbol: string; timeframe: Timeframe; strategyId: string }>({
    symbol: 'BTCUSDT',
    timeframe: '4h',
    strategyId: 'cta_multiscale',
  });

  const [overview, setOverview] = useState<BenchmarkOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tickersData, setTickersData] = useState<LiveTickersResponse | null>(null);
  const [tickersLoading, setTickersLoading] = useState(false);

  const [manualOpen, setManualOpen] = useState(false);
  const [consentRecord, setConsentRecord] = useState<LegalConsentRecord | null>(() => loadLegalConsent());
  const [legalOpen, setLegalOpen] = useState(() => loadLegalConsent() === null);
  const [dataResetVersion, setDataResetVersion] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const pushToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  const loadOverview = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch(`/api/overview${refresh ? '?refresh=true' : ''}`);
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Error cargando auditoría');
      const payload = json as BenchmarkOverviewPayload;
      setOverview(payload);
      if (payload.rankings.length > 0) {
        setSelectedStrategyId(payload.rankings[0].strategyId);
        setLabPreset((prev) => ({
          ...prev,
          strategyId: payload.rankings[0].strategyId,
        }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fallo de conexión con el motor cuantitativo');
    } finally {
      setLoading(false);
    }
  };

  const loadTickers = async (refresh = false) => {
    setTickersLoading(true);
    try {
      const resp = await fetch(`/api/market/tickers${refresh ? '?refresh=true' : ''}`);
      if (resp.ok) {
        const json = (await resp.json()) as LiveTickersResponse;
        setTickersData(json);
      }
    } finally {
      setTickersLoading(false);
    }
  };

  useEffect(() => {
    document.documentElement.classList.add('dark');
    void loadOverview(false);
    void loadTickers(false);

    const tickerPoll = setInterval(() => {
      void loadTickers(false);
    }, 35_000);
    return () => clearInterval(tickerPoll);
  }, []);

  const openDossier = (strategyId: string) => {
    setSelectedStrategyId(strategyId);
    setActiveTab('dossier');
  };

  const openInLab = (symbol: string, timeframe: Timeframe = '4h', strategyId?: string) => {
    setLabPreset({
      symbol,
      timeframe,
      strategyId: strategyId ?? selectedStrategyId,
    });
    setActiveTab('lab');
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip flex flex-col bg-[#090D16] text-slate-100">
      {/* Top Bar Contract: 3 zonas en una sola fila limpia */}
      <header className="sticky top-0 z-30 w-full max-w-full overflow-x-clip safe-pt bg-[#090D16]/95 backdrop-blur border-b border-slate-800">
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          {/* Izquierda: Wordmark + Toggle móvil */}
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir navegación"
              className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="text-xs sm:text-base font-bold tracking-tight text-slate-100 truncate cursor-pointer"
            >
              QuantAudit Research
            </button>
          </div>

          {/* Centro: Navegación horizontal en escritorio */}
          <nav className="hidden lg:flex items-center justify-center gap-0.5 xl:gap-1 min-w-0 flex-1 overflow-x-auto">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2 xl:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Derecha: Manual + Acción principal */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-xs font-medium bg-[#0F172A] border border-slate-800 rounded-lg text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Manual</span>
            </button>

            <a
              href="/api/report/export?format=csv"
              title="Exportar Ranking Global CSV"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#0F172A] border border-slate-800 rounded-lg text-slate-300 hover:text-white hover:border-slate-700 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>CSV</span>
            </a>

            <button
              type="button"
              onClick={() => setActiveTab('lab')}
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Backtest</span>
              <span className="hidden sm:inline">Lanzar Backtest</span>
            </button>
          </div>
        </div>

        {/* Menú desplegable móvil */}
        {mobileMenuOpen && (
          <div className="lg:hidden px-4 pb-3 pt-1 border-t border-slate-800 grid grid-cols-3 gap-1.5 bg-[#090D16]">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium ${
                    active ? 'bg-slate-800 text-white' : 'bg-[#0F172A] text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Contenido principal */}
      <main className="flex-1 w-full min-w-0 max-w-[1440px] mx-auto px-4 sm:px-6 py-6 safe-pb">
        {activeTab === 'python' && <PythonCodeView />}
        {activeTab === 'termux_bot' && (
          <TermuxBotView
            key={`bot-${dataResetVersion}`}
            universe={overview?.universe ?? []}
            onNotify={pushToast}
          />
        )}

        {activeTab !== 'python' && activeTab !== 'termux_bot' && loading && !overview && (
          <div className="space-y-4">
            <div className="p-6 bg-[#0F172A] border border-slate-800 rounded-lg text-sm text-slate-300">
              Descargando históricos completos desde Binance Vision (Spot, USD-M Perpetuos y Funding Rates) y ejecutando batería de auditoría estadística (CPCV, DSR, PBO, Monte Carlo 2,000x)...
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 bg-[#0F172A] border border-slate-800 rounded-lg animate-pulse" />
              ))}
            </div>
          </div>
        )}

        {activeTab !== 'python' && activeTab !== 'termux_bot' && error && (
          <div className="p-6 bg-rose-500/10 border border-rose-500/30 rounded-lg space-y-3">
            <div className="text-sm font-medium text-rose-300">{error}</div>
            <button
              type="button"
              onClick={() => void loadOverview(false)}
              className="px-4 py-2 text-xs font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-500 cursor-pointer"
            >
              Reintentar Auditoría
            </button>
          </div>
        )}

        {overview && (
          <>
            {activeTab === 'overview' && (
              <OverviewDashboard
                overview={overview}
                tickersData={tickersData}
                onRefreshTickers={() => void loadTickers(true)}
                tickersLoading={tickersLoading}
                onSelectStrategy={openDossier}
                onOpenInLab={openInLab}
              />
            )}
            {activeTab === 'ranking' && (
              <RankingView overview={overview} onSelectStrategy={openDossier} />
            )}
            {activeTab === 'dossier' && (
              <DossierView
                strategies={overview.rankings}
                selectedId={selectedStrategyId}
                onSelectId={setSelectedStrategyId}
                onSimulateInLab={(sid) => openInLab(labPreset.symbol, labPreset.timeframe, sid)}
              />
            )}
            {activeTab === 'lab' && (
              <LiveEngineView
                key={`lab-${dataResetVersion}`}
                overview={overview}
                tickersData={tickersData}
                initialSymbol={labPreset.symbol}
                initialTimeframe={labPreset.timeframe}
                initialStrategyId={labPreset.strategyId}
                onNotify={pushToast}
              />
            )}
            {activeTab === 'workspace' && (
              <ModularWorkspace
                key={`ws-${dataResetVersion}`}
                overview={overview}
                tickersData={tickersData}
                onSelectStrategy={openDossier}
                onOpenLab={() => setActiveTab('lab')}
              />
            )}
            {activeTab === 'alerts' && (
              <AlertsMonitorView
                key={`al-${dataResetVersion}`}
                universe={overview.universe}
                timeframes={overview.timeframes}
                onNotify={pushToast}
              />
            )}
            {activeTab === 'audit' && <DataAuditView overview={overview} />}
          </>
        )}
      </main>

      {/* Pie de exportación global, descargo legal y apoyo opcional */}
      <footer className="w-full border-t border-slate-800 bg-[#090D16] py-5 px-4 sm:px-6">
        <div className="max-w-[1440px] mx-auto space-y-4">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-3 text-center lg:text-left">
            <span className="text-xs text-slate-400">
              Solo investigación cuantitativa (18+ · Regla CFTC 4.41). No es asesoría financiera ni garantiza rendimientos. Sin afiliación con exchanges ni terceros nombrados.
            </span>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setLegalOpen(true)}
                className="text-xs sm:text-sm text-slate-300 px-3 py-1.5 rounded-md border border-slate-700/70 bg-slate-800/50 hover:bg-slate-700/60 hover:text-white transition-colors cursor-pointer"
              >
                Términos, Riesgos y Privacidad
              </button>
              <a
                href="/api/report/export?format=markdown"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 px-3 py-1.5 rounded-md border border-slate-700/70 bg-slate-800/50 hover:bg-slate-700/60 hover:text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Informe MD
              </a>
              <a
                href="/api/report/export?format=json"
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm text-slate-300 px-3 py-1.5 rounded-md border border-slate-700/70 bg-slate-800/50 hover:bg-slate-700/60 hover:text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Informe JSON
              </a>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="space-y-0.5">
              <span className="block text-xs sm:text-sm text-slate-300">
                ¿Te resulta útil QuantAudit Research? Puedes apoyar su desarrollo de forma opcional con el token del proyecto.
              </span>
              <span className="block text-[11px] text-slate-500">
                Enlace externo de terceros · Voluntario · Sin derechos financieros ni promesa de retorno · Alto riesgo de pérdida.
              </span>
            </div>
            <a
              href="https://launch.o1.exchange/token/0x17b2e72f12afb24a01ef5ccd19af84bae22e1601?chain=8453"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center text-xs sm:text-sm font-medium text-emerald-300 px-3 py-1.5 rounded-md border border-emerald-500/45 bg-emerald-600/20 hover:bg-emerald-600/30 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Apoyar proyecto (Token en Base) ↗
            </a>
          </div>
        </div>
      </footer>

      <ManualModal open={manualOpen} onClose={() => setManualOpen(false)} />
      <LegalDisclaimerModal
        open={legalOpen}
        requireAcceptance={consentRecord === null}
        consentRecord={consentRecord}
        onAccept={() => {
          const rec = saveLegalConsent();
          setConsentRecord(rec);
          setLegalOpen(false);
          pushToast('Términos aceptados para tu sesión.');
        }}
        onDataCleared={() => {
          setDataResetVersion((v) => v + 1);
          pushToast('Tus datos locales han sido eliminados.');
        }}
        onClose={() => setLegalOpen(false)}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#0F172A] border border-emerald-500/40 rounded-lg shadow-xl text-xs text-emerald-300">
          {toast}
        </div>
      )}
    </div>
  );
}
