# Auditoría de DocsTransfer

Registro persistente de la auditoría técnica, funcional y arquitectónica iniciada el 2026-12-17 sobre `develop` (base `02c0c43`). Retoma desde la tabla de estado: un endpoint solo pasa a **validado** con pruebas y evidencia registradas aquí. Alcance: este microservicio, su esquema compartido y sus consumidores web; ningún otro servicio.

## Inventario

| # | Endpoint | Consumidores | Dependencias | Estado |
| --- | --- | --- | --- | --- |
| 1 | `GET /api/v1/health` | Operación (vida) | Ninguna | Validado |
| 2 | `GET /api/v1/health/db` | Healthcheck Compose, CI (`ci-integration.yml`) | Clave pública Auth, PostgreSQL, `transfer_lock_document_reference` | Validado |
| 3 | `GET /api/v1/transfers` | `listTransfers` → `transfer-controller` → `useTransfers` → `TransferModal` (Search y Chat) | Auth `/api/users/me/`, PostgreSQL | Validado |
| 4 | `POST /api/v1/transfers` | `runDocumentTransfer` (carga en Search y Chat, descarga en Search) | Auth, PostgreSQL, documentos y asignaciones (lectura) | Validado |
| 5 | `PATCH /api/v1/transfers/{transfer_id}` | Cola del diario: etapa 65, `COMPLETED` o `FAILED` | Auth, PostgreSQL, función de referencia | Validado |
| 6 | `DELETE /api/v1/transfers/history` | `clearTransferHistory` → botón Limpiar de `TransferModal` | Auth, PostgreSQL | Validado |

No hay endpoints duplicados ni obsoletos. Ningún otro microservicio llama a DocsTransfer; solo depende de Auth (identidad vigente) y del esquema documental compartido. GoogleDriveImport no registra aquí sus importaciones.

## Línea base

| Comprobación | Resultado |
| --- | --- |
| `transfer-tests` (PostgreSQL y HTTP reales) | 328 superadas en 31 s; el README decía 317. |
| `ruff check --no-cache app tests` | Sin avisos. |
| `transfer-audit` (pip-audit del runtime congelado) | Sin vulnerabilidades conocidas en 29 distribuciones. |
| Frontend `npm test` | 187 superadas, incluidas las suites `transfer-*` y `tracked-transfer`. |

Entorno: en Windows el puerto 5432 del host estaba ocupado por otro PostgreSQL. Se usó `POSTGRES_HOST_PORT=55432` solo para la sesión, y la contraseña administrativa local se leyó del volumen `runtime_secrets` como variable de entorno, sin imprimirla ni guardarla.

## Hallazgos

| ID | Severidad | Endpoint | Hallazgo | Evidencia |
| --- | --- | --- | --- | --- |
| TR-01 | Alta (funcional) | 3, 6 | El historial no tiene acceso en la interfaz. `TransferModal` solo se abre con el evento `blandskron:open-transfers`, que nadie emite desde el commit inicial `c5b4ced`, así que listar y limpiar no son alcanzables para el usuario. | `git log -S"open-transfers"`; ningún `dispatchEvent` en `frontend/src`. |
| TR-02 | Media (rendimiento) | 3 | Search y Chat piden `GET /transfers` al montarse y tras cada escritura del diario, aunque el modal esté cerrado: 1 petición por visita y 3 por carga con etapa 65. | `useTransfers(client)` con `autoLoad`; `captureJournal.write` llama a `load()`. |
| TR-03 | Media (rendimiento) | 4, 5 | `transfer_events.document_id` tiene una FK `ON DELETE SET NULL` sin índice. Borrar documentos recorre toda la tabla. | Con 300 000 eventos sintéticos, el trigger de FK tarda 411,7 ms en 20 borrados (`EXPLAIN ANALYZE` con ROLLBACK). |
| TR-04 | Media (operación) | 2–6 | Los 500 por SQLAlchemy o `AppError` y los 503 de readiness se responden sin registrar la causa, así que el operador no ve por qué falló. | `main.py` y `health_routes.py`: los handlers no registran nada. |
| TR-05 | Media (integridad) | 5 | El `FAILED` del diario copia el mensaje de error sin límite a `metadata`. Si supera 16 384 bytes, el PATCH responde 422 y el fallo nunca se registra. | `failure-update.ts`; límite de `valid_metadata`. |
| TR-06 | Media (UX) | 6 | Limpiar es irreversible pero no pide confirmación ni informa cuántos procesos eliminó, ni si quedan más tras el lote de 1000. El adaptador descarta `count`. | `TransferModal.tsx`; `clearTransferHistory`. |
| TR-07 | Baja (UX y a11y) | 3 | Muestra «No hay cargas» también cuando la carga falla. La carga no se anuncia, la barra de progreso no tiene rol, los tamaños menores de 1 KB salen como «0 KB», faltan las fechas y el motivo de los `FAILED`. | Render SSR de `TransferModal`. |
| TR-08 | Baja (seguridad) | Todos | CORS acepta cualquier método y cabecera y expone `Content-Disposition`, que este servicio no usa. | `main.py`. |
| TR-09 | Media (seguridad de imagen) | — | El README daba un número de pruebas desfasado y un escaneo de otra base. Al repetirlo, la imagen construida con caché tenía 11 coincidencias HIGH con corrección publicada (openssl, glibc, zstd, shadow) porque `apt-get upgrade` reutilizaba la caché. | Trivy 0.74.0: 60 coincidencias en 18 CVE con caché; 49 en 13 CVE sin corrección tras `--no-cache`. |

## Riesgos residuales aceptados

