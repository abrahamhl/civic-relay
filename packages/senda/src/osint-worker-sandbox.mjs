// @ts-check
/**
 * SENDA · Aislamiento Real en Worker para Ingesta OSINT No Confiable (`osint-worker-sandbox.mjs`)
 *
 * Corrige el defecto P1-01 detectado en la auditoría de la PR #150 (`osint-sandbox.mjs`):
 * ejecutar `parse(text)` en el mismo hilo de eventos permite que un bucle infinito o una expresión
 * regular catastrófica (ReDoS) en un feed externo congele por completo el nodo de emergencias.
 *
 * Garantías verificables:
 *  1. Ejecución fuera del hilo principal mediante `node:worker_threads` (`process.getBuiltinModule`,
 *     cero dependencias npm externas y compatible con carga ESM del índice en navegador).
 *  2. Terminación forzosa (`worker.terminate()`) al vencer `timeoutMs`, liberando el hilo principal
 *     en milisegundos incluso frente a `while (true) {}` o backtracking exponencial.
 *  3. Cero secretos o claves en el worker (`env: {}`, sin acceso al llavero ni al almacén DTN) y
 *     límites estrictos de memoria V8 (`resourceLimits`).
 *  4. Cuota dura de entrada (`maxBytes`), cuota de salida (`maxSignals`), saneado contra contaminación
 *     de prototipos y etiquetado inmutable (`Object.freeze`) con `basis: 'OSINT_NO_VERIFICADO'` y
 *     `canTriggerCriticalAction: false`.
 */

const enc = new TextEncoder();

export const OSINT_BASIS_TAG = 'OSINT_NO_VERIFICADO';

/**
 * Parser lineal determinista integrado (sin expresiones regulares con backtracking) para GeoJSON
 * de alertas o líneas estructuradas `LAT,LON|TIPO|RESUMEN`. Se ejecuta dentro del Worker aislado.
 */
export const BUILTIN_SAFE_OSINT_PARSER_SOURCE = `
(rawText, maxSignals) => {
  const trimmed = String(rawText).trim();
  if (!trimmed) return [];
  const out = [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const items = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.features)
        ? parsed.features
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [];
    for (let i = 0; i < items.length && out.length < maxSignals; i++) {
      const it = items[i];
      const coords = it?.geometry?.coordinates;
      const lon = Number(Array.isArray(coords) ? coords[0] : it?.lon);
      const lat = Number(Array.isArray(coords) ? coords[1] : it?.lat);
      const kind = String(it?.properties?.kind ?? it?.kind ?? 'UNKNOWN').slice(0, 48);
      const summary = String(it?.properties?.summary ?? it?.summary ?? '').slice(0, 280);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        out.push({ kind, lat, lon, summary });
      }
    }
    return out;
  }
  const lines = trimmed.split('\\n');
  for (let i = 0; i < lines.length && out.length < maxSignals; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('|');
    if (parts.length < 2) continue;
    const [coordPart, kindPart, summaryPart = ''] = parts;
    const [latStr, lonStr] = coordPart.split(',');
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      out.push({
        kind: String(kindPart || 'UNKNOWN').trim().slice(0, 48),
        lat,
        lon,
        summary: String(summaryPart).trim().slice(0, 280),
      });
    }
  }
  return out;
}
`;

const WORKER_BOOTSTRAP_CODE = `'use strict';
const { parentPort, workerData } = require('node:worker_threads');

(async () => {
  try {
    const runner = new Function(
      'rawText',
      'maxSignals',
      'require',
      'process',
      'module',
      '"use strict"; const fn = (' + workerData.parserSource + '); if (typeof fn !== "function") { return { __invalidFn: true }; } return fn(rawText, maxSignals);'
    );
    const blockedRequire = () => { throw new Error('OSINT_WORKER_MODULE_LOAD_DENIED'); };
    const rawResult = await runner(workerData.rawText, workerData.maxSignals, blockedRequire, undefined, undefined);
    if (rawResult && rawResult.__invalidFn) {
      parentPort.postMessage({ ok: false, reason: 'INVALID_PARSER_FUNCTION' });
      return;
    }
    if (!Array.isArray(rawResult)) {
      parentPort.postMessage({ ok: false, reason: 'PARSER_OUTPUT_NOT_ARRAY' });
      return;
    }
    parentPort.postMessage({ ok: true, items: rawResult.slice(0, workerData.maxSignals) });
  } catch (err) {
    parentPort.postMessage({
      ok: false,
      reason: 'PARSER_RUNTIME_ERROR',
      detail: String(err && err.message ? err.message : err).slice(0, 200),
    });
  }
})();
`;

/**
 * Sanea y congela cada señal devuelta por el worker, eliminando cualquier propiedad peligrosa
 * y sellando invariablemente `basis: 'OSINT_NO_VERIFICADO'` y `canTriggerCriticalAction: false`.
 *
 * @param {any[]} rawItems
 * @param {number} maxSignals
 * @param {string} feedId
 */
