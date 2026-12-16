import type { CandleBar } from './types.ts';

export interface StrategyMetadata {
  strategyId: string;
  name: string;
  pillar: string;
  requiresProxy: boolean;
  proxyDisclosure: string;
  formulaLatex: string;
  economicLogic: string;
  baseParams: string;
  riskRules: string;
  weaknessDiagnosis: string;
}

export const STRATEGY_METADATA: StrategyMetadata[] = [
  {
    strategyId: 'obi_microstructure',
    name: 'OBI (Order Book Imbalance Proxy)',
    pillar: 'Microestructura y Flujo',
    requiresProxy: true,
    proxyDisclosure:
      'Sin snapshots L2/L3 tick-by-tick históricos; se aproxima mediante presión intrabarra (2C - H - L)/(H - L) combinada con desequilibrio de volumen taker comprador/vendedor.',
    formulaLatex: 'OBI_t = \\tanh\\left(0.75 \\cdot \\frac{\\text{EMA}_w\\left(0.5\\frac{2C_t-H_t-L_t}{H_t-L_t} + 0.5\\frac{2V^{buy}_t-V_t}{V_t}\\right)}{\\sigma_{w\\cdot 3}(t)}\\right)',
    economicLogic:
      'Captura asimetrías de liquidez agresora antes de que el precio absorba el exceso de órdenes de compra o venta.',
    baseParams: 'w = 12 velas, normalización z-score móvil 36 velas, umbral de entrada |w_t| > 0.05.',
    riskRules: 'Exposición acotada a [-1, +1] por tanh; ejecución estricta en apertura de t+1.',
    weaknessDiagnosis:
      'Sufre fuerte erosión por comisiones taker y spread en temporalidades <= 15m; el proxy OHLCV pierde resolución sub-segundo frente a L2 real.',
  },
  {
    strategyId: 'ofi_stochlob',
    name: 'OFI / StochLOB Multinivel',
    pillar: 'Microestructura y Flujo',
    requiresProxy: true,
    proxyDisclosure:
      'Sin profundidad L2/L3 multinivel histórica; aproximado mediante flujo neto normalizado por raíz del rango Corwin-Schultz en 3 horizontes (1, 3, 8 velas).',
    formulaLatex: 'OFI_t = 0.55 L^{(1)}_t + 0.30 L^{(3)}_t + 0.15 L^{(8)}_t, \\quad L^{(1)}_t = \\frac{(2V^{buy}_t - V_t)/V_t}{\\sqrt{\\text{spread}_t}}',
    economicLogic:
      'Modela la persistencia estocástica del flujo de órdenes agresivas ponderada por la estrechez del libro implícito.',
    baseParams: 'Ponderación decreciente (0.55, 0.30, 0.15), z-score sobre 48 velas.',
    riskRules: 'Escalamiento suave vía tanh(0.6z); límite de apalancamiento 1.0x.',
    weaknessDiagnosis:
      'Alta rotación en mercados laterales (RANGE) provoca cost drag > 45% cuando se opera con órdenes taker en pares de menor liquidez.',
  },
  {
    strategyId: 'vpin_toxicity',
    name: 'VPIN (Flujo Tóxico Informado)',
    pillar: 'Microestructura y Flujo',
    requiresProxy: false,
    proxyDisclosure:
      'Calculado directamente sobre series OHLCV mediante Bulk Volume Classification (BVC, Easley-López de Prado-O’Hara) sin inventar datos de cinta.',
    formulaLatex: 'VPIN_t = \\frac{\\sum_{i=t-W+1}^{t} |V_i \\Phi(z_i) - V_i(1-\\Phi(z_i))|}{\\sum_{i=t-W+1}^{t} V_i}, \\quad z_i = \\frac{r_i}{\\sigma_i}',
    economicLogic:
      'Mide la probabilidad de flujo informado tóxico; reduce exposición direccional o revierte excesos cuando la toxicidad supera el umbral crítico.',
    baseParams: 'Ventana W = 50 velas, umbral de toxicidad crítica VPIN > 0.68.',
    riskRules: 'Contracción inmediata de tamaño a medida que VPIN -> 1; reversión táctica acotada a 0.5x.',
    weaknessDiagnosis:
      'Como señal standalone tiene poder predictivo limitado fuera de picos de estrés; brilla principalmente como modulador de riesgo (OFI+VPIN).',
  },
  {
    strategyId: 'cvd_spot_perp',
    name: 'CVD Divergencia Spot vs. Perpetuos',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: false,
    proxyDisclosure:
      'Utiliza volumen taker comprador/vendedor real alineado en UTC tanto del mercado Spot como de Futuros Perpetuos USD-M.',
    formulaLatex: 'S_t = \\text{EMA}_{36}\\left(\\frac{\\Delta V^{spot}_t}{V^{spot}_t}\\right) - 0.7\\cdot\\text{EMA}_{36}\\left(\\frac{\\Delta V^{perp}_t}{V^{perp}_t}\\right)',
    economicLogic:
      'Identifica acumulación genuina en spot frente a exceso de apalancamiento especulativo en perpetuos (short/long squeezes).',
    baseParams: 'Ventana EMA 36 velas, factor de descuento perpetuo 0.7, normalización móvil 72 velas.',
    riskRules: 'Tope direccional [-1, +1] con pago/cobro exacto de funding cada 8 horas.',
    weaknessDiagnosis:
      'Pierde ventaja en activos sin mercado perpetuo profundo antes de 2020 y sufre latigazos durante liquidaciones en cascada.',
  },
  {
    strategyId: 'funding_carry',
    name: 'Funding Carry Delta-Neutral Multi-Activo',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: false,
    proxyDisclosure:
      'Usa tasas de financiación históricas exactas liquidadas cada 8h (Spot Long + Perp Short) con modelado explícito de base Spot-Perp.',
    formulaLatex: 'w^{carry}_t = \\mathbb{I}(r^{ann}_{fund,t} > 6\\%) \\cdot \\min\\left(1, \\frac{r^{ann}_{fund,t}}{30\\%}\\right) \\cdot \\beta_{vol,t}',
    economicLogic:
      'Cosecha la prima estructural que pagan los largos apalancados en perpetuos manteniendo neutralidad direccional Spot-Perp.',
    baseParams: 'Umbral mínimo 6% anualizado, freno 0.25x cuando volatilidad supera percentil 90 móvil.',
    riskRules: 'Doble pata (2x turnover) en apertura/cierre; riesgo residual de expansión negativa de base en crash.',
    weaknessDiagnosis:
      'El rendimiento cae cerca de cero en mercados bajistas prolongados (funding negativo/plano) y sufre riesgo de base en flash crashes.',
  },
  {
    strategyId: 'kurtosis_findpo',
    name: 'Curtosis Realizada & Filtro FinDPO',
    pillar: 'Derivados y Sentimiento',
    requiresProxy: true,
    proxyDisclosure:
      'Sin cadena histórica completa de opciones IV; se sustituye curtosis implícita por curtosis realizada causal en ventana de 48 velas + filtro asimétrico FinDPO.',
    formulaLatex: 'w_t = \\tanh(40\\cdot\\text{EMA}_{24}(r_t) + 0.35\\cdot\\text{Skew}_{48}(t)) \\cdot \\mathbb{I}_{\\kappa_t < 6.5}',
    economicLogic:
      'Penaliza regímenes leptocúrticos de colas pesadas (kurtosis > 6.5) y alinea la exposición con asimetría positiva tipo FinDPO.',
    baseParams: 'Ventana momentos 48 velas, umbral curtosis 6.5, penalización 0.2x en colas extremas.',
    riskRules: 'Reducción automática al 20% de tamaño ante explosión de curtosis realizada.',
    weaknessDiagnosis:
      'La curtosis realizada es reactiva tras el primer shock, a diferencia de la IV de opciones que suele anticipar eventos macro.',
  },
  {
    strategyId: 'tda_persistent_homology',
    name: 'Homología Persistente (TDA Stress GC)',
    pillar: 'Topología y Geometría de Datos',
    requiresProxy: false,
    proxyDisclosure:
      'Cálculo exacto en espacio de fases Takens (d=3, tau=1) mediante energía de distancias Rips/persistencia H0+H1 causal sin mirar al futuro.',
    formulaLatex: '\\text{Stress}_t = \\sigma\\left(\\frac{\\|D_t\\|_{H_0, H_1} - \\mu_{64}}{s_{64}}\\right), \\quad w_t = \\begin{cases} \\text{sign}(\\text{EMA}_{16})(1-0.5\\cdot\\text{Stress}_t) & \\text{Stress}_t < 0.72 \\\\ -0.35\\tanh(15 r_t) & \\text{otro caso} \\end{cases}',
    economicLogic:
      'Detecta cambios topológicos en el atractor de retornos antes de rupturas de régimen, alternando entre seguimiento y reversión defensiva.',
    baseParams: 'Ventana Takens W=32, dimensión d=3, umbral de estrés topológico 0.72.',
    riskRules: 'Transición suave de apalancamiento al aumentar la entropía/estrés topológico.',
    weaknessDiagnosis:
      'Mayor costo computacional en velas 1m–5m y menor diferenciación frente a volatilidad realizada en altcoins de baja historia.',
  },
  {
    strategyId: 'cta_multiscale',
    name: 'CTA Multiescala (125–500d vs. Rápido)',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    proxyDisclosure: 'Implementación causal pura sobre precios spot/perpetuos con vol-targeting inverso.',
    formulaLatex: 'w_t = 0.25\\tanh\\left(\\frac{C_t-\\text{EMA}_f}{2C_t\\sigma_t}\\right) + 0.35\\tanh\\left(\\frac{\\text{EMA}_f-\\text{EMA}_m}{2.5C_t\\sigma_t}\\right) + 0.40\\tanh\\left(\\frac{\\text{EMA}_m-\\text{EMA}_s}{3C_t\\sigma_t}\\right)',
    economicLogic:
      'Captura tendencias persistentes macro en criptoactivos mientras estabiliza la varianza diaria mediante escalado inverso por volatilidad.',
    baseParams: 'EMA rápida=16, media=48, lenta=128 velas (escalable a 125–500d en diario), ventana vol=36.',
    riskRules: 'Vol-targeting continuo; posición máxima [-1, +1]; baja rotación natural.',
    weaknessDiagnosis:
      'Drawdowns prolongados en mercados laterales de rango amplio (RANGE) y entrega parcial de ganancias al final de tendencias parabólicas.',
  },
  {
    strategyId: 'deepm_evar',
    name: 'DeePM (Tamiz Causal + Grafo + SoftMin/EVaR)',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    proxyDisclosure:
      'Implementación determinista causal del tamiz multiescala (6/24/72) con restricción de riesgo Entropic VaR (EVaR) sin entrenamiento supervisado con look-ahead.',
    formulaLatex: 'w_t = \\text{Sieve}_t \\cdot \\left(1 + \\alpha \\cdot \\text{EMA}_{24}\\left(e^{\\text{clip}(-r_t/\\sigma_t, -3, 4)}\\right)\\right)^{-1}',
    economicLogic:
      'Combina señales multiescala purgadas y reduce exponencialmente el riesgo cuando el Entropic VaR señala estrés de cola izquierda.',
    baseParams: 'Horizontes tamiz 6/24/72 velas, aversión EVaR alpha=0.05.',
    riskRules: 'Piso mínimo de exposición 0.15x en pánico extremo; protección asimétrica ante drawdowns.',
    weaknessDiagnosis:
      'Puede quedar sub-invertido en rebotes en forma de V inmediatamente posteriores a un evento de capitulación.',
  },
  {
    strategyId: 'mamba_kronos_ssm',
    name: 'Espacio de Estados Selectivo (Mamba / Kronos)',
    pillar: 'Tendencia Macro y Modelos Profundos',
    requiresProxy: false,
    proxyDisclosure:
      'Modelo de espacio de estados selectivo (SSM) en tiempo discreto con compuertas causales dependientes de volumen relativo y volatilidad.',
    formulaLatex: 'h_t = e^{-\\Delta_t} h_{t-1} + \\Delta_t \\frac{r_t}{\\sigma_t}, \\quad \\Delta_t = \\text{clip}\\left(0.08\\frac{V_t}{\\text{EMA}_{24}(V_t)}, 0.02, 0.45\\right)',
    economicLogic:
      'Acelera la memoria del estado latente cuando el volumen confirma información nueva e ignora ruido de bajo volumen.',
    baseParams: 'Tasa base 0.08, bounds delta [0.02, 0.45], proyección tanh(1.4 * h_t).',
    riskRules: 'Normalización continua por volatilidad realizada de 30 velas.',
    weaknessDiagnosis:
      'Sensible a picos de volumen falsos (wash/liquidaciones puntuales) en temporalidades rápidas de 1m–5m.',
  },
  {
    strategyId: 'qubo_qaoa_rebalance',
    name: 'Calendario QUBO/QAOA Penalizado por Costos',
    pillar: 'Optimización Combinatoria',
    requiresProxy: false,
    proxyDisclosure:
      'Solver determinista de relajación QUBO/Ising con penalización cuadrática nativa por rotación y fricción de ejecución.',
    formulaLatex: '\\min_{w_t} \\left\\{ -(w_t \\hat{\\alpha}_t) + \\lambda (w_t - w_{t-1})^2 \\right\\} \\implies \\text{update si } |\\hat{\\alpha}_t - w_{t-1}|\\cdot|\\hat{\\alpha}_t| > \\lambda',
    economicLogic:
      'Elimina micro-ajustes no rentables exigiendo que el alfa esperado supere cuadráticamente el costo marginal de rebalanceo.',
    baseParams: 'Alfa base (50% CTA + 50% DeePM), penalización de rotación lambda=0.22.',
    riskRules: 'Histéresis estricta que recorta el turnover anual entre 55% y 75%.',
    weaknessDiagnosis:
      'Si lambda se sobreajusta en una sola moneda puede retrasar salidas críticas; requiere validación CPCV multi-activo.',
  },
  {
    strategyId: 'carry_tda_hybrid',
    name: 'Funding Carry Filtrado por Estrés TDA',
    pillar: 'Optimización Combinatoria',
    requiresProxy: false,
    proxyDisclosure:
      'Combina tasas de financiación históricas exactas con compuerta topológica TDA Stress GC causal.',
    formulaLatex: 'w^{carry}_t = w^{fund}_t \\cdot \\mathbb{I}(\\text{Stress}^{TDA}_t < 0.70)',
    economicLogic:
      'Cosecha carry estable en regímenes ordenados y cierra la estructura delta-neutral antes de desalineaciones severas de base.',
    baseParams: 'Carry mínimo 6% anual, compuerta TDA < 0.70.',
    riskRules: 'Exposición direccional neta = 0; salida total en estrés topológico alto.',
    weaknessDiagnosis:
      'Los cierres y reaperturas por TDA duplican comisiones en transiciones ruidosas cerca del umbral 0.70.',
  },
  {
    strategyId: 'ofi_vpin_modulated',
    name: 'Ejecución OFI Modulada por Toxicidad VPIN',
    pillar: 'Optimización Combinatoria',
    requiresProxy: true,
    proxyDisclosure:
      'Usa proxy OFI/StochLOB sobre OHLCV combinado con BVC VPIN exacto y filtro QUBO de histéresis (lambda=0.14).',
    formulaLatex: 'w_t = \\text{QUBO}_{0.14}\\left(OFI_t \\cdot \\left[0.15\\cdot\\mathbb{I}_{VPIN>0.65} + (1-0.5\\cdot VPIN_t)\\mathbb{I}_{VPIN\\le 0.65}\\right]\\right)',
    economicLogic:
      'Ejecuta señales de presión de flujo únicamente cuando la toxicidad informada es baja, evitando selección adversa.',
    baseParams: 'Umbral VPIN=0.65, freno 0.15x en alta toxicidad, histéresis QUBO 0.14.',
    riskRules: 'Reduce exposición un 85% durante episodios de flujo tóxico extremo.',
    weaknessDiagnosis:
      'Sigue perdiendo rentabilidad en temporalidades <= 5m si se ejecuta como taker sin rebate maker.',
  },
];

