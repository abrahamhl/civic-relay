# UF-11 · Atestación múltiple sin autoridad central

**Fecha:** 2026-12-05 · **Base:** UF-10 · **Estado:** prototipo ejecutable.

## Idea

`packages/senda/src/multi-domain-attestation.mjs` evalúa si un hecho está corroborado por
suficientes dominios **independientes** según una política explícita. No hay autoridad única:
la confianza es la intersección de atestaciones que superan la política.

```js
evaluateMultiDomainAttestation({
  fact: { id, digest, subjectId, statement },
  attestations: [{ factId, domainId, independentOriginId, attestedAtMs, signerKeyId, signature }],
  policy: { requiredIndependentDomains: 2, minDistinctOrigins: 2,
            requireVerifiedSignature: false, verifier: null },
})
```

## Qué significa cada estado

| Estado | Significado |
|---|---|
| `NO_ATTESTATIONS` | No hay atestaciones. |
| `FACT_MISMATCH` | Hay atestaciones, pero de otro hecho. |
| `INSUFFICIENT` | No hay suficientes orígenes/dominios independientes. |
| `UNVERIFIED_ATTESTATION` | Se exige firma verificable y no hay verificador que la valide. |
| `CONFIRMED` | Se cumple la política declarada. |

`confirmed: true` significa **«la política se cumple»**, no «el hecho es verdad». El resultado
siempre incluye `factualTruth: 'NOT_ESTABLISHED'`. `corroborationLevel` es el número de
atestaciones contadas, no una probabilidad de verdad.

## Independencia y deduplicación

- Atestaciones con el mismo `independentOriginId` cuentan una sola vez (`DUPLICATE_ORIGIN`).
- Atestaciones del mismo `domainId` cuentan una sola vez (`DUPLICATE_DOMAIN`).
- `requireVerifiedSignature` exige que **todas** las atestaciones contadas estén verificadas.
- Un verificador inyectado que rechaza una atestación la excluye (`VERIFIER_REJECTED`).
- Sin verificador inyectado, ninguna atestación se marca verificada: `trustBasis` es
  `UNVERIFIED_ATTESTATION`. No se interpreta una etiqueta `verification: 'VERIFIED'` como prueba.

## Modelo de amenaza

| Amenaza | Efecto | Mitigación actual | Límite |
|---|---|---|---|
| **Sybil** | Un actor declara muchos `domainId`/`originId`. | Deduplicación por origen/dominio declarado. | La independencia no está probada; requiere anclaje de identidad. |
| **Eclipse** | El nodo solo ve atestaciones de un origen. | Política exige `minDistinctOrigins`. | No evita que la red esté particionada. |
| **Colusión** | Varios dominios mienten coordinadamente. | Ninguna criptográfica en este prototipo. | Sin PKI/anclaje no se detecta. |
| **Replay** | Reutilizar atestaciones antiguas. | `attestedAtMs` expuesto en el resultado. | La ventana temporal la debe aplicar la política del llamador. |
| **Firma falsa** | Declarar `signature` sin clave. | `verifier` inyectado obligatorio si se exige firma. | El repo no incluye PKI. |

## Comparación con alternativas

| Enfoque | Qué aporta | Qué no aporta |
|---|---|---|
| Autoridad central | Decisión única | Punto único de fallo/confianza |
| PKI institucional | Identidad y firmas verificables | No incluida en este repo; decisión del owner |
| Consenso bizantino | Acuerdo tolerante a fallos | Coste/gobernanza; no resuelve identidad |
| Este prototipo | Política de corroboración múltiple explícita | Independencia real, PKI y verdad factual |

## Pruebas y evidencia

- `packages/senda/tests/multi-domain-attestation.test.mjs` (10): 0, 1, 2 independientes, mismo
  origen/dominio, firma sin verificador, verificador inyectado, hechos distintos, política.
- `node packages/senda/scripts/verify-uf11.mjs` →
  `evidence/universal-runtime/uf11-multi-domain-attestation-2026-12-05.json`.
- Base: `DECLARED_ATTESTATION_POLICY`.

## Límites

- **No hay criptografía nueva.** Las firmas son opacas; la verificación solo existe si el llamador
  inyecta un verificador real.
- La independencia es declarada; un ataque Sybil no se resuelve sin identidad anclada.
- La corroboración no es verdad factual ni certificación institucional.
- No hay ventana de frescura/anti-replay aplicada por el módulo; la política del llamador debe
  validar `attestedAtMs`.
