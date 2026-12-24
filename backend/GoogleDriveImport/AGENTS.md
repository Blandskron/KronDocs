# Trabajar en GoogleDriveImport

Skill del componente: [documental-drive](../../.agents/skills/documental-drive/SKILL.md).

Lee el [README](README.md), las [reglas raíz](../../AGENTS.md) y la [verificación de entrega](../../docs/release/README.md). Delimita cada cambio en su PR y conserva los contratos vigentes.

DRIVE-002/003 establece el runtime factory y el rol drive_runtime. Conexión/historial siguen globales por usuario; el acceso exige permiso vigente de grupo del tenant activo o superusuario actual. No mantener transacciones/locks durante red. GOOGLE_DRIVE_ENABLED=false permite operar sin secretos Google; no reactivar OAuth como efecto de una migración ni declarar resueltas importaciones o coordinación web pendientes.

DRIVE-004 introduce intentos PKCE/state consumidos antes del canje, envelope/keyring y lease/versión SQL para connect/refresh/revoke. Conserva los tombstones DISCONNECTED y REVOKE_PENDING: no sustituirlos por DELETE ni dar revocación por confirmada ante un timeout. Rotar solo con plan offline revisado y comparación de versión/hash; no convertir grants LEGACY en ACTIVE al recifrar. Los dos callbacks comparten oauth-flow/useDriveConnection y el cliente estable de sesión; el identificador local debe sobrevivir a la redirección Google, pero cambiar al iniciar otra sesión. Picker valida cliente/aplicación y permissionId con su token efímero, separado de los tokens guardados por el backend. Consulta el procedimiento actualizado del README antes de modificar estos contratos.

## Fronteras y contratos

En `sync-delta`, compara la versión obtenida de Google con el diario del dueño y tenant activos. La selección del cliente nunca autoriza sustituir documentos. Las altas pasan por `import_files`. Conserva las revisiones pendientes para revisión hasta que Biblioteca confirme de forma idempotente una versión real.

DRIVE-005 usa operation_id, hash/tenant, lease SQL y diario por archivo. Los escritores antiguos sin lease se retiraron: usa claim_import/journal_file/complete_operation y no confirmes un padre con archivos activos. Antes del POST de carga confirma UPLOADING; guarda el ID devuelto con process=false antes de pedir procesamiento. No conviertas una respuesta perdida en FAILED ni elimines marcadores para repetir una carga. La retención revisada conserva tombstones de operación/fuente y nunca borra documentos. La clave web y payload deben sobrevivir a refresh/recarga sin mezclarse entre cuentas/tenants. Consulta el README para límites, recuperación y mantenimiento; DRIVE-006 añade páginas con cursor por dueño/tipo/padre y el controlador compartido de importación/Picker; no reintroducir arrays ni duplicar operaciones.

- KronIAM y WorkspaceControl son dueños de [identidad](../../docs/identidad.md), actividad, tenant y permisos. No aceptar identidades alternativas. El contrato use_google_drive y conexión global/tenant debe ser explícito con sus consumidores.
- Revisa juntos schemas/rutas, ManageGoogleDriveImports, repositorio/cifrador/cliente Google, SQL, Compose y web: ApplicationsPage, DocumentSearchPage, AuthProvider, google-drive-import API y Picker. Los cambios de callback, páginas o estados exigen despliegue conjunto y pruebas de ambas páginas.
- Callback solo de un intento iniciado y ligado a usuario/navegador, aleatorio, corto y de un uso; validar/consumir antes de canjear. No inferir propiedad del state JSON ni convertir return_url en redirección libre. Verificar PKCE y coherencia de cuenta/cliente con el flujo Google realmente elegido.
- Tokens/client secrets/clave de cifrado nunca en DTO, logs, capturas o fixtures. No usar fallback/ejemplos para grants reales. Inventariar versiones y planear rotación/reautorización; no recifrar, revocar ni borrar conexiones existentes indiscriminadamente. Tratar refresh/reconnect/omisión de refresh/invalid_grant como transiciones diferentes.
- Ingesta posee permiso upload_documents, metadata de identidad y procesamiento. No confiar en metadata del cliente como autoridad. XLSX/PPTX no son formatos admitidos por su contrato actual: elegir conversión compatible o rechazar explícitamente. El máximo downstream no limita la memoria de descarga Drive.
- Acotar cuerpo, campos, metadata, lote, bytes reales, tiempo y concurrencia antes de coste remoto. No truncar silenciosamente el lote. En streaming/export contar bytes aunque falten o mientan tamaño/headers, sin fetch a URLs suministradas por el usuario.
- Library conserva el protocolo de locks por dueño/documento y carpeta/ancestros. Comprobar propiedad antes de Google y al asociar; no mantener locks durante descarga/upload. Preservar documento e ID si falla solo la asociación. No repetir uploads completados o ambiguos: idempotencia de asociación no equivale a idempotencia de importación.
- Estado y recuperación deben distinguir fallo conocido, upload confirmado y resultado ambiguo; no dar FAILED a un documento ya creado ni dejar RUNNING sin política. Cuotas, versión y clave de operación necesitan coordinación SQL, no solo flags en memoria.
- `docs/` contiene documentación/evidencia; código mantenido en app/tests y scripts de mantenimiento en scripts/. Conservar esquema, migradores y fuentes de evidencia hasta reemplazo probado. No añadir un plan duplicado del roadmap.

## Verificación

- Solo proveedores/transportes, documentos y claves sintéticos por defecto. No leer ni montar .env, documentos, grants o credenciales personales para probar errores. OAuth real requiere una tarea expresamente autorizada y un proyecto/cuentas de desarrollo.
- Usa un proyecto/volumen PostgreSQL dedicado y .env.example. Ejecuta drive-tests y Ruff según README; confirma limpieza SQL. Las nueve pruebas históricas solo cubren coordinación de carpetas y parciales; ampliar HTTP/identidad/OAuth/transporte/estados/concurrencia conforme cambie el código.
- Dos personas y tres roles, revocación, permisos/tenant, state ausente/ajeno/vencido/reutilizado, callbacks concurrentes y refresh/reconnect. Asegurar que un rechazo no llama Google ni pierde la conexión previa.
- Cubrir límites binarios/nativos y encabezados falsos, reintentos, fallo DB/proveedor/upload ambiguo, cancelación/reinicio y archivos temporales. Pruebas web Node/Chromium, sesión estable durante refresh, cuenta/tenant/desmontaje y accesibilidad cuando se toquen consumidores.
- Compose config desde raíz; provisión de rol repetible y login real/SQLSTATE negativos. Arranque nuevo y actualización sobre volumen existente; no presentar SET ROLE desde administrador como prueba de login restringido.
- Auditar inventario runtime, SO y copias vendorizadas por separado, identificando imagen/digest exactos. No atribuir un target test al runtime ni un escaneo Python a la imagen completa; registrar alertas y diferencias entre proveedores sin supresiones.
- Actualiza README y PR con comandos, contratos, resultados y limitaciones; conserva migradores y evidencia trazable.

DRIVE-007/008: mantener raíz read-only, tmpfs privado acotado y runtime sin instalador. Auditar imagen/archivo inmutables con audit_image.mjs y verificar su grafo separado; conservar todos los hallazgos y su disposición en la evidencia de entrega. No actualizar IMAGE_AUDIT sin reconstruir sus fuentes; CI genera su evidencia propia. Cancelar web solo detiene la espera: conservar clave/payload y descartar resultados tras cambio de contexto o desmontaje.