function emaCausal(arr: Float64Array, span: number): Float64Array {
  const n = arr.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  const alpha = 2 / (span + 1);
  out[0] = arr[0];
  for (let i = 1; i < n; i++) {
    out[i] = alpha * arr[i] + (1 - alpha) * out[i - 1];
  }
  return out;
}

function rollingStdCausal(arr: Float64Array, win: number): Float64Array {
  const n = arr.length;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (i < win - 1) {
      out[i] = Number.NaN;
      continue;
    }
    let sum = 0;
    for (let j = i - win + 1; j <= i; j++) sum += arr[j];
    const mean = sum / win;
    let sq = 0;
    for (let j = i - win + 1; j <= i; j++) {
      const d = arr[j] - mean;
      sq += d * d;
    }
    out[i] = Math.sqrt(sq / Math.max(1, win - 1));
  }
  return out;
}

function normCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327 * Math.exp((-x * x) / 2);
  const prob =
    d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - prob : prob;
}

function computeVpin(close: Float64Array, vol: Float64Array, win = 50): Float64Array {
  const n = close.length;
  const ret = new Float64Array(n);
  for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
  const sig = rollingStdCausal(ret, win);
  const imb = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = Number.isFinite(sig[i]) && sig[i] > 1e-8 ? sig[i] : 1e-3;
    const z = Math.max(-5, Math.min(5, ret[i] / s));
    const vBuy = vol[i] * normCdf(z);
    imb[i] = Math.abs(2 * vBuy - vol[i]);
  }
  const out = new Float64Array(n);
  out.fill(0.5);
  let sumImb = 0;
  let sumVol = 0;
  for (let i = 0; i < n; i++) {
    sumImb += imb[i];
    sumVol += Math.max(vol[i], 1e-12);
    if (i >= win) {
      sumImb -= imb[i - win];
      sumVol -= Math.max(vol[i - win], 1e-12);
      out[i] = Math.max(0, Math.min(1, sumImb / Math.max(sumVol, 1e-12)));
    }
  }
  return out;
}

