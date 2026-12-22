# Auditoría de RagDocsEmbedding

Registro persistente de la auditoría técnica, funcional y arquitectónica iniciada el 2026-12-18 sobre `develop` (base `a44c979`). Retoma desde la tabla de estado: un endpoint solo pasa a **validado** con pruebas y evidencia registradas aquí. Alcance: este microservicio, su esquema y rol de base de datos, y sus consumidores directos (web, GoogleDriveImport, RagDocsChat y scripts de entrega). Ningún otro servicio se audita aquí.

## Inventario

| # | Endpoint | Consumidores | Dependencias | Estado |
| --- | --- | --- | --- | --- |
| 1 | `GET /api/v1/health` | Operación (vida) | Ninguna | Validado |
| 2 | `GET /api/v1/health/db` | Healthcheck de Compose | PostgreSQL, privilegios de `embedding_runtime` | Validado |
| 3 | `GET /api/v1/health/ai` | Operación (sin consumidor automático) | Pesos E5 en `/opt/e5-model`, Tesseract | Validado |
| 4 | `POST /api/v1/documents/upload` | Web: `uploadDocument` en Documentos y Chat. GoogleDriveImport (`process=false`). `demo_flow.py`, `smoke_documental.ps1` | Auth `/api/users/me/`, volumen de originales, extractores, E5, PostgreSQL | Validado |
| 5 | `POST /api/v1/documents/import-batch` | Web: `MarkdownBatchImportCard` en Aplicaciones | Los mismos que 4 | Validado |
| 6 | `POST /api/v1/documents/sync-local/preview` | Ninguno | Sistema de archivos del contenedor | Validado (desactivado por defecto) |
| 7 | `POST /api/v1/documents/sync-local/apply` | Ninguno | Sistema de archivos, los mismos que 4 | Validado (desactivado por defecto) |
| 8 | `POST /api/v1/documents/{id}/process` | GoogleDriveImport `process_document` | Auth, volumen, extractores, E5, PostgreSQL | Validado |
| 9 | `POST /api/v1/documents/{id}/reindex` | `demo_flow.py`, `smoke_documental.ps1` | Los mismos que 8 | Validado |
| 10 | `GET /api/v1/documents/{id}/status` | Web: `waitForDocumentProcessed`; `demo_flow.py` | Auth, PostgreSQL | Validado |
| 11 | `POST /api/v1/internal/embed-query` | RagDocsChat `SharedEmbeddingHttpClient`, solo si se configura `SHARED_EMBEDDING_SERVICE_URL` (no lo hace Compose) | E5 | Validado (desactivado por defecto) |

Los endpoints 8 y 9 son el mismo manejador: se conservan como alias porque los usan consumidores distintos. Los endpoints 6, 7 y 11 no tienen consumidores en el despliegue soportado. El gateway web (`/gateway/rag-documents/…` en `frontend/nginx.conf`) reenvía cualquier ruta del servicio, incluidas las internas. El servicio publica además el puerto 8003 en loopback.

## Línea base

| Comprobación | Resultado |
| --- | --- |
| `embedding-tests` (PostgreSQL real) | 52 superadas en 7,6 s. |
| `ruff check --no-cache app tests` | Sin avisos. |
| E2E sintético contra la imagen original (`tests/e2e_flow.py`) | 13/19. Los 6 fallos reproducen EMB-01, 02, 04, 05 y 09. |
| Frontend `npm test` | 190 superadas. Playwright no visual: 114 superadas. |
| Primera indexación tras reiniciar | 3,047 s, frente a 0,098 s en caliente (modelo cargado en la primera petición). |

Entorno: en Windows el puerto 5432 del host estaba ocupado por otro PostgreSQL. Se usó `POSTGRES_HOST_PORT=55432` solo para la sesión. La contraseña administrativa local se leyó del volumen `runtime_secrets` como variable de entorno, sin imprimirla ni guardarla. La línea base se midió sobre el código de `a44c979` con los cambios apartados en `git stash`.

## Hallazgos

