export { BRAND } from './brand.mjs';
export * from './channels.mjs';
export * from './router.mjs';
export * from './ladder.mjs';
export * from './zones.mjs';
export * from './seismic.mjs';
export * from './envelope.mjs';
export * from './bundle.mjs';
export * from './opportunistic-routing.mjs';
export * from './roles.mjs';
export * from './rubble.mjs';
export * from './through-wall.mjs';
export * from './orbital.mjs';
export * from './feeds.mjs';
export * from './scenarios.mjs';
export * from './beacon.mjs';
export * from './erasure.mjs';
export * from './bearers.mjs';
export * from './satellites.mjs';
export * from './blackout.mjs';
export * from './drone.mjs';
export * from './interop.mjs';
export * from './occupancy.mjs';
export * from './sensor-fabric.mjs';
export * from './vision-layers.mjs';
export * from './rail-watch.mjs';
export * from './wildfire.mjs';
export * from './sdp-compact.mjs';
export * from './rf-census.mjs';
export * from './voice-mesh.mjs';
export * from './platforms.mjs';
export * from './flood-watch.mjs';
export * from './triage.mjs';
export * from './geo-offline.mjs';
export * from './senses.mjs';
export * from './house-sweep.mjs';
export * from './net-reserve.mjs';
export * from './swarm-cache.mjs';
export * from './coverage-memory.mjs';
export * from './road-guard.mjs';
export * from './drive-cases.mjs';
export * from './datex2.mjs';
export * from './cameras.mjs';
export * from './dgt-infra.mjs';
export * from './vehicle-link.mjs';
export * from './fire-watch.mjs';
export * from './atmos3d.mjs';
export * from './fire-field.mjs';
export * from './utm.mjs';
export * from './fire-cases.mjs';
export * from './traffic-fusion.mjs';
export * from './corridor-fabric.mjs';
export * from './sovereign-mesh-kit.mjs';
export * from './scenario-engine.mjs';
export * from './scientific-evaluation.mjs';
export * from './telecom-mathematical-physics.mjs';
export * from './government-resilience-harness.mjs';
export * from './scientific-theorems-physics.mjs';
export * from './vehicle-doppler-gateway.mjs';
export * from './delivery-assurance.mjs';
export * from './exposure.mjs';
export * from './rail-advanced-safety.mjs';
export * from './automotive-multisoftware-link.mjs';
export * from './navigation-multisoftware-hub.mjs';
export * from './zero-overhead-mobile-optimizer.mjs';
export * from './reliability-store.mjs';
export * from './copernicus-ems.mjs';
export * from './copernicus-cdse.mjs';
export * from './nasa-firms.mjs';
export * from './calibration-diagram.mjs';
export * from './source-evidence.mjs';
export * from './area-activation.mjs';
// Defensa y doble uso: aislado en './defense/index.mjs' (importar '@senda/core/defense'), nunca desde aquí.
export * from './vigia.mjs';
export * from './courier.mjs';
export * from './hazard-reports.mjs';
export * from './evidence-contract.mjs';
export * from './routing-canonical.mjs';
export * from './transport-telemetry.mjs';
export * from './causal-evidence-fusion.mjs';
export * from './robust-abstention.mjs';
// Nombres repetidos entre módulos: con `export *` JavaScript los oculta en silencio. Se exponen con nombre propio
// (sin elegir cuál «gana»); tests/index-exports.test.mjs falla si aparece un choque nuevo sin resolver.
export { TEXT_PREFIX as BEARER_TEXT_PREFIX } from './bearers.mjs';
export { TEXT_PREFIX as SDP_TEXT_PREFIX } from './sdp-compact.mjs';
export { ACCESS as SATELLITE_ACCESS } from './satellites.mjs';
export { ACCESS as SENSOR_ACCESS } from './sensor-fabric.mjs';
// EVIDENCE_LR existe en dos módulos (consolidación 2026-11-18): versiones con nombre propio.
export { EVIDENCE_LR as EVIDENCE_LR_AREA } from './area-activation.mjs';
export { EVIDENCE_LR as EVIDENCE_LR_REPORTS } from './hazard-reports.mjs';
export { ACCESS as PLATFORM_ACCESS } from './platforms.mjs';
export { parseFirmsCsv as parseFirmsCsvWildfire } from './wildfire.mjs';
export { parseFirmsCsv as parseFirmsCsvNasa } from './nasa-firms.mjs';
export { satVapHpa as satVapHpaFireWatch } from './fire-watch.mjs';
export { satVapHpa as satVapHpaAtmos } from './atmos3d.mjs';
export * from './stranger-gateway.mjs';
export * from './familiar-chat.mjs';
export * from './smoke-exposure.mjs';
export * from './alert-watch.mjs';
export * from './citizen-report.mjs';
export * from './report-forensics.mjs';
export * from './report-protocol.mjs';
export * from './sync-protocol.mjs';
export * from './data-assimilation.mjs';
export * from './shallow-water-fv.mjs';
export * from './fire-rothermel.mjs';
export * from './rail-physics-etcs.mjs';
export * from './radio-propagation-advanced.mjs';
export * from './uncertainty-uq.mjs';
export * from './emergency-routing-zones.mjs';
export * from './triage-governance.mjs';
export * from './drive-copilot-physics.mjs';
export * from './drive-community-calibration.mjs';
export * from './delivery-state.mjs';
export * from './route-class.mjs';
export * from './cla.mjs';
export * from './epistemic-routing.mjs';
export * from './svbe.mjs';
// HazardNotice v1: se exporta con nombre para no chocar con HAZARD_KINDS de hazard-reports.mjs.
export { createHazardNotice, signHazardNotice, verifyHazardNotice, describeHazardNotice, createSignedStoppedVehicle, hazardDedupeKey, PROVENANCE as HAZARD_PROVENANCE, HAZARD_KINDS as HAZARD_NOTICE_KINDS, MAX_NOTICE_TTL_MS as HAZARD_MAX_NOTICE_TTL_MS } from './hazard-notice.mjs';
export * from './purple-team-propagation.mjs';
export * from './master-tree.mjs';
export * from './adaptive-router.mjs';
export * from './hop-authenticated-bundle.mjs';
export * from './dtn-durable-store.mjs';
export * from './osint-worker-sandbox.mjs';
export * from './device-assist-guard.mjs';