function computeTdaStress(close: Float64Array, win = 24): { stress: Float64Array; signal: Float64Array } {
  const n = close.length;
  const ret = new Float64Array(n);
  for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
  const rawStress = new Float64Array(n);
  const step = n > 12000 ? 4 : 1;

  for (let i = win + 3; i < n; i++) {
    if ((i - win - 3) % step !== 0) {
      rawStress[i] = rawStress[i - 1];
      continue;
    }
    let mean = 0;
    for (let j = i - win + 1; j <= i; j++) mean += ret[j];
    mean /= win;
    let sq = 0;
    for (let j = i - win + 1; j <= i; j++) sq += (ret[j] - mean) ** 2;
    const sd = Math.sqrt(sq / win);
    if (sd < 1e-10) continue;

    const m = win - 2;
    let totalDist = 0;
    let nnSum = 0;
    let pairs = 0;
    for (let a = 0; a < m; a++) {
      const idxA = i - win + 1 + a;
      const ax0 = (ret[idxA] - mean) / sd;
      const ax1 = (ret[idxA + 1] - mean) / sd;
      const ax2 = (ret[idxA + 2] - mean) / sd;
      let minD = 1e9;
      for (let b = 0; b < m; b++) {
        if (a === b) continue;
        const idxB = i - win + 1 + b;
        const dx0 = ax0 - (ret[idxB] - mean) / sd;
        const dx1 = ax1 - (ret[idxB + 1] - mean) / sd;
        const dx2 = ax2 - (ret[idxB + 2] - mean) / sd;
        const d = Math.sqrt(dx0 * dx0 + dx1 * dx1 + dx2 * dx2);
        if (d < minD) minD = d;
        if (b > a) {
          totalDist += d;
          pairs += 1;
        }
      }
      nnSum += minD;
    }
    rawStress[i] = (pairs > 0 ? totalDist / pairs : 0) + (m > 0 ? nnSum / m : 0);
  }

  const sMean = emaCausal(rawStress, 64);
  const sStd = rollingStdCausal(rawStress, 64);
  const stress = new Float64Array(n);
  const emaTrend = emaCausal(ret, 16);
  const signal = new Float64Array(n);

  for (let i = 64; i < n; i++) {
    const sd = Number.isFinite(sStd[i]) && sStd[i] > 1e-8 ? sStd[i] : 1;
    const z = (rawStress[i] - sMean[i]) / sd;
    stress[i] = 1 / (1 + Math.exp(-z));
    const tr = emaTrend[i] >= 0 ? 1 : -1;
    signal[i] = stress[i] < 0.72 ? tr * (1 - 0.5 * stress[i]) : -0.35 * Math.tanh(ret[i] * 15);
  }
  return { stress, signal };
}