| ID | Severidad | Endpoint | Hallazgo | Evidencia |
| --- | --- | --- | --- | --- |
| EMB-01 | Crítica (seguridad) | 6, 7 | Sin `LOCAL_SYNC_BASE_PATH`, que Compose no define, cualquier usuario con `upload_documents` podía sincronizar cualquier carpeta legible del contenedor. Eso incluye `/app/documents`, el volumen compartido con los originales de todas las empresas: quedaban indexados como suyos (exfiltración entre tenants), y `preview` listaba sus nombres. | E2E de línea base: `preview` de `/app/documents` devolvió 200 y listó 10 originales del volumen compartido (solo vista previa; no se aplicó). |
| EMB-02 | Alta (seguridad) | 11 | Sin `EMBEDDING_INTERNAL_TOKEN`, que tampoco define Compose, la ruta interna respondía sin autenticación, incluso desde el navegador vía gateway. Cada petición ejecuta el modelo con hasta 8192 caracteres: consumo de CPU sin límite (OWASP API4). Un token no ASCII provocaba 500 en `hmac.compare_digest`. | E2E de línea base: 200 sin cabecera. |
| EMB-03 | Alta (integridad) | 5 | `import-batch` truncaba sin avisar cada nota a 5 MiB y el ZIP a 25 MiB (`read(N)`), e indexaba el texto cortado. El límite de cuerpo solo cubría `/upload`, así que por el puerto directo el multipart no tenía tope. | `document_routes.py`; `upload_limits.py`. |
| EMB-04 | Alta (funcional) | 5 | Un solo elemento sin texto (nota vacía, habitual en Obsidian) abortaba el lote con 422 después de crear los anteriores. La persona perdía el resumen y quedaban documentos `FAILED`. | E2E de línea base: 422 en el lote con `vacia.md`. |
| EMB-05 | Media (funcional) | 4, 8 | El MIME declarado por el navegador mandaba sobre la extensión. Un `.md` enviado como `application/octet-stream` (Windows) o un `.csv` como `application/vnd.ms-excel` se guardaban y fallaban con 422. Los tipos no admitidos se almacenaban y registraban antes de rechazarse, y con `process=false` (Drive) quedaban `PENDING` para siempre. | E2E de línea base: `422 Unsupported document MIME type: application/octet-stream` para un `.md`. |
| EMB-06 | Media (funcional) | 4 | `ASYNC_INGEST_ENABLED=true` respondía 202 y dejaba los documentos `PENDING`, pero ningún proceso del repositorio los consume: `process_document_worker` no tiene ejecutor ni servicio en Compose. | Búsqueda en `docker/`, `scripts/` y `backend/`. |
| EMB-07 | Media (operación) | 2, 3 | `/health/ai` devolvía `configured` siempre, aunque faltaran los pesos o Tesseract. `/health/db` respondía 500 sin registrar la causa ante una caída. | `health_routes.py`. |
| EMB-08 | Media (privacidad) | 4–10 | Un error de SQLAlchemy llegaba al log de Starlette con la sentencia y sus parámetros, incluido el JSON de metadatos con `owner_email`. Un `AppError` genérico devolvía su mensaje interno con 500. Ningún fallo se registraba con contexto. | `main.py` sin manejadores ni logger. |
| EMB-09 | Baja (seguridad) | Todos | CORS aceptaba cualquier método y cabecera, y exponía `Content-Disposition`, que el servicio no usa. | E2E de línea base: preflight de `PUT` → 200. |
| EMB-10 | Media (rendimiento) | 4, 5, 8, 9 | La primera indexación tras cada arranque cargaba los pesos E5 dentro de la petición del usuario. | 3,047 s la primera vez frente a 0,098 s en caliente. En el contenedor: carga de pesos 2,33 s y encode en caliente 15,4 ms de mediana. |
| EMB-11 | Baja (contrato) | 4, 5, 8–10 | OpenAPI no documentaba 404, 413, 415, 422 ni 503, ni el esquema de `import-batch`. Los estados eran `str` libres. El alias `process`/`reindex` no estaba explicado. | `app.openapi()`. |
| EMB-12 | Media (UX) | 4 | Los selectores de archivo de Documentos y Chat no filtraban el tipo ni el tamaño: la persona subía hasta 20 MiB para recibir un error técnico en inglés, y el archivo inválido quedaba como carga fallida en el historial. | `DocumentSearchPage.tsx`, `ChatComposer.tsx`. |
| EMB-13 | Media (UX) | 5 | La tarjeta de lote mostraba el `batch_id` interno y solo totales, sin decir qué notas fallaron ni por qué. Se mostraba sin el permiso de carga (403 en inglés), no validaba límites antes de enviar y no limpiaba el selector. | `MarkdownBatchImportCard.tsx`. |
| EMB-14 | Media (imagen) | — | La evidencia del README era un escaneo de noviembre sobre otra imagen, con un CVE crítico de libxml2. | Trivy 0.74.0 sobre la imagen reconstruida sin caché (ver «Imagen»). |

