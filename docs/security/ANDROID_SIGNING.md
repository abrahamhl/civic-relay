# Firma del APK de SENDA · estado y procedimiento

**Estado a 2026-11-30:** los APK publicados en la Release `senda-android-latest` son
**compilaciones de pruebas de campo** firmadas con `senda-test.keystore`. Esa clave está
versionada y su contraseña es pública (`senda-test`). **No sirve para distribución
comercial**: cualquiera podría firmar un APK con el mismo `applicationId` y la misma clave
e instalarlo como actualización.

La app muestra un aviso rojo permanente en las compilaciones `debug`:
`COMPILACIÓN DE PRUEBAS · firma de campo no apta para distribución`.

## Lo que ya está implementado en el repositorio

- `apps/senda-android/app/build.gradle.kts` lee la firma de publicación de variables de
  entorno, nunca del repositorio:
  - `SENDA_UPLOAD_KEYSTORE` (ruta al `.jks`)
  - `SENDA_UPLOAD_KEYSTORE_PASSWORD`
  - `SENDA_UPLOAD_KEY_ALIAS`
  - `SENDA_UPLOAD_KEY_PASSWORD`
  - `SENDA_VERSION_CODE` y `SENDA_VERSION_NAME` para versionado automático.
- Si faltan esos secretos, el build `release` queda **sin firmar**; no se usa la clave de
  pruebas para un artefacto de producción.
- `debug` sigue usando `senda-test.keystore` solo para instalar encima en pruebas de campo.

## Lo que falta (requiere al fundador)

1. Crear una clave de publicación nueva y guardarla fuera del repositorio.
2. Añadirla como secretos de GitHub Actions (`SENDA_UPLOAD_KEYSTORE_B64` o ruta montada,
   `SENDA_UPLOAD_KEYSTORE_PASSWORD`, `SENDA_UPLOAD_KEY_ALIAS`, `SENDA_UPLOAD_KEY_PASSWORD`).
3. Cambiar el workflow `senda-android-release.yml` para compilar `Release` cuando existan
   los secretos y publicar la huella SHA-256 del certificado en la Release.
4. Avisar a quien instaló el APK de pruebas de que la clave cambiará: al rotar la clave,
   Android no permite actualizar encima y hay que desinstalar/reinstalar.

## Criterio de aceptación

```bash
apksigner verify --print-certs app-release.apk
```

La huella SHA-256 debe coincidir con la documentada aquí y **no** ser la de
`senda-test.keystore`. Mientras eso no ocurra, cualquier afirmación de «APK de producción»
es falsa y la Release debe seguir rotulada como pruebas.