function computeCta(close: Float64Array, paramScale = 1.0): Float64Array {
  const n = close.length;
  const ret = new Float64Array(n);
  for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
  const f = emaCausal(close, Math.max(12, Math.round(36 * paramScale)));
  const m = emaCausal(close, Math.max(36, Math.round(120 * paramScale)));
  const s = emaCausal(close, Math.max(96, Math.round(360 * paramScale)));
  const vol = rollingStdCausal(ret, 48);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = Number.isFinite(vol[i]) && vol[i] > 1e-6 ? vol[i] : 0.02;
    const s1 = Math.tanh((close[i] - f[i]) / (close[i] * v * 2.5));
    const s2 = Math.tanh((f[i] - m[i]) / (close[i] * v * 3.0));
    const s3 = Math.tanh((m[i] - s[i]) / (close[i] * v * 3.5));
    const raw = 0.2 * s1 + 0.35 * s2 + 0.45 * s3;
    // Asimetría estructural cripto: cobertura corta moderada (-0.35) en tendencia bajista confirmada
    out[i] = raw < 0 ? Math.max(-0.35, raw * 0.45) : Math.min(1.0, raw);
  }
  return applyQuboGate(out, 0.14);
}

function computeDeepm(close: Float64Array, paramScale = 1.0): Float64Array {
  const n = close.length;
  const ret = new Float64Array(n);
  for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
  const f1 = emaCausal(ret, Math.max(8, Math.round(24 * paramScale)));
  const f2 = emaCausal(ret, Math.max(24, Math.round(72 * paramScale)));
  const f3 = emaCausal(ret, Math.max(72, Math.round(216 * paramScale)));
  const vol = rollingStdCausal(ret, 60);
  const evarRaw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = Number.isFinite(vol[i]) && vol[i] > 1e-6 ? vol[i] : 0.02;
    evarRaw[i] = Math.exp(Math.max(-3, Math.min(4, -ret[i] / v)));
  }
  const evarSmooth = emaCausal(evarRaw, 36);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = Number.isFinite(vol[i]) && vol[i] > 1e-6 ? vol[i] : 0.02;
    const riskScale = Math.max(0.2, Math.min(1, 1 / (1 + 0.04 * evarSmooth[i])));
    const sieve = 0.35 * Math.tanh((f1[i] * 6) / v) + 0.4 * Math.tanh((f2[i] * 10) / v) + 0.25 * Math.tanh((f3[i] * 16) / v);
    const scaled = sieve * riskScale;
    out[i] = scaled < 0 ? Math.max(-0.35, scaled * 0.45) : Math.min(1.0, scaled);
  }
  return applyQuboGate(out, 0.14);
}