function sanitizeAndFreezeSignals(rawItems, maxSignals, feedId) {
  const clean = [];
  for (let i = 0; i < rawItems.length && clean.length < maxSignals; i++) {
    const item = rawItems[i];
    if (!item || typeof item !== 'object') continue;
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      continue;
    }
    const kind = String(item.kind ?? 'UNKNOWN').replace(/[^\w:-]/g, '_').slice(0, 48) || 'UNKNOWN';
    const summary = String(item.summary ?? '').slice(0, 280);
    const signal = Object.freeze({
      feedId: String(feedId).slice(0, 64),
      kind,
      lat,
      lon,
      summary,
      basis: OSINT_BASIS_TAG,
      sourceTrust: 'UNVERIFIED_EXTERNAL',
      canTriggerCriticalAction: false,
    });
    clean.push(signal);
  }
  return Object.freeze(clean);
}

/**
 * Ejecuta el parseo de un payload OSINT externo dentro de un `Worker` aislado con timeout duro.
 *
 * @param {{
 *   rawInput: string | Uint8Array,
 *   feedId?: string,
 *   parserSource?: string,
 *   timeoutMs?: number,
 *   maxBytes?: number,
 *   maxSignals?: number,
 *   maxOldGenerationSizeMb?: number
 * }} opts
 */
export async function runIsolatedOsintWorkerIngest(opts) {
  const maxBytes = opts?.maxBytes ?? 65536;
  const maxSignals = opts?.maxSignals ?? 64;
  const timeoutMs = opts?.timeoutMs ?? 150;
  const feedId = opts?.feedId ?? 'external-osint';

  if (!Number.isSafeInteger(maxBytes) || maxBytes < 64 || maxBytes > 1024 * 1024) {
    throw new RangeError('maxBytes fuera de rango (64..1048576)');
  }
  if (!Number.isSafeInteger(maxSignals) || maxSignals < 1 || maxSignals > 512) {
    throw new RangeError('maxSignals fuera de rango (1..512)');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 10 || timeoutMs > 5000) {
    throw new RangeError('timeoutMs fuera de rango (10..5000)');
  }

  let rawBytes;
  let rawText;
  if (typeof opts?.rawInput === 'string') {
    rawBytes = enc.encode(opts.rawInput);
    rawText = opts.rawInput;
  } else if (opts?.rawInput instanceof Uint8Array) {
    rawBytes = opts.rawInput;
    rawText = new TextDecoder('utf-8', { fatal: false }).decode(opts.rawInput);
  } else {
    return Object.freeze({ ok: false, reason: 'INVALID_INPUT_TYPE', signals: Object.freeze([]) });
  }

  if (rawBytes.byteLength > maxBytes) {
    return Object.freeze({
      ok: false,
      reason: 'PAYLOAD_TOO_LARGE',
      byteLength: rawBytes.byteLength,
      maxBytes,
      signals: Object.freeze([]),
    });
  }

  const wt = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:worker_threads');
  if (!wt?.Worker) {
    return Object.freeze({
      ok: false,
      reason: 'WORKER_ISOLATION_UNAVAILABLE',
      signals: Object.freeze([]),
    });
  }

  const parserSource = opts?.parserSource ?? BUILTIN_SAFE_OSINT_PARSER_SOURCE;
  const startedAtMs = Date.now();

  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    const worker = new wt.Worker(WORKER_BOOTSTRAP_CODE, {
      eval: true,
      env: {},
      workerData: { rawText, maxSignals, parserSource },
      resourceLimits: {
        maxOldGenerationSizeMb: opts?.maxOldGenerationSizeMb ?? 32,
        maxYoungGenerationSizeMb: 8,
        codeRangeSizeMb: 16,
      },
    });

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Object.freeze({ ...payload, elapsedMs: Date.now() - startedAtMs }));
    };

    const timer = setTimeout(() => {
      timedOut = true;
      void worker.terminate().finally(() => {
        finish({
          ok: false,
          reason: 'WORKER_TIMEOUT_TERMINATED',
          terminated: true,
          signals: Object.freeze([]),
        });
      });
    }, timeoutMs);

    worker.once('message', (msg) => {
      timedOut = true;
      void worker.terminate().finally(() => {
        if (!msg || msg.ok !== true) {
          finish({
            ok: false,
            reason: msg?.reason ?? 'WORKER_REJECTED',
            detail: msg?.detail ?? null,
            signals: Object.freeze([]),
          });
          return;
        }
        const signals = sanitizeAndFreezeSignals(msg.items, maxSignals, feedId);
        finish({
          ok: true,
          isolationMode: 'NODE_WORKER_THREAD',
          basis: OSINT_BASIS_TAG,
          signals,
        });
      });
    });

    worker.once('error', (err) => {
      timedOut = true;
      void worker.terminate().finally(() => {
        finish({
          ok: false,
          reason: 'WORKER_ERROR_TERMINATED',
          detail: String(err?.message ?? err).slice(0, 200),
          signals: Object.freeze([]),
        });
      });
    });

    worker.once('exit', (code) => {
      if (!settled && !timedOut && code !== 0) {
        finish({
          ok: false,
          reason: 'WORKER_ABNORMAL_EXIT',
          exitCode: code,
          signals: Object.freeze([]),
        });
      }
    });
  });
}
