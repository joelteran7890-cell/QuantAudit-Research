# QuantAudit Crypto Research

> **Nota sobre el nombre del archivo:** Este documento corresponde al archivo estándar **`README.md`** del proyecto.

Herramienta web de **investigación cuantitativa, simulación histórica causal (`t → t+1`) y auditoría estadística** de estrategias sobre criptoactivos. Incluye además un editor, simulador de combinaciones y exportador para ejecutar un script independiente en **Termux (Android)**.

> **Importante:** Este proyecto tiene fines **exclusivamente educativos, estadísticos y de investigación**. No constituye asesoría financiera, legal o fiscal, no custodia fondos y no ejecuta órdenes reales desde la aplicación web.

---

## 1. Funcionalidades Principales

- **Resumen y Ranking Global (`Resumen` / `Ranking` / `Fichas`):** Comparativa de 13 estrategias cuantitativas con métricas retrospectivas netas de fricciones (Sharpe, DSR, PSR, PBO, Walk-Forward, Monte Carlo 2,000x y estrés de costos 1x–3x).
- **Laboratorio de Backtesting (`Laboratorio`):** Ejecución determinista y asíncrona sobre históricos públicos de Binance Vision / OKX con desglose de ventanas Walk-Forward y operaciones simuladas.
- **Workspace Modular (`Workspace`):** Panel personalizable con monitor de precios en vivo (OKX / Coinbase / Kraken) y backtests guardados en tu navegador.
- **Alertas Informativas (`Alertas`):** Reglas evaluadas bajo demanda sobre velas públicas (solo informativas, no señales de inversión).
- **Auditoría de Datos (`Datos`) y Referencia Python (`Python`):** Revisión de huecos UTC, liquidez y acceso al motor de referencia en Python.
- **Bot Termux (`Bot Termux`):** Editor visual de `strategy_config.json`, mezclador de las **13 estrategias de QuantAudit** con **Matriz V5** (5 modos de ensamble), simulador histórico causal de combinaciones con tabla comparativa de sesión, exportación/importación con filtrado de claves secretas y descarga del script `bot_matriz_v5_termux.py`.

---

## 2. Arquitectura y Privacidad (Cero Cuentas, Cero Claves en la Web)

- **Sin cuentas ni base de datos personal:** No se solicitan nombres, correos electrónicos, teléfonos, documentos de identidad ni datos bancarios. No existen cookies de rastreo publicitario.
- **Almacenamiento local aislado (`localStorage`):** Backtests guardados, alertas, Workspace, configuración del bot Termux (sin credenciales), checklist y registro de aceptación legal viven únicamente en el navegador del usuario y pueden borrarse al instante desde el modal *Términos, Riesgos y Privacidad*.
- **Ejecución del bot solo en el dispositivo del usuario:** El bucle 24/7 (`bot_matriz_v5_termux.py`) corre **exclusivamente en Termux (Android)**. Las credenciales (`TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`, `BINANCE_API_KEY`, `BINANCE_SECRET_KEY`) deben residir solo en un archivo `.env` local en Termux y **nunca** en la web ni en `strategy_config.json`.
- **Puente remoto opcional:** Si el usuario introduce un *Bearer Token* temporal para conectarse a su propia URL HTTP/HTTPS en Termux, ese token permanece únicamente en memoria RAM de la pestaña actual, no se persiste ni se envía al servidor de QuantAudit Research.
- **Feeds públicos y límites de uso:** Los datos históricos y en vivo provienen de endpoints públicos (Binance Vision, OKX, Coinbase Exchange, Kraken). El servidor web puede procesar temporalmente la IP en memoria únicamente para *rate limiting* y protección contra abuso.

---

## 3. Requisitos, Instalación y Uso

### Aplicación Web (Node.js + Vite + Express)

```bash
npm install
npm run dev      # Desarrollo en http://localhost:3000
npm run lint     # Verificación de tipos TypeScript
npm run build    # Compilación de producción
```

### Runner Opcional en Termux (Android)

```bash
pkg update -y && pkg upgrade -y
pkg install -y python termux-api tmux nano
pip install --upgrade pip
pip install numpy pandas requests
```

1. Descarga `bot_matriz_v5_termux.py` y `strategy_config.json` desde la pestaña **Bot Termux** de la app web y colócalos en `~/bot_matriz_v5/`.
2. Define tus credenciales únicamente en `~/bot_matriz_v5/.env` (no compartas ese archivo ni lo subas a repositorios públicos).
3. Inicia siempre probando en modo `PAPER_SIGNAL` o `BINANCE_DEMO_TESTNET` antes de considerar cualquier uso avanzado.