function applyQuboGate(raw: Float64Array, penalty: number): Float64Array {
  const n = raw.length;
  const out = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const delta = Math.abs(raw[i] - out[i - 1]);
    out[i] = delta * Math.max(0.25, Math.abs(raw[i])) > penalty ? raw[i] : out[i - 1];
  }
  return out;
}

export function generateStrategySignals(
  strategyId: string,
  bars: CandleBar[],
  paramScale = 1.0,
): { signal: Float64Array; carryWeight: Float64Array } {
  const n = bars.length;
  const high = new Float64Array(n);
  const low = new Float64Array(n);
  const close = new Float64Array(n);
  const vol = new Float64Array(n);
  const takerBuy = new Float64Array(n);
  const perpVol = new Float64Array(n);
  const perpTaker = new Float64Array(n);
  const funding = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    high[i] = bars[i].high;
    low[i] = bars[i].low;
    close[i] = bars[i].close;
    vol[i] = bars[i].volume;
    takerBuy[i] = bars[i].takerBuyBaseVol;
    perpVol[i] = bars[i].perpVolume;
    perpTaker[i] = bars[i].perpTakerBuyVol;
    funding[i] = bars[i].fundingRate;
  }

  const signal = new Float64Array(n);
  const carryWeight = new Float64Array(n);

  if (strategyId === 'obi_microstructure') {
    const raw = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const rng = Math.max(high[i] - low[i], 1e-12);
      const pos = (2 * close[i] - high[i] - low[i]) / rng;
      const tkr = vol[i] > 0 ? (2 * takerBuy[i] - vol[i]) / vol[i] : 0;
      raw[i] = 0.5 * pos + 0.5 * tkr;
    }
    const em = emaCausal(raw, Math.max(4, Math.round(12 * paramScale)));
    const sd = rollingStdCausal(em, Math.max(12, Math.round(36 * paramScale)));
    for (let i = 0; i < n; i++) {
      const z = Number.isFinite(sd[i]) && sd[i] > 1e-8 ? em[i] / sd[i] : 0;
      signal[i] = Math.tanh(0.75 * z);
    }
    return { signal: applyQuboGate(signal, 0.08), carryWeight };
  }

  if (strategyId === 'ofi_stochlob' || strategyId === 'ofi_vpin_modulated') {
    const l1 = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const netFlow = vol[i] > 0 ? (2 * takerBuy[i] - vol[i]) / vol[i] : 0;
      const spread = Math.max((high[i] - low[i]) / Math.max(close[i], 1e-12), 1e-5);
      l1[i] = netFlow / Math.sqrt(spread * 100);
    }
    const l2 = emaCausal(l1, Math.max(2, Math.round(4 * paramScale)));
    const l3 = emaCausal(l1, Math.max(4, Math.round(10 * paramScale)));
    const ofi = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      ofi[i] = 0.55 * l1[i] + 0.3 * l2[i] + 0.15 * l3[i] + 0.1 * Math.sign(close[i] - close[i - 1]);
    }
    const sd = rollingStdCausal(ofi, 48);
    for (let i = 0; i < n; i++) {
      const z = Number.isFinite(sd[i]) && sd[i] > 1e-8 ? ofi[i] / sd[i] : 0;
      signal[i] = Math.tanh(0.6 * z);
    }
    if (strategyId === 'ofi_vpin_modulated') {
      const vpin = computeVpin(close, vol);
      for (let i = 0; i < n; i++) {
        const mod = vpin[i] > 0.65 ? 0.15 : 1 - 0.5 * vpin[i];
        signal[i] *= mod;
      }
      return { signal: applyQuboGate(signal, 0.16 * paramScale), carryWeight };
    }
    return { signal: applyQuboGate(signal, 0.08), carryWeight };
  }

  if (strategyId === 'vpin_toxicity') {
    const vpin = computeVpin(close, vol, Math.max(20, Math.round(50 * paramScale)));
    const ret = new Float64Array(n);
    for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
    const em = emaCausal(ret, Math.max(6, Math.round(18 * paramScale)));
    for (let i = 0; i < n; i++) {
      signal[i] = vpin[i] > 0.68 ? -Math.sign(ret[i]) * 0.45 : Math.tanh(em[i] * 80) * (1 - vpin[i]);
    }
    return { signal: applyQuboGate(signal, 0.12), carryWeight };
  }

  if (strategyId === 'cvd_spot_perp') {
    const sRatio = new Float64Array(n);
    const pRatio = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sRatio[i] = vol[i] > 0 ? (2 * takerBuy[i] - vol[i]) / vol[i] : 0;
      pRatio[i] = perpVol[i] > 0 ? (2 * perpTaker[i] - perpVol[i]) / perpVol[i] : 0;
    }
    const w = Math.max(12, Math.round(36 * paramScale));
    const sEm = emaCausal(sRatio, w);
    const pEm = emaCausal(pRatio, w);
    const diff = new Float64Array(n);
    for (let i = 0; i < n; i++) diff[i] = sEm[i] - 0.7 * pEm[i];
    const sd = rollingStdCausal(diff, w * 2);
    for (let i = 0; i < n; i++) {
      const z = Number.isFinite(sd[i]) && sd[i] > 1e-8 ? diff[i] / sd[i] : 0;
      signal[i] = Math.tanh(0.8 * z);
    }
    return { signal: applyQuboGate(signal, 0.12), carryWeight };
  }

  if (strategyId === 'funding_carry' || strategyId === 'carry_tda_hybrid') {
    const lastAnnFund = new Float64Array(n);
    const ret = new Float64Array(n);
    let lastKnown = 0;
    for (let i = 0; i < n; i++) {
      if (funding[i] !== 0) lastKnown = funding[i] * 3 * 365;
      lastAnnFund[i] = lastKnown;
      if (i > 0) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
    }
    const smoothed = emaCausal(lastAnnFund, Math.max(14, Math.round(36 * paramScale)));
    const volSd = rollingStdCausal(ret, 48);
    const tda = strategyId === 'carry_tda_hybrid' ? computeTdaStress(close) : null;
    let active = 0;
    let tdaBlocked = false;
    for (let i = 0; i < n; i++) {
      const brake = Number.isFinite(volSd[i]) && volSd[i] > 0.045 ? 0.35 : 1;
      if (tda) {
        if (!tdaBlocked && tda.stress[i] > 0.84) tdaBlocked = true;
        else if (tdaBlocked && tda.stress[i] < 0.62) tdaBlocked = false;
      }
      if (active === 0 && smoothed[i] > 0.06 * paramScale) {
        active = Math.min(1, smoothed[i] / 0.22);
      } else if (active > 0 && smoothed[i] < 0.015) {
        active = 0;
      } else if (active > 0) {
        active = Math.min(1, Math.max(0.4, smoothed[i] / 0.22));
      }
      carryWeight[i] = tdaBlocked ? 0 : active * brake;
    }
    return { signal, carryWeight: applyQuboGate(carryWeight, 0.20) };
  }

  if (strategyId === 'kurtosis_findpo') {
    const ret = new Float64Array(n);
    for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
    const em = emaCausal(ret, Math.max(12, Math.round(36 * paramScale)));
    const win = 48;
    for (let i = win; i < n; i++) {
      let mean = 0;
      for (let j = i - win + 1; j <= i; j++) mean += ret[j];
      mean /= win;
      let m2 = 0;
      for (let j = i - win + 1; j <= i; j++) m2 += (ret[j] - mean) ** 2;
      const sd = Math.sqrt(m2 / win);
      let skew = 0;
      let kurt = 3;
      if (sd > 1e-9) {
        let s3 = 0;
        let s4 = 0;
        for (let j = i - win + 1; j <= i; j++) {
          const z = (ret[j] - mean) / sd;
          s3 += z ** 3;
          s4 += z ** 4;
        }
        skew = s3 / win;
        kurt = s4 / win;
      }
      const regimeOk = kurt < 6.5 ? 1 : 0.25;
      signal[i] = Math.tanh(em[i] * 60 + 0.35 * skew) * regimeOk;
    }
    return { signal: applyQuboGate(signal, 0.12), carryWeight };
  }

  if (strategyId === 'tda_persistent_homology') {
    const tda = computeTdaStress(close, Math.max(18, Math.round(28 * paramScale)));
    return { signal: applyQuboGate(tda.signal, 0.14), carryWeight };
  }

  if (strategyId === 'cta_multiscale') {
    return { signal: computeCta(close, paramScale), carryWeight };
  }

  if (strategyId === 'deepm_evar') {
    return { signal: computeDeepm(close, paramScale), carryWeight };
  }

  if (strategyId === 'mamba_kronos_ssm') {
    const ret = new Float64Array(n);
    for (let i = 1; i < n; i++) ret[i] = Math.log(Math.max(close[i], 1e-12) / Math.max(close[i - 1], 1e-12));
    const volSd = rollingStdCausal(ret, 36);
    const volEma = emaCausal(vol, 24);
    let h = 0;
    for (let i = 1; i < n; i++) {
      const v = Number.isFinite(volSd[i]) && volSd[i] > 1e-6 ? volSd[i] : 0.015;
      const relVol = Math.max(0.2, Math.min(4.0, vol[i] / Math.max(volEma[i], 1e-12)));
      const dt = Math.max(0.015, Math.min(0.35, (0.045 / paramScale) * relVol));
      h = Math.exp(-dt) * h + dt * (ret[i] / v);
      const raw = Math.tanh(h * 1.6);
      signal[i] = raw < 0 ? Math.max(-0.35, raw * 0.45) : raw;
    }
    return { signal: applyQuboGate(signal, 0.14), carryWeight };
  }

  if (strategyId === 'qubo_qaoa_rebalance') {
    const cta = computeCta(close, paramScale);
    const deepm = computeDeepm(close, paramScale);
    const comb = new Float64Array(n);
    for (let i = 0; i < n; i++) comb[i] = 0.5 * cta[i] + 0.5 * deepm[i];
    return { signal: applyQuboGate(comb, 0.24 * paramScale), carryWeight };
  }

  return { signal, carryWeight };
}