## Ciclos ejecutados

Orden por criticidad. Cada ciclo definió criterios de aceptación, implementó backend y consumidores, y se validó antes de pasar al siguiente.

1. **Endpoints 6 y 7, EMB-01.** Criterio: sin carpeta dedicada no hay sincronización. Con ella, solo se leen rutas dentro de esa carpeta, nunca el almacén de originales ni el estado de sincronización, y solo lo hace la administración del tenant activo o superadmin.
   - Implementado: `LOCAL_SYNC_BASE_PATH` y `LOCAL_SYNC_STATE_DIR` pasan a `Settings`. Sin carpeta: 404. Una carpeta que se solapa con el almacén o el estado: 503 y log de configuración. Rutas relativas a la carpeta, fuera de ella: 403. Ruta inválida (NUL) o archivo: 400. Nueva dependencia `require_local_sync_user`.
   - Pruebas: `test_local_sync_boundary.py`, 14 casos.
2. **Endpoint 11, EMB-02.** Criterio: falla cerrado.
   - Implementado: sin token, 404. Con token, compara bytes, así que un token no ASCII da 403 y no 500.
   - Pruebas: `test_evo016_internal_embed_query.py` ahora exige el token en el caso feliz y añade los casos «desactivado» y «token inválido o no ASCII».
3. **Endpoint 5, EMB-03, 04 y 13.** Criterio: nada se trunca y cada elemento tiene su resultado.
   - Implementado: el límite de cuerpo cubre `/import-batch` (25 MiB + 128 KiB). Un ZIP de más de 25 MiB responde 413, y una nota de más de 5 MiB queda `rejected` con `FILE_TOO_LARGE`.
   - Cada nota se registra y después se indexa. Un fallo de indexación queda como elemento `failed` (`EXTRACTION_FAILED` o `PROCESSING_FAILED`, con su `document_id`) y el lote continúa. `DocumentRelationConflict` sigue deteniéndolo.
   - Contrato: se añade `failed` al resumen y `BatchImportResponse` en OpenAPI.
   - Web: límites comprobados antes de enviar, resumen en español con la lista de rechazos y su motivo, aviso sin permiso, selector que se vacía al terminar y `aria-busy`.
4. **Endpoint 4, EMB-05, 06, 08, 09 y 12.**
   - Implementado: el MIME declarado vale si está admitido; si no, decide la extensión. Si ninguno sirve, 415 antes de almacenar o registrar nada (`UnsupportedMediaType`). `sync-local` usa la misma tabla.
   - Se retira `ASYNC_INGEST_ENABLED` de la ruta.
   - Logs privados: método, plantilla de ruta, tipo y SQLSTATE, sin SQL, parámetros ni identificadores. 500 genérico para `AppError` y SQLAlchemy.
   - CORS limitado a `GET`/`POST` y a `Authorization`, `Content-Type`, `Idempotency-Key` y `X-CSRFToken`.
   - Web: `accept` y comprobación de tipo, vacío y 20 MiB en `runDocumentUpload`, antes de abrir el proceso del historial (Documentos y Chat).
5. **Endpoints 8 y 9, EMB-10 y 11.** Contrato documentado (404 indistinguible, 409, 422, 503) y `status: "PROCESSED"` literal. Los pesos se precargan en un hilo al arrancar, con un candado para que una petición concurrente no los cargue dos veces. Un fallo de precarga se registra y no detiene el servicio.
6. **Endpoint 10, EMB-11.** `status` tipado con `DocumentStatus` (enum en OpenAPI) y 404 documentado. El aislamiento por tenant y propietario ya era correcto, y el E2E lo confirma contra Auth real.
7. **Endpoints 1–3, EMB-07.**
   - `/health/db` comprueba las columnas que el servicio lee y los privilegios de escritura del rol: `document_embeddings.chunk_content` no es legible por diseño. Ante un fallo responde 503 y registra el tipo y el SQLSTATE.
   - `/health/ai` comprueba los archivos del modelo y Tesseract sin cargar los pesos; si falta algo, 503.
   - Todos los health responden con un `HealthResponse` tipado.
8. **Cierre, EMB-14.** Imagen reconstruida con `--pull --no-cache`, escaneo y documentación.

