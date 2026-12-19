import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Coins, ShieldCheck, Trash2, X } from 'lucide-react';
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

type LegalTab = 'terms' | 'token' | 'privacy';

export function LegalDisclaimerModal({
  open,
  requireAcceptance = false,
  consentRecord = null,
  onAccept,
  onDataCleared,
  onClose,
}: LegalDisclaimerModalProps) {
  const [activeSection, setActiveSection] = useState<LegalTab>('terms');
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
        className="w-full max-w-3xl max-h-[88vh] bg-[#0F172A] border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-slate-100 truncate">
                Términos de Uso, Riesgos, Token y Privacidad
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
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Selector de pestaña */}
        <div className="px-5 sm:px-6 pt-3 border-b border-slate-800 flex items-center gap-1 sm:gap-2 overflow-x-auto">
          {[
            { id: 'terms' as LegalTab, label: 'Términos y Riesgos' },
            { id: 'token' as LegalTab, label: 'Token Opcional y Marcas' },
            { id: 'privacy' as LegalTab, label: 'Privacidad y Datos' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeSection === tab.id
                  ? 'border-emerald-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Contenido */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs text-slate-300 leading-relaxed">
          {activeSection === 'terms' && (
            <>
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Naturaleza Educativa y Estadística — Sin Asesoría Financiera
                </div>
                <p className="text-slate-300">
                  QuantAudit Research es exclusivamente software de investigación cuantitativa y simulación histórica (backtesting). Ninguna métrica, señal, alerta, ranking ni archivo exportado constituye asesoría financiera, fiscal o legal, recomendación de compra/venta, gestión de carteras, ni intermediación de valores o criptoactivos bajo normativas regionales o internacionales (incluidas SEC/CFTC, MiCA/ESMA, CNMV o equivalentes locales).
                </p>
              </div>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. Desempeño Hipotético y Simulado (Regla CFTC 4.41)
                </h3>
                <div className="p-3 bg-[#090D16] border border-slate-800 rounded-lg text-[11px] font-mono text-slate-300 leading-relaxed">
                  CFTC RULE 4.41 — HYPOTHETICAL OR SIMULATED PERFORMANCE RESULTS HAVE CERTAIN LIMITATIONS. UNLIKE AN ACTUAL PERFORMANCE RECORD, SIMULATED RESULTS DO NOT REPRESENT ACTUAL TRADING. ALSO, SINCE THE TRADES HAVE NOT BEEN EXECUTED, THE RESULTS MAY HAVE UNDER-OR-OVER COMPENSATED FOR THE IMPACT, IF ANY, OF CERTAIN MARKET FACTORS, SUCH AS LACK OF LIQUIDITY. SIMULATED TRADING PROGRAMS IN GENERAL ARE ALSO SUBJECT TO THE FACT THAT THEY ARE DESIGNED WITH THE BENEFIT OF HINDSIGHT. NO REPRESENTATION IS BEING MADE THAT ANY ACCOUNT WILL OR IS LIKELY TO ACHIEVE PROFIT OR LOSSES SIMILAR TO THOSE SHOWN.
                </div>
                <p className="text-slate-400">
                  En español: los resultados de backtesting (Sharpe, DSR, PSR, PBO, Walk-Forward, Monte Carlo y simulaciones del mezclador) son simulaciones retrospectivas con limitaciones inherentes. Cambios de régimen, liquidez real, latencia, desconexiones y costes reales pueden provocar pérdidas sustanciales o totales. El rendimiento pasado o simulado no garantiza resultados futuros.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  2. Ausencia de Custodia, Ejecución en la Web y Uso del Script Termux
                </h3>
                <p className="text-slate-400">
                  La aplicación web no custodia fondos, no opera como bróker o exchange y no ejecuta órdenes en mercados financieros. El archivo descargable <code className="text-slate-200">bot_matriz_v5_termux.py</code> y la configuración <code className="text-slate-200">strategy_config.json</code> se ejecutan únicamente en el dispositivo local del usuario (por ejemplo, Termux en Android), quien es el único responsable de sus credenciales <code className="text-slate-200">.env</code>, permisos de API, modo seleccionado (<code className="text-slate-200">PAPER_SIGNAL</code>, Testnet o Live) y cumplimiento de los términos de servicio de su exchange.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  3. Elegibilidad (18+) y Cumplimiento Jurisdiccional
                </h3>
                <p className="text-slate-400">
                  Esta herramienta está destinada únicamente a personas mayores de 18 años (o mayoría de edad legal en su jurisdicción). El usuario declara que no la utilizará en jurisdicciones donde el acceso a datos de criptoactivos, herramientas de análisis o derivados esté prohibido por ley, siendo exclusivamente responsable de sus obligaciones regulatorias y fiscales locales.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  4. Garantía «Tal Cual», Limitación de Responsabilidad e Indemnidad
                </h3>
                <p className="text-slate-400">
                  El software se proporciona «tal cual» («as is») y según disponibilidad, sin garantías expresas o implícitas de exactitud continua, ausencia de errores ni idoneidad para un fin particular. En la máxima medida permitida por la ley aplicable, el creador y los operadores no serán responsables por pérdidas patrimoniales, liquidaciones, fallos de APIs de terceros, interrupciones o lucro cesante derivados del uso de la web o del script descargable. El usuario acepta mantener indemne al operador frente a reclamaciones derivadas del uso indebido del software o incumplimiento de estos términos.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  5. Divisibilidad y Modificaciones
                </h3>
                <p className="text-slate-400">
                  Si alguna disposición de estos términos resultara inválida o inaplicable conforme a la ley vigente, las disposiciones restantes mantendrán plena vigencia. Estos términos pueden actualizarse periódicamente; la versión vigente se refleja en la cabecera de este aviso.
                </p>
              </section>
            </>
          )}

          {activeSection === 'token' && (
            <>
              <div className="p-4 bg-sky-500/10 border border-sky-500/30 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-sky-300">
                  <Coins className="w-4 h-4 shrink-0" />
                  Aviso Legal sobre el Token Opcional de Apoyo al Proyecto (Base / o1.exchange)
                </div>
                <p className="text-slate-300">
                  El enlace opcional «Apoyar proyecto (Token en Base)» dirige a una plataforma externa de terceros (<code className="text-slate-200">launch.o1.exchange</code>) fuera del control de esta aplicación web. Adquirir o interactuar con dicho token es completamente voluntario y no es requisito para usar QuantAudit Research.
                </p>
              </div>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. No es un Valor Mobiliario ni Contrato de Inversión
                </h3>
                <p className="text-slate-400">
                  El token referenciado no representa acciones, participaciones societarias, deuda, derechos de voto corporativo, reparto de ingresos, dividendos ni derechos sobre propiedad intelectual del proyecto. No se realiza ninguna promesa, garantía ni expectativa de revalorización, liquidez futura o retorno económico.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  2. Riesgo Extremo de Pérdida Total y Terceros
                </h3>
                <p className="text-slate-400">
                  Los tokens en cadenas públicas (incluida la red Base) conllevan alta volatilidad, iliquidez, riesgo de fallos en contratos inteligentes, costes de red (gas), congestión y posible pérdida del 100% del capital destinado. La disponibilidad, seguridad y términos legales de la plataforma externa corresponden exclusivamente a su operador. Verifica siempre la legalidad en tu país antes de interactuar con activos digitales.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  3. Marcas de Terceros y Ausencia de Afiliación
                </h3>
                <p className="text-slate-400">
                  Los nombres y marcas <strong className="text-slate-200">Binance</strong>, <strong className="text-slate-200">Binance Vision</strong>, <strong className="text-slate-200">OKX</strong>, <strong className="text-slate-200">Coinbase</strong>, <strong className="text-slate-200">Kraken</strong>, <strong className="text-slate-200">Telegram</strong>, <strong className="text-slate-200">Termux</strong>, <strong className="text-slate-200">Base</strong> y <strong className="text-slate-200">o1.exchange</strong> pertenecen a sus respectivos propietarios. QuantAudit Research es un proyecto independiente y <strong className="text-slate-200">no está afiliado, patrocinado, certificado ni respaldado</strong> por ninguna de estas entidades.
                </p>
              </section>
            </>
          )}

          {activeSection === 'privacy' && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  1. Recopilación Mínima y Cero Cookies Publicitarias
                </h3>
                <p className="text-slate-400">
                  La plataforma no exige registro de cuenta ni recopila nombres, correos electrónicos, documentos de identidad, teléfonos o datos bancarios. No utilizamos cookies de seguimiento publicitario ni vendemos datos a terceros.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  2. Almacenamiento Local y Puente Opcional Termux
                </h3>
                <p className="text-slate-400">
                  Tus backtests guardados, alertas, diseño del Workspace, configuración del bot Termux (sin credenciales), checklist y constancia de aceptación legal se guardan únicamente en el <code className="text-slate-200">localStorage</code> de tu navegador. Si decides introducir un <strong className="text-slate-200">Bearer Token temporal</strong> en la pestaña opcional «Puente Remoto» de Termux, este permanece exclusivamente en la memoria RAM de la pestaña actual, no se guarda en <code className="text-slate-200">localStorage</code> ni se envía al servidor de QuantAudit Research: tu navegador lo transmite directamente a la URL que tú indiques.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  3. Proveedores Públicos de Datos y Metadatos Técnicos
                </h3>
                <p className="text-slate-400">
                  Las series históricas y cotizaciones en vivo se consultan desde endpoints públicos de Binance Vision, OKX, Coinbase Exchange y Kraken sin enviar datos personales del usuario. El servidor puede procesar temporalmente metadatos técnicos (como dirección IP) en memoria únicamente para aplicar límites de peticiones (rate limiting) y proteger la disponibilidad del servicio.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-slate-100">
                  4. Enlaces Externos y Derechos de Privacidad
                </h3>
                <p className="text-slate-400">
                  Al abrir enlaces externos (como el enlace opcional en Base / <code className="text-slate-200">o1.exchange</code> o repositorios externos), se aplican las políticas de privacidad de dichos sitios. Puedes eliminar en cualquier momento todos tus datos locales desde el botón inferior.
                </p>
              </section>

              <section className="p-4 bg-[#090D16] border border-slate-800 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-200">Control de Tus Datos Locales</div>
                  <div className="text-[11px] text-slate-400">
                    Elimina al instante tus backtests guardados, alertas, configuración del Workspace y preferencias del bot Termux en este navegador.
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
          <div className="px-5 sm:px-6 py-4 border-t border-slate-800 bg-[#090D16] space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-700"
              />
              <span>
                Declaro ser mayor de 18 años, comprendo que los backtests son simulaciones hipotéticas (Regla CFTC 4.41), que no existe asesoría financiera ni promesa de retorno sobre el token opcional en Base, y acepto los Términos de Uso y la Política de Privacidad.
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