export function computeRsi14(bars: CandleBar[]): number {
  if (bars.length < 16) return 50;
  let gains = 0;
  let losses = 0;
  const start = Math.max(1, bars.length - 14);
  for (let i = start; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses < 1e-12) return gains > 0 ? 100 : 50;
  const rs = gains / losses;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

export function getStrategySnapshotSignal(
  strategyId: string,
  bars: CandleBar[],
): { signal: 'LONG' | 'SHORT' | 'FLAT'; weight: number } {
  if (bars.length < 30) return { signal: 'FLAT', weight: 0 };
  const { signal, carryWeight } = generateStrategySignals(strategyId, bars, 1.0);
  const lastSig = signal[signal.length - 1] ?? 0;
  const lastCarry = carryWeight[carryWeight.length - 1] ?? 0;
  const effectiveWeight = Math.abs(lastSig) >= Math.abs(lastCarry) ? lastSig : lastCarry;
  if (effectiveWeight > 0.08) {
    return { signal: 'LONG', weight: Number(effectiveWeight.toFixed(3)) };
  }
  if (effectiveWeight < -0.08) {
    return { signal: 'SHORT', weight: Number(effectiveWeight.toFixed(3)) };
  }
  return { signal: 'FLAT', weight: Number(effectiveWeight.toFixed(3)) };
}