## Mediciones comparativas

| Medida | Antes | Después |
| --- | --- | --- |
| Primera indexación tras reiniciar (E2E, HTTP real) | 3,047 s | 0,150 s de mediana (0,143–0,163 s en 3 arranques; 0,158 s en la imagen final) |
| Indexación en caliente (E2E) | 0,098 s | 0,114–0,130 s (documentos distintos; mismo orden) |
| Memoria residente tras arrancar | 386 MiB (el modelo se cargaba en la primera carga) | 745 MiB desde el arranque: el mismo coste, adelantado |
| Carga de 21 MiB inválida desde la web | Se enviaba completa y se rechazaba con 413 | Se rechaza en el navegador, sin red |

## Riesgos residuales aceptados

- `process_document_worker` sigue como pieza sin ejecutor. La ingesta asíncrona no está soportada hasta que exista un servicio que la consuma.
- `status` no expone `processing_error`. La web recibe el motivo en la propia respuesta de carga, y el sondeo solo ve `FAILED` en documentos reutilizados por idempotencia.
- La indexación es síncrona dentro de la petición. Un PDF grande o con OCR puede tardar decenas de segundos; los límites de páginas, píxeles y tiempo de OCR lo acotan.
- `verify_aud` está desactivado y Auth se consulta en cada petición, igual que en el resto de servicios.
- Las respuestas incluyen `storage_path`, el nombre interno del original. Se conserva porque la Biblioteca lo usa.
- Con `LOCAL_SYNC_BASE_PATH` configurado, `apply` no limita el número de archivos por petición. Es una función opcional del operador.
- RagDocsChat solo puede delegar en `embed-query` si se configuran `SHARED_EMBEDDING_INTERNAL_TOKEN` y `EMBEDDING_INTERNAL_TOKEN` con el mismo secreto.
- EMB-F01: 50 coincidencias HIGH de Debian 13.8 (14 CVE) sin corrección publicada. Se reevalúan en cada reconstrucción sin caché.

## Imagen

El 2026-12-18 se reconstruyó `rag-document-embedding-service` con `docker compose build --pull --no-cache` (385 s). La imagen final (`sha256:55d270f1…`) solo cambia la capa de `app` respecto de esa construcción. Trivy 0.74.0 (`--scanners vuln --severity HIGH,CRITICAL`) dio estos resultados:

- **Sistema (Debian 13.8):** 50 coincidencias HIGH en 14 CVE, ninguna con versión corregida y ninguna crítica. Afectan a ncurses, sqlite3, systemd/udev, libtiff, libacl, util-linux, dpkg y perl.
- **Python:** sin coincidencias. Incluye torch y sentence-transformers.
- **Crítico anterior cerrado:** CVE-2026-6653 (libxml2) ya no aparece porque la imagen no incluye libxml2.
- **Informe:** SHA-256 `019be9b3eb590bf20487ea9589dc4425282204518d77368d53d0f18904a2b326`, guardado fuera del repositorio.

## Estado y evidencia

| Comprobación | Resultado |
| --- | --- |
| `embedding-tests` | 104 superadas (línea base 52). |
| `ruff check --no-cache app tests` | Sin avisos. |
| E2E `tests/e2e_flow.py` (Auth, PostgreSQL, E5 y OCR reales) | 19/19 en 4 ejecuciones desde arranque en frío; la limpieza no deja filas y los originales sintéticos se retiraron del volumen. |
| Frontend | `npm test` 194, `lint`, `lint:css`, `typecheck`, `format:check`, `audit:dependencies` y `build` correctos. Playwright no visual: 114 + 4 nuevas (`markdown-import.spec.js`, con axe en claro y oscuro, y móvil a 375 px). |
| Visual Linux (Docker, Playwright 1.65.0 fijado en ci-fast) | Las 6 capturas `applications-drive-*` actualizadas y revisadas: texto de ayuda nuevo, y título y ayuda apilados, un defecto previo de la tarjeta corregido. Las otras 66 sin cambios; `--repeat-each=3` dio 216/216. |

Comando E2E, con el stack sano:

```sh
docker compose -f docker/docker-compose.yml run --rm --no-deps embedding-tests python tests/e2e_flow.py
```

El script imprime `CLEANUP_FILE <ruta>` por cada original sintético que escribió el servicio. Bórralos del directorio `documents/` del host al terminar.
