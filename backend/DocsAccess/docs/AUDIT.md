# Auditoría de acceso documental · 13 de diciembre de 2026

Base c099b4c. Orden por dependencia operativa, bandejas y mutaciones, archivos y borrado. Rutas bajo /api/v1, salvo las sondas los recursos llevan /documents. Cada ciclo comprueba contrato y comportamiento con datos sintéticos.

- GET `/health` validado. Sonda pública de proceso sin parámetros, SQL ni Auth. 200 sin caché probado en test_liveness_without_database.
- GET `/health/db` validado. Cuatro pruebas de sondas. Compose espera 200 sin caché tras leer documentos, borrados y tres funciones SQL del rol runtime. El fallo devuelve 503 genérico sin caché. No comprueba la red de Auth.
- GET `/assigned-to-me` validado. Siete pruebas API y dos Chromium. Listado por destinatario, 200 privado, orden estable por fecha e ID. El reintento conserva la página y evita un falso estado vacío.
- GET `/managed-by-me` validado. Bandeja por asignador, 200 privado y paginado. Se comprobó en Chromium la recuperación tras 503. 8 pruebas API en el ciclo.
- GET `/notifications` validado. Filtra por destinatario y status opcional READ, UNREAD o ARCHIVED. Paginación privada. Se comprobó recuperación móvil tras fallo. 8 pruebas API en el ciclo.
- POST `/notifications/{notification_id}/read` validado. Marcar como leída desde DocumentSearchPage. Sin cuerpo obligatorio. Bloqueo por destinatario activo y fecha de lectura estable al repetir. 5 pruebas API en el ciclo.
- POST `/assignments/{assignment_id}/accept` validado. Aceptación del destinatario activo. Motivo opcional. Transición inválida 409, ausencia o falta de autorización 404. 22 pruebas API en el ciclo.
- POST `/assignments/{assignment_id}/reject` validado. Rechazo exige motivo no vacío. La repetición idéntica conserva el estado, un motivo distinto devuelve conflicto. 21 pruebas API en el ciclo.
- POST `/assignments/{assignment_id}/sign` validado. Firma de aplicación con signature_value obligatorio, máximo 4096 caracteres. Conserva signed_at en la repetición y rechaza firma distinta. 23 pruebas API en el ciclo.
- POST `/assignments/{assignment_id}/cancel` validado. Revocación por asignador o administrador autorizado. Motivo opcional, conserva firma histórica. Caducada o motivo distinto al repetir produce conflicto. 17 pruebas API en el ciclo.
- GET `/assignments/{assignment_id}/events` validado. Historial paginado de la asignación visible. Sin consumidor web identificado, se conserva el contrato público. ID oculto devuelve 404. 11 pruebas API en el ciclo.
- POST `/{document_id}/assignments` validado. AssignDocumentModal envía destinatario, descarga, vencimiento y metadatos. La empresa procede del documento. Se probó el alta repetida, rechazo de destinatario inválido y rollback. 55 pruebas API en el ciclo.
- GET `/{document_id}/preview` validado. DocumentPreviewModal recibe un blob inline privado. Tipos no admitidos devuelven 415. El contrato describe MIME binario, rangos 206 y 416, ausencia 404 y nombre UTF-8.
- GET `/{document_id}/download` validado. El adaptador descarga un adjunto y libera la URL temporal. Se exige permiso de descarga independiente, 400 si falta y 404 para un recurso oculto. Hay evento si se encuentra el archivo.
- GET `/{document_id}/content` validado. Lectura JSON por ID, max_chunks de 1 a 2000, predeterminado 500. Hasta dos millones de caracteres, exceso 413. getDocumentContent existe sin llamada web localizada.
- DELETE `/{document_id}` validado. DocumentSearchPage pide confirmación y actualiza biblioteca y búsqueda. Propietario o administrador autorizado. Se confirma el borrado lógico y la cola antes del archivo. file_deleted falso también puede indicar una referencia compartida.
- GET `/{document_id}/metadata` validado. Integración directa con get_document_metadata del orquestador. Proyección de seis campos en una consulta con el filtro de lectura vigente. Sin rutas, texto ni JSON libre. Contraste de permisos de grupo, propietario, asignación y administración con preview y content.

## Cierre local del 14 de diciembre de 2026

Se validaron las 16 operaciones iniciales y el contrato que faltaba para el agente. Las pruebas por ciclo se solapan. La suite final de Access ejecutó 213 casos sobre PostgreSQL sintético y el rol document_access_runtime. Pasaron verify_role.sql, Ruff, compilación de Python, Compose base y verificación, enlaces y el caso del adaptador test_access_tool_adapter con transporte simulado. Los avisos de deprecación de OpenTelemetry y TestClient siguen visibles.

### Contratos y decisiones

Las rutas privadas requieren Bearer vigente. Auth se consulta por HTTP con timeout de cinco segundos. El contrato incluye 401, 503 y errores 422 con detalles filtrados. Los POST tienen límite de 65536 bytes. La autorización de escrituras verifica la cuenta y la empresa del documento. Los bloqueos siguen el orden documento y asignación. Los eventos, avisos y auditoría se confirman en la misma transacción. Las bandejas son por usuario y se ordenan por fecha e identificador. El cliente usa 50 filas y conserva el desplazamiento tras fallo. El servidor admite limit de 1 a 100 y offset de 0 a 100000. La consulta solicita una fila adicional para has_more sin recuento por registro.

Se mantiene la separación entre rutas, casos de uso de archivos y repositorio PostgreSQL. Las asignaciones siguen acopladas al repositorio transaccional. La proyección de metadatos reutiliza el filtro de lectura. El servicio no ejecuta modelos, embeddings ni herramientas de escritura del agente. No se atribuyen ganancias de rendimiento sin medición. La limpieza de archivos compartidos sigue recorriendo referencias y debe medirse con volúmenes representativos antes de cambiar el protocolo. Los logs de aplicación conservan el formato de texto. No se introdujeron migraciones ni cambios de permisos.

### Integración y evidencia

En bd-final-check la imagen publicó 17 rutas y la sonda de base de datos respondió 200. Una sonda temporal con token construido directamente mediante la biblioteca recibió 401. Al utilizar el login HTTP de Auth con una cuenta sintética se comprobaron las tres bandejas con 200 privado y metadatos inexistentes con 404. Se retiró la cuenta. Los casos positivos de metadatos usan TestClient y PostgreSQL, sin agente ni proveedor de IA en vivo.

Pasaron formato, lint, tipos, comprobación de formato, 148 pruebas Node, build y 55 pruebas Chromium con API simulada. Los escenarios incluyen bandejas en ambos temas, reintento en móvil, paginación, teclado, motivo conservado ante un fallo y confirmación explícita de firma simple. Los registros locales están en .release-reports/access-*.log.

La imagen Alpine sha256:1db940c450f60bd7af38b77d2e801319bc16d262296d30f19005a913c6630bea obtuvo cero avisos altos o críticos en Trivy 0.76.2 para Alpine y Python. Se detectaron 38 paquetes de sistema. Trivy advierte sobre inventarios de terceros y la ausencia de Alpine 3.25 en su lista de fin de soporte. pip-audit no informó avisos conocidos en la lista de ejecución. El informe local está en .release-reports/access-image/scan.json. La revisión fue defensiva, sin pruebas ofensivas ni certificación de producción. Repetir el análisis sobre cada imagen nueva.

Para revertir, restaurar juntas las imágenes del servicio y de la web y preservar el volumen y las órdenes de limpieza. Volver a la revisión anterior deja otra vez sin ruta al consumidor de metadatos.