- `verify_aud` está desactivado igual que en el resto de servicios: un access token de Auth sirve para cualquier API del sistema. Cambiarlo exige coordinar Auth y todos los consumidores, fuera de este alcance.
- No hay límite de peticiones por cliente. El servicio publica solo en loopback, y el límite corresponde a un gateway que el proyecto no incluye.
- Cada petición consulta Auth sin caché. Es una decisión documentada para no autorizar con permisos revocados.
- TRANSFER-F01: 49 coincidencias HIGH de Debian 13.8 (13 CVE) sin corrección upstream; se reevalúan en cada reconstrucción sin caché. TRANSFER-F02 quedó cerrado: el runtime ya no contiene pip.

## Plan por ciclos

Orden por criticidad y dependencias. Cada ciclo define criterios de aceptación, implementa backend, frontend y consumidores, ejecuta las pruebas y registra la evidencia en la tabla de estado.

1. **Endpoint 1** `GET /health`: revisar el contrato y documentar la respuesta en OpenAPI.
2. **Endpoint 2** `GET /health/db`: TR-04 en readiness y 503 en OpenAPI.
3. **Endpoint 3** `GET /transfers`: TR-01, TR-02 y TR-07.
4. **Endpoint 4** `POST /transfers`: TR-04 (500 registrados), TR-08 y TR-03.
5. **Endpoint 5** `PATCH /transfers/{id}`: TR-05.
6. **Endpoint 6** `DELETE /transfers/history`: TR-06.
7. **Cierre**: TR-09, actualizar README, AGENTS y skill, y volver a ejecutar todo.

## Estado y evidencia

| # | Estado | Criterios de aceptación | Evidencia |
| --- | --- | --- | --- |
| 1 | Validado, sin defectos | Responde sin dependencias; contrato publicado en OpenAPI. | `HealthResponse` en OpenAPI; `test_openapi_documents_contract`. |
| 2 | Validado (TR-04) | 503 genérico y documentado; el operador ve la causa sin datos sensibles. | Log `Readiness failed: OperationalError sqlstate=…` sin cadena de conexión (`test_database_outage_returns_private_503_and_recovers`); 503 en OpenAPI. |
| 3 | Validado (TR-01, TR-02, TR-07) | El historial es alcanzable; no se consulta con el modal cerrado; no hay estado vacío falso; accesible en claro, oscuro y móvil. | Botón **Cargas y descargas** y acción **Ver historial**; se retiró el evento global huérfano. Peticiones por carga con etapa 65 con el modal cerrado: 4 GET + 3 escrituras → 0 GET + 3 escrituras (`transfer-controller.test.js`). `transfers.spec.js`: 0 peticiones al visitar la biblioteca, axe sin violaciones en ambos temas, sin desborde a 375 px, foco devuelto. |
| 4 | Validado (TR-03, TR-04, TR-08) | Un borrado documental no recorre el diario; los 500 dejan rastro privado; CORS solo admite lo que usa la web. | Índice `transfer_events_document_idx`: mediana del trigger FK en 20 borrados con 300 000 eventos de 817,7 → 99,4 ms (5 corridas por variante, ROLLBACK). Log `Database operation failed: POST /transfers ProgrammingError sqlstate=P0001` sin SQL ni IDs. Preflight PUT y cabeceras ajenas → 400, comprobado también con curl contra el contenedor reconstruido. |
| 5 | Validado (TR-05) | Un fallo largo siempre registra `FAILED` sin partir caracteres. | Motivo recortado a 500 puntos de código (`transfers-contract.test.js`); el backend acepta el peor caso de 4 bytes por carácter (`test_web_failure_reason_bound_fits_metadata`). |
| 6 | Validado (TR-06) | Confirmación con el alcance, foco en la acción segura, contador anunciado, aviso de lote completo y botón desactivado si no hay terminales. | `transfer-controller.test.js` (0, 1, 7 y 1000; contratos inválidos); `transfers.spec.js` (Escape solo cierra la confirmación, 1 DELETE, activos conservados, axe). |

### Ejecución de cierre (2026-12-17)

| Comprobación | Resultado |
| --- | --- |
| `transfer-tests` | 334 superadas, 6 nuevas. |
| `ruff check --no-cache app tests` | Sin avisos. |
| `transfer-audit` | Sin vulnerabilidades conocidas en 29 distribuciones. |
| `tests/e2e_flow.py` con login real de Auth y rol runtime | 14 de 14, limpieza comprobada sin filas residuales. |
| Frontend: format, lint, lint:css, typecheck, format:check, audit:dependencies | Superados; CSS gzip 13,83 kB. |
| Frontend `npm test` | 190 superadas. |
| Playwright funcional (`--grep-invert visual`) | 114 superadas, 4 nuevas de `transfers.spec.js`. |
| Regresión visual Linux (Docker, Playwright 1.65) | 12 capturas `documents` y `document-assignments` actualizadas solo por el nuevo botón; 216 de 216 en tres repeticiones; `transfers.spec.js` también pasa en Linux. |

### Imagen (2026-12-17, autorizado por el usuario)

| Comprobación | Resultado |
| --- | --- |
| Trivy 0.74.0, imagen con caché (`0f06e501…`) | 60 HIGH en 18 CVE, 11 con corrección. |
| Trivy 0.74.0, `--pull --no-cache` (`df786d93…`, Debian 13.8) | 49 HIGH en 13 CVE, 0 con corrección, 0 críticos; Python 0. Informe `39c3bb07…`. |
| Stack local reconstruido sin caché | openssl 3.5.10 en el contenedor; `transfer-tests` 334 y `e2e_flow.py` 14 de 14 superados de nuevo. |

### Pendiente y bloqueos

- Ningún bloqueo. TRANSFER-F01 queda como riesgo residual sin corrección upstream.
- Los riesgos residuales aceptados no cambian (`verify_aud`, sin límite de peticiones, Auth sin caché).
