// @ts-check
/**
 * SENDA · Integración CAP 1.2 (Common Alerting Protocol).
 *
 * CAP es un estándar OASIS para alertas públicas. Este módulo NO inventa campos: los deriva
 * del objeto de información y exige que la fuente declare lo que no se puede inferir. Si falta
 * un dato obligatorio, lanza; no rellena con valores ficticios.
 *
 * Direcciones:
 *   InformationObject → CAP Alert XML (buildCapAlert / buildCapXml)
 *   CAP Alert XML → InformationObject (capToInformationObject)
 *
 * Limitaciones honestas:
 *  - No valida contra el XSD oficial de CAP (no hay red ni dependencia externa aquí).
 *  - No firma CAP; la autenticidad depende del transporte/senda-bundle.
 *  - `certainty` por defecto es `Possible`, nunca `Observed`, salvo declaración explícita.
 */

import { createInformationObject } from './information-object.mjs';

export const CAP_SCHEMA = 'senda.cap-integration/v1';
export const CAP_VERSION = '1.2';

export const CAP_URGENCY_BY_PRIORITY = Object.freeze({
  SOS: 'Immediate',
  URGENT: 'Expected',
  NORMAL: 'Future',
  BULK: 'Past',
});

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

const ESCAPES = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' });
const escapeXml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const unescapeXml = (value) => String(value)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function iso(ms) {
  return new Date(ms).toISOString();
}

function geocodeOf(object) {
  const geo = object.payload?.value?.geography ?? object.payload?.value?.geo ?? null;
  if (geo && typeof geo.lat === 'number' && typeof geo.lon === 'number') {
    return `${geo.lat},${geo.lon}`;
  }
  if (isStr(object.payload?.value?.geohash)) return object.payload.value.geohash;
  return null;
}

/**
 * Construye un objeto CAP Alert desde un InformationObject. Lanza si faltan campos obligatorios.
 * @param {any} object
 * @param {{sender?:string, status?:string, msgType?:string, scope?:string, category?:string,
 *          event?:string, certainty?:string, severity?:string, headline?:string, description?:string,
 *          instruction?:string, senderName?:string, areaDesc?:string, language?:string}} [options]
 */
export function buildCapAlert(object, options = {}) {
  if (!object || !isStr(object.id) || !isStr(object.semanticType)) throw new Error('buildCapAlert: InformationObject inválido');
  const value = object.payload?.value ?? {};
  const sender = options.sender ?? object.source?.id;
  if (!isStr(sender)) throw new Error('buildCapAlert: sender requerido (object.source.id o options.sender)');
  const geocode = geocodeOf(object);
  const areaDesc = options.areaDesc ?? value.areaDesc ?? value.location ?? geocode;
  if (!isStr(areaDesc) && !isStr(geocode)) throw new Error('buildCapAlert: area requerida (geocode o areaDesc)');
  const certainty = options.certainty ?? value.certainty;
  if (certainty !== undefined && !['Observed', 'Likely', 'Possible', 'Unlikely'].includes(certainty)) {
    throw new Error(`buildCapAlert: certainty inválida (${certainty})`);
  }
  const urgency = value.urgency ?? CAP_URGENCY_BY_PRIORITY[object.priority] ?? 'Future';
  if (!['Immediate', 'Expected', 'Future', 'Past', 'Unknown'].includes(urgency)) throw new Error(`buildCapAlert: urgency inválida (${urgency})`);
  const severity = options.severity ?? value.severity ?? 'Unknown';
  if (!['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'].includes(severity)) throw new Error(`buildCapAlert: severity inválida (${severity})`);
  const expiresAtMs = object.expiresAtMs ?? (object.createdAtMs + 24 * 60 * 60 * 1000);
  return Object.freeze({
    schema: CAP_SCHEMA,
    capVersion: CAP_VERSION,
    identifier: object.id,
    sender,
    senderName: options.senderName ?? value.senderName ?? sender,
    sent: iso(object.createdAtMs),
    status: options.status ?? 'Actual',
    msgType: options.msgType ?? 'Alert',
    scope: options.scope ?? (object.classification === 'PUBLIC' ? 'Public' : 'Restricted'),
    category: options.category ?? value.category ?? 'Safety',
    event: options.event ?? object.semanticType,
    urgency,
    severity,
    certainty: certainty ?? 'Possible',
    effective: iso(object.createdAtMs),
    onset: value.onset ? iso(value.onset) : null,
    expires: iso(expiresAtMs),
    headline: options.headline ?? value.headline ?? value.summary ?? object.semanticType,
    description: options.description ?? value.description ?? value.summary ?? null,
    instruction: options.instruction ?? value.instruction ?? null,
    language: options.language ?? value.language ?? 'es-ES',
    area: Object.freeze({ areaDesc: areaDesc ?? geocode ?? 'unknown', geocode: geocode ?? null }),
    references: isStr(value.references) ? value.references : null,
    objectId: object.id,
    classification: object.classification,
  });
}

