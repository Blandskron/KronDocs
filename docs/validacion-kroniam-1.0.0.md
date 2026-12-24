# Validación de KronIAM 1.0.0 en KronDocs

> Evidencia histórica, anterior a la retirada de Auth. Describe el proyecto en `90ab8e5`. El funcionamiento vigente está en [Identidad y acceso](identidad.md).

22 de diciembre de 2026 · [Plan de migración](https://github.com/Blandskron/KronDocs/blob/90ab8e5/docs/roadmaps/kroniam/README.md) · [Contrato de la versión](https://github.com/Blandskron/KronIAM/blob/v1.0.0/docs/guias/contrato.md) · [Importación](https://github.com/Blandskron/KronIAM/blob/v1.0.0/docs/guias/importar.md)

**Decisión**. Mantener `AUTH_PROVIDER=legacy` y `VITE_AUTH_PROVIDER=legacy`. La validación de identidad permite continuar las pruebas aisladas. El corte general y la eliminación de Auth siguen bloqueados. La implementación evaluada quedó recogida en `63ec5a8` a partir de `48cc7ea`.

## Entorno y límites

Imagen oficial `blandskron/kroniam:1.0.0@sha256:ed891092c202f29339f5c445661fee2bd3cf5195a5e9b549771a83d5cca75c7e`. Se comprobó el digest con pull e inspect y se arrancó una instalación independiente en loopback, contenedor `kdki100phase`, volumen nuevo `kdki100phase_data` en /data, almacenamiento predeterminado de la imagen y emisor `http://127.0.0.1:18085`. Se reservó otro PostgreSQL con almacenamiento temporal para consultas de KronDocs. Las pruebas no utilizaron volúmenes anteriores de bd-final-check ni copiaron una base IAM.

Se usaron Chromium, Playwright, la SPA compilada servida en 127.0.0.1:3000 y las funciones OIDC de KronDocs desde Node. La audiencia canónica fue `http://localhost:3000`, distinta del origen de uno de los retornos. Las verificaciones con respuestas simuladas y tablas temporales se indican por separado. El informe conserva resultados agregados sin credenciales ni datos de sesión.

## Resultados con la imagen oficial

| Prueba | Estado | Evidencia y alcance |
| --- | --- | --- |
| Instalación y registro | Pasa | Antes del alta, discovery indicó instalación pendiente. Alta mediante setup-code y /setup/, entrada en consola, registro y repetición de [manifest](../docker/kroniam/krondocs-application.toml) con dos clientes y tres roles. Discovery publicó el issuer esperado. |
| Entrar con Authorization Code y PKCE S256 | Pasa | La SPA obtuvo discovery, token y JWKS con HTTP 200. Tras validar RS256, iss, aud, exp y nonce llegó a /documents. Las API de documentos, perfil y chat estaban fuera de este ensayo. |
| Negar consentimiento | Pasa | Se retiró el permiso en la cuenta y se canceló la siguiente autorización. El retorno contenía access_denied, state e iss. El helper rechazó la respuesta sin canjear el código. |
| Renovar | Pasa | El cliente Node usó el helper de KronDocs contra el token endpoint real. Cambió el refresh y la introspección autenticada devolvió HTTP 200, active=true y la misma organización antes y después. |
| Segundo factor | Pasa | Se activó TOTP en una cuenta sintética con un código válido. El ID Token verificado informó acr 2 y amr con pwd, otp y mfa. No se probó la exigencia de MFA por política en todas las organizaciones. |
| Suspender con caché caliente | Pasa | El administrador suspendió a un segundo usuario. La introspección directa devolvió solo active=false. DocsAccess consultó cada segundo y respondió 401 a los **30 040 ms** desde el inicio de la suspensión, dentro de 60 s. Una ejecución y un proceso, sin extrapolar a otros nodos. |
| Salir | Pasa | La SPA abrió el end_session_endpoint descubierto con client_id y retorno registrado. Tras confirmar, volvió a /login sin blandskron.auth. La siguiente autorización en el ensayo del cliente exigió login. |
| KronIAM detenido | Pasa | Se confirmó sesión local presente, se detuvo el contenedor y se accionó la salida. La SPA volvió a /login y eliminó la entrada local. DocsAccess devolvió 503 ante una verificación nueva sin caché. No acredita cierre remoto durante una caída. |
| Importación y conciliación en seco | Pasa | Con dos empresas, dos personas, una suspendida, tres membresías y una identidad externa sintética se generó JSONL. import-users con --dry-run y la ejecución real terminaron con código 0. Cuatro registros creados y cuatro unchanged al repetir. Se convirtieron las dos personas y dos organizaciones al mapa. No se aplicó el mapa a producción. |
| Salida de todos los consumidores en 60 s | No probada | Faltan otras réplicas, workers, streams, retirada de grupo y roles con tráfico concurrente. |
| Stack completo y actualización desde preview | No probada | Se validó la configuración Compose base y opcional. La instalación real fue nueva y separada. Faltan migración de instalaciones existentes, restauración, carga y reversión cronometrada. |

## Evidencia de KronDocs

| Prueba | Estado | Evidencia |
| --- | --- | --- |
| Claim obligatorio y privilegios | Pasa | [Suite de límites](https://github.com/Blandskron/KronDocs/blob/90ab8e5/scripts/ci/test_kroniam_boundaries.py) con introspección simulada en 13 servicios. Se probaron superadmin, SUPERADMIN, comodín y flags inyectados, falta de issuer, audience, organization, sub o exp y configuración incompleta. WorkspaceControl consulta el principal por (iss, sub) y filtra membresías. |
| Empresas A y B | Pasa | PostgreSQL temporal con el mismo sujeto en dos empresas y un tercer recurso de otro dueño. Las consultas reales de DocsAccess para leer y borrar, DocsSearch para buscar, DocsLibrary, DocsTransfer y DocsExport solo devolvieron el recurso propio de la empresa activa. Se probaron filtros de repositorio, sin ejecutar un borrado destructivo. |
| Todas las operaciones HTTP de los 13 servicios | No probada | Los 13 verificadores pasaron la matriz de claims. Solo cinco repositorios ejecutaron consultas multitenant. Queda verificar cada operación aplicable por HTTP con el mapeo real de principal y tenant. |
| Regresión | Pasa | 23 casos de límites y migración con PostgreSQL sintético. Ruff F401, F841 y E721 sin hallazgos en archivos revisados. Frontend con format, lint, typecheck, format:check, 205 tests y build correctos. Las pruebas de jose rechazan clave ajena, issuer, audiencia, nonce, organización o expiración inválidos. |

## Incidencias por responsable

- **KronDocs**. Falló inicialmente el acceso web al depender de una petición a /oauth/userinfo que Chromium marcó ERR_FAILED. Se eliminó la dependencia y se repitió con los datos del ID Token firmado. La primera prueba de WorkspaceControl también detectó flags externos conservados en la respuesta interna. Se restringieron los campos y se repitió la suite con éxito. Varios consumidores aún utilizan sub y organization directamente como identificadores locales. Validar el caso de UUID externos distintos de los IDs históricos antes de habilitarlos. Revisar administradores locales creados por versiones anteriores y exportaciones históricas sin ámbito de organización.
- **KronIAM**. No se confirmó un defecto del proveedor en los recorridos descritos. El fallo de red de userinfo por sí solo no permite atribuirlo al producto. No se ha probado la actualización de una instalación previa.
- **Guías**. El importador devolvió kind, id y kroniam_id. La guía explica la correspondencia, pero no detalla el esquema completo del resultado. La conversión distingue personas y organizaciones por kind y tolera type. No se observó contradicción en el requisito de salida con client_id.

## Repetición con datos sintéticos

1. Usar un volumen vacío, un issuer fijo de loopback y la imagen por digest. Registrar los retornos y la audiencia del manifiesto. Configurar KRONIAM_ISSUER, KRONIAM_AUDIENCE, KRONIAM_CLIENT_ID y KRONIAM_CLIENT_SECRET_FILE en el backend y los valores públicos correspondientes en la SPA. Usar los identificadores emitidos por la instalación. Nunca exponer el secreto API a la web.
2. Desde la raíz, con KI_TEST_DATABASE_URL dirigido exclusivamente al PostgreSQL sintético, ejecutar `python -m pytest -q scripts/ci/test_kroniam_boundaries.py scripts/migration/test_export_auth_users_for_kroniam.py`. Sin esa variable se omiten las cinco pruebas de repositorio. Desde frontend ejecutar `npm test` y `npm run build`.
3. Ejecutar `python scripts/migration/export_auth_users_for_kroniam.py --jsonl personas.jsonl` con DATABASE_URL sintética. Proteger salida y resultados fuera de Git. Ensayar import-users con origen estable y --dry-run antes de importar. Convertir la salida con `--import-results resultados.jsonl --issuer URL --output mapa.json`. Revisar `--reconcile-mapping mapa.json` sin --apply. Bloquear conflictos, duplicados y cuentas sin empresa.
4. Repetir los pasos de la matriz con dos usuarios independientes. Ante errores, conservar legacy como autoridad única y aislar el despliegue de ensayo. La [fase 1](https://github.com/Blandskron/KronDocs/blob/90ab8e5/docs/roadmaps/kroniam/KI-12.md) mantiene pendientes la línea base legacy, el inventario operativo completo y la aprobación de objetivos.
