---
description: "Verificación completa: tests del núcleo, paridad web, claims-lint y prove.mjs. Devuelve PASS/FAIL con comandos y resultados."
agent: senda-truth-gate
---

Ejecuta la verificación del estado actual del repo y devuelve un veredicto honesto.

1. `git status --short` y `git log -1 --oneline`.
2. `node --test packages/senda/tests/*.test.mjs packages/senda/tests/defense/*.test.mjs` (si tarda demasiado, ejecuta primero los tests de los módulos tocados y dilo).
3. `node scripts/claims-lint.mjs`.
4. `node scripts/prove.mjs`.
5. `node packages/senda/scripts/sync-web.mjs` y comprueba `git diff --stat` para detectar divergencias entre `packages/senda/src` y la copia web.

Formato de salida:

```
VEREDICTO: PASS | PASS CON CONDICIONES | FAIL
Comandos ejecutados: <comando → resultado>
Fallos: <test/fichero → motivo>
Sobreafirmaciones: <frase → corrección>
No verificado: <qué no se pudo ejecutar y por qué>
```

No edites código para hacer pasar un test. Si algo falla, repórtalo tal cual. Argumentos opcionales del usuario: `$ARGUMENTS`.