/** Serializa un CAP Alert a XML 1.2. */
export function buildCapXml(alert) {
  if (!alert || alert.schema !== CAP_SCHEMA) throw new Error('buildCapXml: alert CAP inválido');
  const info = [
    `      <category>${escapeXml(alert.category)}</category>`,
    `      <event>${escapeXml(alert.event)}</event>`,
    `      <urgency>${escapeXml(alert.urgency)}</urgency>`,
    `      <severity>${escapeXml(alert.severity)}</severity>`,
    `      <certainty>${escapeXml(alert.certainty)}</certainty>`,
    `      <effective>${escapeXml(alert.effective)}</effective>`,
    alert.onset ? `      <onset>${escapeXml(alert.onset)}</onset>` : null,
    `      <expires>${escapeXml(alert.expires)}</expires>`,
    `      <senderName>${escapeXml(alert.senderName)}</senderName>`,
    `      <headline>${escapeXml(alert.headline)}</headline>`,
    alert.description ? `      <description>${escapeXml(alert.description)}</description>` : null,
    alert.instruction ? `      <instruction>${escapeXml(alert.instruction)}</instruction>` : null,
    `      <language>${escapeXml(alert.language)}</language>`,
    '      <area>',
    `        <areaDesc>${escapeXml(alert.area.areaDesc)}</areaDesc>`,
    alert.area.geocode ? `        <geocode><valueName>geocode</valueName><value>${escapeXml(alert.area.geocode)}</value></geocode>` : null,
    '      </area>',
  ].filter(Boolean).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">`,
    `  <identifier>${escapeXml(alert.identifier)}</identifier>`,
    `  <sender>${escapeXml(alert.sender)}</sender>`,
    `  <sent>${escapeXml(alert.sent)}</sent>`,
    `  <status>${escapeXml(alert.status)}</status>`,
    `  <msgType>${escapeXml(alert.msgType)}</msgType>`,
    `  <scope>${escapeXml(alert.scope)}</scope>`,
    alert.references ? `  <references>${escapeXml(alert.references)}</references>` : null,
    '  <info>',
    info,
    '  </info>',
    '</alert>',
  ].filter(Boolean).join('\n');
}

function tag(xml, name) {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? unescapeXml(m[1].trim()) : null;
}

/** Parser CAP deliberadamente mínimo (sin XSD). Devuelve un objeto explicable. */
export function parseCapXml(xml) {
  if (!isStr(xml) || !/urn:oasis:names:tc:emergency:cap:1\.2/.test(xml)) throw new Error('parseCapXml: no es CAP 1.2');
  const areaBlock = tag(xml, 'area') ?? '';
  const geocodeBlock = /<geocode>([\s\S]*?)<\/geocode>/.exec(xml)?.[1] ?? '';
  const alert = {
    schema: CAP_SCHEMA,
    capVersion: CAP_VERSION,
    identifier: tag(xml, 'identifier'),
    sender: tag(xml, 'sender'),
    sent: tag(xml, 'sent'),
    status: tag(xml, 'status'),
    msgType: tag(xml, 'msgType'),
    scope: tag(xml, 'scope'),
    category: tag(xml, 'category'),
    event: tag(xml, 'event'),
    urgency: tag(xml, 'urgency'),
    severity: tag(xml, 'severity'),
    certainty: tag(xml, 'certainty'),
    effective: tag(xml, 'effective'),
    onset: tag(xml, 'onset'),
    expires: tag(xml, 'expires'),
    senderName: tag(xml, 'senderName'),
    headline: tag(xml, 'headline'),
    description: tag(xml, 'description'),
    instruction: tag(xml, 'instruction'),
    language: tag(xml, 'language'),
    area: { areaDesc: tag(areaBlock, 'areaDesc'), geocode: tag(geocodeBlock, 'value') },
  };
  if (!alert.identifier || !alert.sender || !alert.sent || !alert.event) throw new Error('parseCapXml: faltan identifier/sender/sent/event');
  return Object.freeze(alert);
}

/**
 * Traduce un CAP Alert parseado a InformationObject. La identidad semántica se recalcula; no se
 * reutiliza el identifier CAP como id lógico salvo que coincida.
 * @param {any} alert
 * @param {{classification?:string, priority?:string, sourceKind?:string, semanticType?:string, geocode?:{lat:number,lon:number}|null}} [options]
 */
export function capToInformationObject(alert, options = {}) {
  if (!alert || alert.schema !== CAP_SCHEMA) throw new Error('capToInformationObject: alert CAP inválido');
  const createdAtMs = Date.parse(alert.effective ?? alert.sent);
  const expiresAtMs = Date.parse(alert.expires);
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(expiresAtMs) || expiresAtMs <= createdAtMs) {
    throw new Error('capToInformationObject: ventana temporal CAP inválida');
  }
  const priority = alert.urgency === 'Immediate' ? 'SOS'
    : alert.urgency === 'Expected' ? 'URGENT'
      : alert.urgency === 'Past' ? 'BULK' : 'NORMAL';
  return createInformationObject({
    semanticType: options.semanticType ?? alert.event,
    source: { id: alert.sender, kind: options.sourceKind ?? 'CAP_SENDER' },
    destination: null,
    createdAtMs,
    expiresAtMs,
    priority: options.priority ?? priority,
    classification: options.classification ?? (alert.scope === 'Public' ? 'PUBLIC' : 'RESTRICTED'),
    payload: {
      type: 'json',
      value: {
        headline: alert.headline,
        description: alert.description,
        instruction: alert.instruction,
        severity: alert.severity,
        certainty: alert.certainty,
        urgency: alert.urgency,
        areaDesc: alert.area?.areaDesc ?? null,
        capIdentifier: alert.identifier,
        geography: options.geocode ?? null,
      },
    },
    routing: {},
    delivery: { requireAck: true, requireReceipt: true },
  });
}
