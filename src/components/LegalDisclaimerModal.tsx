import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, Trash2, X } from 'lucide-react';
import {
  clearAllLocalUserData,
  LEGAL_TERMS_VERSION,
  type LegalConsentRecord,
} from '../utils/localPersistence';

interface LegalDisclaimerModalProps {
  open: boolean;
  requireAcceptance?: boolean;
  consentRecord?: LegalConsentRecord | null;
  onAccept?: () => void;
  onDataCleared?: () => void;
  onClose: () => void;
}

export function LegalDisclaimerModal({
  open,
  requireAcceptance = false,
  consentRecord = null,
  onAccept,
  onDataCleared,
  onClose,
}: LegalDisclaimerModalProps) {
  const [activeSection, setActiveSection] = useState<'terms' | 'privacy'>('terms');
  const [checked, setChecked] = useState(false);
  const [clearedMsg, setClearedMsg] = useState(false);

  if (!open) return null;

  const handleBackdropClick = () => {
    if (!requireAcceptance) onClose();
  };

  const handleClearData = () => {
    clearAllLocalUserData();
    setClearedMsg(true);
    onDataCleared?.();
    setTimeout(() => setClearedMsg(false), 3500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      onClick={handleBackdropClick}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] bg-[#0F172A] border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                Términos de Uso, Descargo de Riesgos y Política de Privacidad
              </h2>
              <div className="text-[11px] text-slate-400">
                Versión {LEGAL_TERMS_VERSION}
                {consentRecord && (
                  <> · Aceptado el {new Date(consentRecord.acceptedAt).toLocaleDateString('es-ES')}</>
                )}
              </div>
            </div>
          </div>
          {!requireAcceptance && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso legal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Selector de pestaña */}
        <div className="px-6 pt-3 border-b border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection('terms')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeSection === 'terms'
                ? 'border-emerald-400 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Términos, Riesgos y Exención
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('privacy')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              activeSection === 'privacy'
                ? 'border-emerald-400 text-slate-100'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            Privacidad, Procesadores y Datos
          </button>
        </div>

        {/* Contenido */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-300 leading-relaxed">
          {activeSection === 'terms' ? (
            <>
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Naturaleza Educativa / Estadística — Sin Asesoría Financiera
                </div>
                <p className="text-slate-300">
                  QuantAudit Research es exclusivamente una herramienta de software para investigación cuantitativa y simulación histórica (backtesting). Ninguna métrica, señal o ranking constituye asesoramiento financiero personalizado, recomendación de inversión, gestión de activos ni oferta o intermediación de valores o criptoactivos bajo normativas regionales o internacionales (incluidas SEC/CFTC, MiCA/ESMA, CNMV o equivalentes locales).
                </p>
              </div>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. Advertencia sobre Desempeño Hipotético y Simulado
                </h3>
                <p className="text-slate-400">
                  Todos los resultados históricos (incluidos Sharpe neto, DSR, PSR, PBO, Walk-Forward y Monte Carlo) son simulaciones retrospectivas con limitaciones inherentes: los cambios de régimen, la liquidez real del libro de órdenes, la latencia, las desconexiones y las variaciones en comisiones o tasas de financiación pueden provocar pérdidas sustancialmente mayores en operativa real. El desempeño pasado o simulado no garantiza resultados futuros.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  2. Ausencia de Custodia, Corretaje y Ejecución
                </h3>
                <p className="text-slate-400">
                  Esta aplicación no solicita, almacena ni procesa claves privadas, API Keys de exchanges, contraseñas ni fondos de usuarios, y no ejecuta órdenes reales ni simuladas en ningún mercado. Cualquier decisión operativa tomada fuera de la herramienta corre bajo la exclusiva responsabilidad, criterio y riesgo del usuario.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  3. Limitación de Responsabilidad y Disponibilidad «Tal Cual»
                </h3>
                <p className="text-slate-400">
                  La plataforma se ofrece «tal cual» («as is») y según disponibilidad, sin garantías implícitas de exactitud continua o idoneidad para un propósito comercial específico. En la máxima medida permitida por la legislación aplicable, el operador no será responsable por pérdidas patrimoniales, lucro cesante ni interrupciones o inexactitudes originadas en feeds públicos de terceros.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. Recopilación Mínima de Datos y Cero Rastreo Publicitario
                </h3>
                <p className="text-slate-400">
                  La aplicación no exige creación de cuenta ni recopila nombres, correos electrónicos, documentos de identidad, teléfonos o datos bancarios. No utilizamos cookies de seguimiento publicitario ni perfiles comerciales de terceros.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  2. Almacenamiento Local Aislado en Tu Navegador
                </h3>
                <p className="text-slate-400">
                  Tus backtests guardados, reglas de alertas, diseño del Workspace y constancia de aceptación de términos se almacenan exclusivamente en el almacenamiento local (<code className="text-slate-200">localStorage</code>) de tu propio navegador, aislados de otros visitantes y sin base de datos personal en el servidor.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  3. Fuentes de Datos Externas y Registros Técnicos
                </h3>
                <p className="text-slate-400">
                  Las series históricas de mercado y precios en vivo se obtienen de endpoints públicos de Binance Vision, OKX, Coinbase Exchange y Kraken sin enviar datos personales del usuario. El servidor puede registrar metadatos técnicos temporales (como dirección IP para control de límite de solicitudes y prevención de abuso).
                </p>
              </section>

              <section className="p-4 bg-[#090D16] border border-slate-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-200">Control de Tus Datos Locales</div>
                  <div className="text-[11px] text-slate-400">
                    Elimina al instante tus backtests guardados, alertas y configuración del Workspace en este navegador.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 rounded-lg shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Borrar mis datos locales
                </button>
              </section>

              {clearedMsg && (
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Datos locales eliminados correctamente de este navegador.
                </div>
              )}
            </>
          )}
        </div>

        {/* Pie de aceptación obligatoria en primera visita */}
        {requireAcceptance && (
          <div className="px-6 py-4 border-t border-slate-800 bg-[#090D16] space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-700"
              />
              <span>
                Confirmo que utilizaré esta plataforma únicamente con fines de investigación cuantitativa y simulación histórica, comprendo que no constituye asesoría financiera y acepto los Términos de Uso y la Política de Privacidad.
              </span>
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!checked}
                onClick={() => onAccept?.()}
                className="px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-lg cursor-pointer"
              >
                Aceptar Términos y Acceder
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