// Tejido universal: modelo de capacidades + pasarelas heterogéneas + planificador multi-segmento.
export * from './capability-model.mjs';
export * from './gateway-fabric.mjs';

// UF-02: evidencia, conectividad, objeto de información, planificador de runtime y ejecutor.
export * from './evidence-model.mjs';
export * from './connectivity-graph.mjs';
export * from './information-object.mjs';
export * from './propagation-planner.mjs';
export * from './propagation-runtime.mjs';


// Convergencia 2026-12-04: contrato de eventos, confianza/evidencia y anomalías cruzadas.
export {
  createEvent,
  validateEvent,
  verifyEventId,
  verifyEventDigest,
  computeEventDigest,
  eventToOperatorView,
  EVENT_SCHEMA,
  EVENT_CLASSES,
  EVENT_STATUSES,
  CLASSIFICATIONS,
  INTEGRITY_ALGORITHMS,
} from './event-fabric.mjs';
export { assessEvent, EVIDENCE_KINDS, CONFIDENCE_LEVELS } from './trust-evidence-engine.mjs';
export {
  anomalyFromVerification,
  createAnomalyEvent,
  correlateSituationalAnomalies,
  ANOMALY_KINDS,
  SEVERITY as ANOMALY_SEVERITY,
} from './anomaly-intelligence.mjs';

// Protocolo binario portado de PR #150 (CBOR determinista, COSE_Sign1, BLAKE2b, SendaBundle v1).
export * as cborDeterministic from './cbor-det.mjs';
export * as coseSign1 from './cose-sign1.mjs';
export * as sendaBundle from './senda-bundle.mjs';
export { blake2b } from './blake2b.mjs';

// UF-03: adaptadores reales, CAP, cola durable, descubrimiento federado, inteligencia e integración.
export * from './cap-message.mjs';
export * from './propagation-adapters.mjs';
export * from './propagation-durable-queue.mjs';
export * from './propagation-discovery.mjs';
export * from './propagation-intelligence.mjs';
export * from './propagation-integration.mjs';

// UF-03.1: contrato de recibo canónico, identidad declarada/verificada y puente DTN↔cola.
export * from './delivery-receipt.mjs';
export * from './identity-claim.mjs';
export * from './propagation-dtn-bridge.mjs';

// UF-04: federación entre dominios y grafo temporal de contactos oportunistas.
export * from './cross-domain-federation.mjs';
export * from './opportunistic-contact-graph.mjs';

// UF-05: invariantes de resiliencia, auditoría de manipulación y laboratorio de propiedades.
export * from './resilience-invariants.mjs';

// UF-06: presupuesto semántico + supervivencia declarada (SRLG) en una sola decisión.
export * from './semantic-survivability-router.mjs';

// UF-07: model checker acotado del protocolo cola durable + recibos (BOUNDED_MODEL_CHECK).
export * from './protocol-model-checker.mjs';

// UF-08: semántica probabilística declarada (pérdida esperada, cota inferior, confianza).
export * from './semantic-risk.mjs';

// UF-09: router oportunista interdominio (federación + contactos + semántica + SRLG).
export * from './interdomain-opportunistic-router.mjs';

// UF-11: atestación múltiple entre dominios sin autoridad central (sin PKI inventada).
export * from './multi-domain-attestation.mjs';