---

## 4. Aviso Legal, Riesgos y Cumplimiento Normativo

> **Nota sobre alcance legal:** Ningún archivo `README.md`, descargo de responsabilidad o término de uso sustituye el asesoramiento de un abogado especializado en derecho digital y regulación financiera de tu jurisdicción, ni garantiza inmunidad absoluta frente a reclamaciones. Si planeas comercializar esta plataforma, cobrar suscripciones o promocionar un token públicamente, consulta con asesoría legal profesional antes de lanzarla.

### 4.1. Sin Asesoría Financiera ni Intermediación
QuantAudit Research es exclusivamente software de análisis estadístico e investigación cuantitativa. Nada en la web, sus APIs, informes exportados o scripts constituye asesoría financiera, fiscal o legal, recomendación de compra/venta, gestión de activos ni oferta o intermediación de valores o criptoactivos bajo SEC/CFTC, MiCA/ESMA, CNMV u otras normativas equivalentes.

### 4.2. Desempeño Hipotético y Simulado — Regla CFTC 4.41
> **CFTC RULE 4.41 — HYPOTHETICAL OR SIMULATED PERFORMANCE RESULTS HAVE CERTAIN LIMITATIONS. UNLIKE AN ACTUAL PERFORMANCE RECORD, SIMULATED RESULTS DO NOT REPRESENT ACTUAL TRADING. ALSO, SINCE THE TRADES HAVE NOT BEEN EXECUTED, THE RESULTS MAY HAVE UNDER-OR-OVER COMPENSATED FOR THE IMPACT, IF ANY, OF CERTAIN MARKET FACTORS, SUCH AS LACK OF LIQUIDITY. SIMULATED TRADING PROGRAMS IN GENERAL ARE ALSO SUBJECT TO THE FACT THAT THEY ARE DESIGNED WITH THE BENEFIT OF HINDSIGHT. NO REPRESENTATION IS BEING MADE THAT ANY ACCOUNT WILL OR IS LIKELY TO ACHIEVE PROFIT OR LOSSES SIMILAR TO THOSE SHOWN.**

Todos los backtests, rankings, Walk-Forward, Monte Carlo y simulaciones del mezclador representan resultados hipotéticos sobre datos históricos pasados y no garantizan rendimientos futuros.

### 4.3. Aviso sobre el Token Opcional de Apoyo (Base / `o1.exchange`)
- El enlace opcional *«Apoyar proyecto (Token en Base)»* apunta a una plataforma externa de terceros (`launch.o1.exchange`) que no está operada ni controlada por esta aplicación web.
- Interactuar con dicho token es **totalmente voluntario** y no es necesario para utilizar ninguna función de QuantAudit Research.
- Dicho token **no constituye un valor mobiliario, acción, participación societaria, deuda ni contrato de inversión**; no otorga derechos de voto corporativo, reparto de ingresos, dividendos ni promesas de revalorización o liquidez.
- Los tokens en cadenas públicas conllevan **riesgo extremo de pérdida del 100% del capital**, volatilidad, iliquidez, costes de red y fallos de contratos inteligentes.

### 4.4. Elegibilidad (18+) y Cumplimiento Local
Esta herramienta está dirigida exclusivamente a personas **mayores de 18 años** (o mayoría de edad legal en su jurisdicción). Cada usuario es responsable de cumplir la normativa local aplicable sobre criptoactivos, derivados, software automatizado, impuestos y términos de servicio de los exchanges externos que decida utilizar.

### 4.5. Marcas de Terceros y No Afiliación
`Binance`, `Binance Vision`, `OKX`, `Coinbase`, `Kraken`, `Telegram`, `Termux`, `Base` y `o1.exchange` son marcas comerciales de sus respectivos propietarios. QuantAudit Research es un proyecto independiente y **no está afiliado, patrocinado, certificado ni respaldado** por ninguna de estas entidades.

### 4.6. Limitación de Responsabilidad e Indemnidad
En la máxima medida permitida por la legislación aplicable, los autores y operadores no serán responsables por pérdidas económicas, liquidaciones, interrupciones de APIs de terceros, errores de software o daños indirectos derivados del uso de la web o del script Termux. El usuario asume íntegramente el riesgo de sus decisiones y acepta mantener indemne al operador ante reclamaciones causadas por el uso indebido de la herramienta.

---

## 5. Licencia (MIT — «TAL CUAL» / «AS IS»)

```text
MIT License

Copyright (c) 2026 QuantAudit Research

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
