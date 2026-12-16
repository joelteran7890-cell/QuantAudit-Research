import type {
  AlertEvent,
  AlertRule,
  SavedBacktestRecord,
  WorkspaceModule,
} from '../types';

const KEYS = {
  savedBacktests: 'qa_saved_backtests_v1',
  workspace: 'qa_workspace_modules_v1',
  alerts: 'qa_alerts_store_v1',
  legalConsent: 'qa_legal_consent_v1',
} as const;

export const LEGAL_TERMS_VERSION = '2026-12-v1';

export const DEFAULT_WORKSPACE_MODULES: WorkspaceModule[] = [
  { id: 'mod_watchlist', type: 'live_watchlist', title: 'Monitor de Mercado en Vivo (OKX / Coinbase)', colSpan: 2, visible: true },
  { id: 'mod_top_strats', type: 'top_strategies', title: 'Top Estrategias Auditadas (DSR / Sharpe)', colSpan: 1, visible: true },
  { id: 'mod_saved_runs', type: 'saved_backtests', title: 'Backtests Guardados Recientes', colSpan: 1, visible: true },
  { id: 'mod_alerts_feed', type: 'alerts_feed', title: 'Alertas Activas e Historial de Disparos', colSpan: 1, visible: true },
  { id: 'mod_combos', type: 'portfolio_combos', title: 'Portafolios Descorrelacionados', colSpan: 1, visible: true },
];

function readLocal<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors safely
  }
}

// --- Saved Backtests (Per-Browser Isolated) ---
export function loadSavedBacktestsLocal(): SavedBacktestRecord[] {
  const list = readLocal<SavedBacktestRecord[]>(KEYS.savedBacktests, []);
  return Array.isArray(list) ? list : [];
}

export function addSavedBacktestLocal(
  record: Omit<SavedBacktestRecord, 'id' | 'createdAt'>,
): SavedBacktestRecord[] {
  const fullRecord: SavedBacktestRecord = {
    ...record,
    id: `save_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  const current = loadSavedBacktestsLocal().filter((item) => item.id !== fullRecord.id);
  const next = [fullRecord, ...current].slice(0, 60);
  writeLocal(KEYS.savedBacktests, next);
  return next;
}

export function deleteSavedBacktestLocal(id: string): SavedBacktestRecord[] {
  const next = loadSavedBacktestsLocal().filter((item) => item.id !== id);
  writeLocal(KEYS.savedBacktests, next);
  return next;
}

// --- Modular Workspace (Per-Browser Isolated) ---
export function loadWorkspaceModulesLocal(): WorkspaceModule[] {
  const stored = readLocal<WorkspaceModule[]>(KEYS.workspace, []);
  if (!Array.isArray(stored) || stored.length === 0) {
    return DEFAULT_WORKSPACE_MODULES;
  }
  const validTypes = new Set(DEFAULT_WORKSPACE_MODULES.map((m) => m.type));
  const sanitized = stored.filter((m) => m && validTypes.has(m.type) && typeof m.id === 'string');
  return sanitized.length > 0 ? sanitized : DEFAULT_WORKSPACE_MODULES;
}

export function saveWorkspaceModulesLocal(modules: WorkspaceModule[]): WorkspaceModule[] {
  const validTypes = new Set(DEFAULT_WORKSPACE_MODULES.map((m) => m.type));
  const sanitized = modules
    .filter((m) => m && validTypes.has(m.type) && typeof m.id === 'string')
    .slice(0, 12)
    .map((m) => ({
      id: m.id.slice(0, 64),
      type: m.type,
      title: String(m.title || '').slice(0, 80),
      colSpan: (m.colSpan === 2 ? 2 : 1) as 1 | 2,
      visible: Boolean(m.visible),
    }));
  const next = sanitized.length > 0 ? sanitized : DEFAULT_WORKSPACE_MODULES;
  writeLocal(KEYS.workspace, next);
  return next;
}

export function resetWorkspaceModulesLocal(): WorkspaceModule[] {
  writeLocal(KEYS.workspace, DEFAULT_WORKSPACE_MODULES);
  return DEFAULT_WORKSPACE_MODULES;
}

// --- Alerts Store (Per-Browser Isolated) ---
export interface LocalAlertsStore {
  rules: AlertRule[];
  events: AlertEvent[];
}

export function loadAlertsStoreLocal(): LocalAlertsStore {
  const stored = readLocal<LocalAlertsStore>(KEYS.alerts, { rules: [], events: [] });
  return {
    rules: Array.isArray(stored?.rules) ? stored.rules.slice(0, 50) : [],
    events: Array.isArray(stored?.events) ? stored.events.slice(0, 100) : [],
  };
}

export function saveAlertsStoreLocal(store: LocalAlertsStore): LocalAlertsStore {
  const next: LocalAlertsStore = {
    rules: (store.rules ?? []).slice(0, 50),
    events: (store.events ?? []).slice(0, 100),
  };
  writeLocal(KEYS.alerts, next);
  return next;
}

// --- Legal Clickwrap Consent & Local Data Deletion ---
export interface LegalConsentRecord {
  version: string;
  acceptedAt: string;
}

export function loadLegalConsent(): LegalConsentRecord | null {
  const rec = readLocal<LegalConsentRecord | null>(KEYS.legalConsent, null);
  if (rec && rec.version === LEGAL_TERMS_VERSION && typeof rec.acceptedAt === 'string') {
    return rec;
  }
  return null;
}

export function saveLegalConsent(): LegalConsentRecord {
  const rec: LegalConsentRecord = {
    version: LEGAL_TERMS_VERSION,
    acceptedAt: new Date().toISOString(),
  };
  writeLocal(KEYS.legalConsent, rec);
  return rec;
}

export function clearAllLocalUserData(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEYS.savedBacktests);
    window.localStorage.removeItem(KEYS.workspace);
    window.localStorage.removeItem(KEYS.alerts);
  } catch {
    // Ignore storage removal errors safely
  }
}
