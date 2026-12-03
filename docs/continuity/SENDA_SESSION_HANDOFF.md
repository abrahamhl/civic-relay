# SENDA · handoff (2026-12-03T21:41Z · `master` `2eef1e2` · cierre #151–#157)

## Estado
- **master:** `2eef1e2` (merge #157, evidencia `proof-2026-12-03.json`).
- **Fusionadas:** #151 `c8ffc8d` · #154 `0744cce` · #152 `4c71303` · #155 `352d1fb` · #156 `e74cbd4` · #153 `e4a7da3` · #157 `2eef1e2`.
- **Borrador:** #150 Device Assist (`4137a2e`), revisado pero **NO fusionado**.

## Hecho y probado (unitario/local; CI en verde)
- **#154:** Meshtastic GATT fail-closed; `verifyLedger` con `expectedHeadHash`/`minRecords`; 31 core + 14 PCI.
- **#152 ADAPT-01:** dominios correlacionados, puerta epistémica, batería/coste y **oráculo independiente** por enumeración + óptimo bruto.
- **#155 Árbol Maestro C01–C10:** 10/10 pruebas, controles negativos; `/senda/arbol`.
- **#156 Purple remediado:** PT01 sin garantía 1/K por Fano; PT02 sin e-proceso de Ville ni garantía de falsas alarmas; PT03 HMAC-SHA-256 del fragmento completo + ataque de cola >16 B; PT04 contactos con ACK/ventana sin inyección directa; PT05 Hedge/MW comparado con LP independiente. `/senda/purple` y `/senda/arbol` simultáneos.
- **#153:** dossier/auditoría con SHAs reales y separación implementado/probado/simulado/hardware/independiente/institucional; SendaBundle/SN2 marcados como borrador #150.
- **#150 Device Assist:** revisado; se hizo efectivo `DEVICE_ASSIST_PUBLIC_ENABLED=false` (sin `simulation:true` → `PUBLIC_DEVICE_ASSIST_DISABLED`). Pendiente de PKI, DPO y auditoría externa.

## Verificación ejecutada (Node 22.23.5)
- `pnpm install --frozen-lockfile` ✅ · `pnpm build` ✅ · `pnpm type-check` ✅ · `pnpm test` ✅.
- Núcleo **1623 tests, 1621 pass, 0 fail, 2 skip**; adversarial **34/34**; web 198/198; relay 22/22; PCI 14/14; command-center 59/59; senda-live 154/154; core 31/31; API 8/8.
- `prove.mjs` **21/21**; `claims-lint` **PASS**.

## Pendiente real
1. **Campo:** 0 ensayos RF/Android reales, 0 batería medida, 0 cámara anecoica.
2. **#150:** falta ancla PKI institucional, replay persistente, anclaje externo del ledger, DPO/auditoría independiente y resolver conflictos con master.
3. Sin certificación CE/RED/ENS, sin convenio 112/DGT, sin validación humana independiente.
4. RIESGOS DE LA RAMA #150: `SendaBundle` deja `hop_count`/TTL sin firmar; `dtn-state` es memoria; `osint-sandbox` no aísla en Worker.

## Regla
`CLAUDE.md`: nada inventado; simulación rotulada; sin fuente → `null`/«no medido»; `prove.mjs` y `claims-lint` antes de publicar.
