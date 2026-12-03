// @ts-check
/**
 * SENDA · Lector CAP 1.2 SEGURO (sin XXE) y conversión a CapCanonicalPayload.
 *
 * No usa ningún parser XML del sistema: así no hay DTD, entidades externas ni expansión recursiva posibles.
 * Rechaza de entrada: DOCTYPE, ENTITY, instrucciones de proceso salvo la declaración <?xml?>, entidades con
 * nombre distintas de las 5 predefinidas, etiquetas mal anidadas, texto fuera de la raíz y documentos que
 * superen `maxBytes` o `maxDepth` (límites de recursos del lector, configurables).
 * Espacio de nombres exigido en la raíz: urn:oasis:names:tc:emergency:cap:1.2 (OASIS CAP 1.2; el texto de la
 * norma no se ha releído en esta sesión: los nombres de elementos y valores son los que ya usaba
 * alert-watch.mjs).
 *
 * Valores que el CDDL de la especificación NO puede representar y que, por tanto, se rechazan con motivo
 * explícito (no se inventa una equivalencia): severity/urgency/certainty «Unknown» y certainty «Very Likely».
 * Varios <info> (idiomas) deben coincidir en severity/urgency/certainty; si no, CAP_INFO_INCONSISTENT.
 * area_geohash: hoy lleva los <geocode> como «valueName=value». Los <polygon>/<circle> NO se cuantifican
 * todavía (pendiente: la especificación no fija precisión ni algoritmo).
 */
import { CAP_MSG_TYPE, CAP_SEVERITY, CAP_URGENCY, CAP_CERTAINTY } from './senda-bundle.mjs';

export const CAP12_NS = 'urn:oasis:names:tc:emergency:cap:1.2';
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

class XmlError extends Error { constructor(code) { super(code); this.code = code; } }

function unescape(t) {
  return t.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z]+);|&/g, (m, g) => {
    if (!g) throw new XmlError('XML_BARE_AMP');
    if (g[0] === '#') {
      const cp = g[1] === 'x' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw new XmlError('XML_BAD_CHARREF');
      return String.fromCodePoint(cp);
    }
    if (!(g in ENT)) throw new XmlError('XML_ENTITY_FORBIDDEN');
    return ENT[g];
  });
}

/** Árbol mínimo: {name, ns, attrs, children[], text}. */
export function parseXmlSafe(xml, { maxBytes = 65536, maxDepth = 12 } = {}) {
  if (typeof xml !== 'string') throw new XmlError('XML_NOT_STRING');
  if (new TextEncoder().encode(xml).length > maxBytes) throw new XmlError('XML_TOO_LARGE');
  if (/<!DOCTYPE|<!ENTITY|<!ATTLIST|<!ELEMENT/i.test(xml)) throw new XmlError('XML_DTD_FORBIDDEN');
  let i = 0; const stack = []; let root = null;
  const nsStack = [{}];
  const skipWs = () => { while (i < xml.length && /\s/.test(xml[i])) i++; };
  if (xml.charCodeAt(0) === 0xfeff) i = 1;
  skipWs();
  if (xml.startsWith('<?xml', i)) { const e = xml.indexOf('?>', i); if (e < 0) throw new XmlError('XML_DECL'); i = e + 2; }
  while (i < xml.length) {
    const lt = xml.indexOf('<', i);
    const text = xml.slice(i, lt < 0 ? xml.length : lt);
    if (text.trim()) { if (!stack.length) throw new XmlError('XML_TEXT_OUTSIDE_ROOT'); stack[stack.length - 1].text += unescape(text); }
    if (lt < 0) break;
    i = lt;
    if (xml.startsWith('<!--', i)) { const e = xml.indexOf('-->', i + 4); if (e < 0) throw new XmlError('XML_COMMENT'); i = e + 3; continue; }
    if (xml.startsWith('<![CDATA[', i)) {
      if (!stack.length) throw new XmlError('XML_TEXT_OUTSIDE_ROOT');
      const e = xml.indexOf(']]>', i); if (e < 0) throw new XmlError('XML_CDATA'); stack[stack.length - 1].text += xml.slice(i + 9, e); i = e + 3; continue;
    }
    if (xml.startsWith('<?', i) || xml.startsWith('<!', i)) throw new XmlError('XML_PI_FORBIDDEN');
    const gt = xml.indexOf('>', i); if (gt < 0) throw new XmlError('XML_UNCLOSED_TAG');
    const raw = xml.slice(i + 1, gt); i = gt + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim(), top = stack.pop(); nsStack.pop();
      if (!top || top.qname !== name) throw new XmlError('XML_MISMATCH');
      continue;
    }
    const selfClose = raw.endsWith('/');
    const body = selfClose ? raw.slice(0, -1) : raw;
    const m = /^([A-Za-z_][\w.\-]*(?::[A-Za-z_][\w.\-]*)?)([\s\S]*)$/.exec(body);
    if (!m) throw new XmlError('XML_BAD_TAG');
    const attrs = {}; const ar = /\s+([A-Za-z_][\w.\-:]*)\s*=\s*("([^"]*)"|'([^']*)')/g; let a, consumed = 0;
    while ((a = ar.exec(m[2]))) { if (a[1] in attrs) throw new XmlError('XML_DUP_ATTR'); attrs[a[1]] = unescape(a[3] ?? a[4]); consumed += a[0].length; }
    if (m[2].replace(/\s+$/, '').length !== consumed) throw new XmlError('XML_BAD_ATTR');
    const ns = { ...nsStack[nsStack.length - 1] };
    for (const [k, v] of Object.entries(attrs)) { if (k === 'xmlns') ns[''] = v; else if (k.startsWith('xmlns:')) ns[k.slice(6)] = v; }
    const [pfx, local] = m[1].includes(':') ? m[1].split(':') : ['', m[1]];
    const el = { qname: m[1], name: local, ns: ns[pfx] ?? null, attrs, children: [], text: '' };
    if (stack.length) stack[stack.length - 1].children.push(el);
    else { if (root) throw new XmlError('XML_MULTIPLE_ROOTS'); root = el; }
    if (!selfClose) { if (stack.length + 1 > maxDepth) throw new XmlError('XML_TOO_DEEP'); stack.push(el); nsStack.push(ns); }
  }
  if (stack.length || !root) throw new XmlError('XML_UNBALANCED');
  return root;
}

