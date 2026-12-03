// @ts-check
/**
 * SENDA · Caja de arena OSINT de solo lectura (Especificación Maestra, osint_sandbox / AUD-06).
 *
 * Garantías que da ESTE módulo (y que prueba AUD-06):
 *   - Nunca lanza: un fallo de red, de formato o del analizador vuelve como {ok:false, reason}.
 *   - Lo que devuelve son datos planos CONGELADOS (Object.freeze profundo), marcados
 *     basis:'OSINT_NO_VERIFICADO' y sin bytes: no hay forma de convertirlos en un SendaBundle sin una clave
 *     de firma, y la caja no recibe ninguna (la API de dtn-state.mjs solo acepta bytes firmados).
 *   - Límite de tamaño de entrada y de número de señales (límites de recursos, configurables).
 * Lo que NO da todavía (declarado): aislamiento de proceso. Corre en el mismo hilo; un analizador con un bucle
 * infinito bloquearía. El aislamiento real es un Web Worker (navegador) o worker_threads (Node) con mensajes
 * clonados; pendiente.
 */
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const plain = (v, depth = 0) => {
  if (depth > 8) return null;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
  if (typeof v === 'object' && !(v instanceof Uint8Array) && !ArrayBuffer.isView(v)) {
    const o = {}; for (const [k, x] of Object.entries(v)) if (typeof x !== 'function') o[k] = plain(x, depth + 1); return o;
  }
  return null;
};

/**
 * @param {{fetchText:()=>Promise<string>, parse:(text:string)=>any[], maxBytes:number, maxSignals:number}} o
 */
export function createOsintSandbox({ fetchText, parse, maxBytes, maxSignals }) {
  if (!(Number.isInteger(maxBytes) && maxBytes > 0 && Number.isInteger(maxSignals) && maxSignals > 0)) throw new RangeError('maxBytes y maxSignals obligatorios');
  return {
    async refresh() {
      let text;
      try { text = await fetchText(); } catch { return deepFreeze({ ok: false, reason: 'RED_NO_DISPONIBLE', basis: 'OSINT_NO_VERIFICADO' }); }
      if (typeof text !== 'string') return deepFreeze({ ok: false, reason: 'NO_ES_TEXTO', basis: 'OSINT_NO_VERIFICADO' });
      if (text.length > maxBytes) return deepFreeze({ ok: false, reason: 'DEMASIADO_GRANDE', basis: 'OSINT_NO_VERIFICADO' });
      let out;
      try { out = parse(text); } catch { return deepFreeze({ ok: false, reason: 'ANALIZADOR_FALLO', basis: 'OSINT_NO_VERIFICADO' }); }
      if (!Array.isArray(out)) return deepFreeze({ ok: false, reason: 'SALIDA_NO_ES_LISTA', basis: 'OSINT_NO_VERIFICADO' });
      const signals = out.slice(0, maxSignals).map((s) => ({ ...plain(s), basis: 'OSINT_NO_VERIFICADO' }));
      return deepFreeze({ ok: true, signals, truncated: out.length > maxSignals, basis: 'OSINT_NO_VERIFICADO' });
    },
  };
}