const kids = (el, n) => el.children.filter((c) => c.name === n && c.ns === CAP12_NS);
const one = (el, n) => { const k = kids(el, n); return k.length ? k[0].text.trim() : null; };

/**
 * @param {string} xml
 * @returns {{ok:true, value:any}|{ok:false, reason:string}}
 */
export function readCap(xml, limits) {
  let root;
  try { root = parseXmlSafe(xml, limits); } catch (e) { return { ok: false, reason: e instanceof XmlError ? e.code : 'XML_ERROR' }; }
  if (root.name !== 'alert' || root.ns !== CAP12_NS) return { ok: false, reason: 'CAP_NOT_1_2' };
  const msgId = one(root, 'identifier'), senderUri = one(root, 'sender'), mt = one(root, 'msgType');
  if (!msgId || !senderUri) return { ok: false, reason: 'CAP_ID' };
  if (!(mt in CAP_MSG_TYPE)) return { ok: false, reason: 'CAP_MSGTYPE' };
  // CAP 1.2 <references>: lista separada por espacios de «sender,identifier,sent»
  const refsRaw = one(root, 'references');
  const references = refsRaw ? refsRaw.split(/\s+/).map((t) => t.split(',')) : [];
  if (references.some((r) => r.length !== 3 || !r[1])) return { ok: false, reason: 'CAP_REFERENCES_FORMAT' };
  const infos = kids(root, 'info');
  if (!infos.length && mt !== 'Ack' && mt !== 'Error' && mt !== 'Cancel') return { ok: false, reason: 'CAP_NO_INFO' };
  const triple = infos.map((inf) => [one(inf, 'severity'), one(inf, 'urgency'), one(inf, 'certainty')]);
  if (triple.some((t) => t.join() !== triple[0].join())) return { ok: false, reason: 'CAP_INFO_INCONSISTENT' };
  const [sev, urg, cer] = triple[0] ?? [null, null, null];
  const map = (tbl, v, field) => { if (v == null) return null; if (!(v in tbl)) throw new XmlError(`CAP_${field}_NOT_REPRESENTABLE:${v}`); return tbl[v]; };
  let severity, urgency, certainty;
  try { severity = map(CAP_SEVERITY, sev, 'SEVERITY'); urgency = map(CAP_URGENCY, urg, 'URGENCY'); certainty = map(CAP_CERTAINTY, cer, 'CERTAINTY'); } catch (e) { return { ok: false, reason: e.message }; }
  if (severity == null || urgency == null || certainty == null) return { ok: false, reason: 'CAP_INFO_MISSING_FOR_CANONICAL' };
  const areaGeohash = [];
  for (const inf of infos) for (const ar of kids(inf, 'area')) for (const g of kids(ar, 'geocode')) areaGeohash.push(`${one(g, 'valueName')}=${one(g, 'value')}`);
  return { ok: true, value: { msgId, senderUri, msgType: CAP_MSG_TYPE[mt], references: references.map((r) => r[1]), referenceSenders: references.map((r) => r[0]), severity, urgency, certainty, areaGeohash } };
}

/**
 * CapCanonicalPayload a partir del XML. `compress` es obligatorio (la especificación pide Zstd de nivel fijo y
 * no dice cuál; en Node: zlib.zstdCompressSync; en navegador no hay Zstd nativo verificado).
 */
/** @param {string} xml @param {{compress?: (b: Uint8Array) => Uint8Array, limits?: {maxBytes?: number, maxDepth?: number}}} [o] */
export async function capToCanonical(xml, { compress, limits } = {}) {
  if (typeof compress !== 'function') throw new RangeError('compress obligatorio (Zstd con nivel fijo, lo elige quien despliega)');
  const r = readCap(xml, limits); if (!r.ok) return r;
  const bytes = new TextEncoder().encode(xml);
  const capSha256 = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  const { referenceSenders, ...rest } = r.value;
  if (referenceSenders.some((s) => s !== rest.senderUri)) return { ok: false, reason: 'CAP_REFERENCE_OTHER_SENDER' };
  return { ok: true, value: { ...rest, capXmlZstd: new Uint8Array(compress(bytes)), capSha256 } };
}
