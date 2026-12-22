# RagDocsEmbedding

> Evidencia transversal fechada: [verificación de entrega](../../../docs/release/README.md) (histórico de auditorías en el historial de Git).

## Overview
RagDocsEmbedding es un microservicio FastAPI que ingiere documentos para el sistema RAG. Conserva el original, extrae texto (con OCR si hace falta), lo divide en fragmentos estructurales y genera embeddings locales E5 en PostgreSQL con pgvector. Expone carga individual y por lotes, reindexación, consulta de estado, sondas de salud y dos funciones opcionales desactivadas por defecto: sincronización de carpetas del servidor y embeddings de consulta para RagDocsChat.

## API Endpoints

### Health
- `GET /api/v1/health`: vida del proceso. Responde `{"status": "ok"}`.
- `GET /api/v1/health/db`: PostgreSQL y privilegios de `embedding_runtime`. Comprueba las columnas que el servicio lee y que puede insertar, actualizar y reemplazar fragmentos. El contenido de los fragmentos no es legible para este rol, por diseño. Si algo falla responde `503` y registra el tipo y el SQLSTATE, sin SQL.
- `GET /api/v1/health/ai`: comprueba que existen los archivos del modelo E5 (`config.json`, `modules.json`, `model.safetensors` y `tokenizer.json`) y que está el binario de Tesseract, sin cargar los pesos. Si falta algo responde `503`.

### Documentos (JWT de Auth)
- `POST /api/v1/documents/upload`: sube un documento (multipart).
  - **Campos:** `file`, `metadata` (JSON opcional, hasta 64 KiB) y `process` (por defecto `true`).
  - **Cabecera opcional:** `Idempotency-Key`. Con la misma clave y el mismo propietario, o con el mismo `content_sha256`, devuelve el documento existente.
  - **Tipo de documento:** vale el declarado si está admitido. Si no, decide la extensión, de modo que un `.md` enviado como `application/octet-stream` o un `.csv` como `application/vnd.ms-excel` se aceptan.
  - **Formatos admitidos:** PDF, DOCX, XLSX, PPTX, TXT, Markdown, CSV, PNG, JPEG y TIFF. Cualquier otro tipo responde `415` antes de almacenar o registrar nada.
  - **Errores:** `413` si se supera algún límite, `422` si el documento no tiene texto extraíble o supera los límites de extracción (queda `FAILED` y el original se conserva para reintentar), y `409` con `code: "document_relation_changed"` si cambió la empresa o el área.
- `POST /api/v1/documents/import-batch`: importa un ZIP de hasta 25 MiB o hasta 100 notas `.md`, `.markdown` o `.txt` de hasta 5 MiB cada una.
  - **Respuesta:** `batch_id`, los totales `created`, `reused`, `rejected` y `failed`, e `items` con `path_rel`, `status`, `document_id` y `reason` para cada elemento.
  - **Nada se trunca:** un ZIP mayor responde `413` y una nota mayor queda `rejected` con `FILE_TOO_LARGE`.
  - **Otros rechazos:** rutas con `..` (`PATH_TRAVERSAL`), enlaces simbólicos, compresión sospechosa (`ZIP_BOMB_RATIO`, `ZIP_BOMB_SIZE`), extensiones no admitidas y más de 100 archivos.
  - **Fallos de indexación:** una nota que no se puede indexar queda `failed` (`EXTRACTION_FAILED` o `PROCESSING_FAILED`) con su `document_id`, y el lote continúa. `409 document_relation_changed` detiene el lote.
- `POST /api/v1/documents/{document_id}/process` y `POST /api/v1/documents/{document_id}/reindex`: alias de la misma operación. Drive usa `process` y los scripts de entrega `reindex`. Responden `{"document_id", "status": "PROCESSED"}`; `404` si no existe o no puedes gestionarlo (indistinguible), `409` si otro proceso lo está indexando, `422` por extracción y `503` si el modelo no está disponible.
- `GET /api/v1/documents/{document_id}/status`: devuelve `document_id`, `filename`, `status` (`PENDING`, `REINDEX_REQUIRED`, `PROCESSING`, `PROCESSED` o `FAILED`), `mime_type` y `storage_path`. Responde `404` si no existe o no lo puedes ver.
- `POST /api/v1/documents/sync-local/preview` y `.../apply`: sincronización incremental por SHA-256 de una carpeta del servidor. Está **desactivada por defecto** (`404`); consulta [Sincronización de carpetas locales](#sincronización-de-carpetas-locales).

### Interno
- `POST /api/v1/internal/embed-query`: embedding E5 de consulta (`query:`) para RagDocsChat. Está **desactivado** (`404`) mientras `EMBEDDING_INTERNAL_TOKEN` esté vacío. Con el token configurado exige la cabecera `X-Internal-Service-Token` con el mismo valor (`403` si falta o no coincide). El gateway web reenvía esta ruta, así que no debe quedar abierta.

### Límites de extracción

La carga admite archivos de hasta 20 MiB y metadatos JSON de hasta 64 KiB. El cuerpo multipart tiene un margen adicional de 128 KiB. El margen de `import-batch` es de 25 MiB + 128 KiB. Ambos límites se aplican antes de interpretar el multipart.

La extracción admite hasta 200 páginas de PDF, 1024 entradas y 64 MiB descomprimidos por DOCX, imágenes de hasta 16 megapíxeles y un máximo de 20 segundos por operación OCR. El texto extraído se limita a un millón de caracteres. Los límites de extracción devuelven `422`.

El procesamiento solo lee archivos bajo `DOCUMENT_STORAGE_BASE_PATH`. Se admiten rutas relativas y rutas locales históricas que resuelvan dentro de ese directorio. Los límites de extracción también se aplican al reindexar archivos existentes. Si falla el registro inicial, se elimina el archivo recién escrito. Si falla el procesamiento después del registro, el archivo se conserva para poder reintentar.

La ingesta genera vectores normalizados de 384 dimensiones en CPU, en lotes de hasta 32 fragmentos y con un máximo de 2048 fragmentos por documento. Usa los mismos pesos Safetensors que el chat y el prefijo `passage:` para indexar. El modelo se descarga y verifica al construir la imagen, y se carga desde archivos locales en un hilo al arrancar. Así, la primera carga no espera los pesos: 0,15 s frente a 3,05 s antes de precargarlos. El servicio usa unos 745 MiB residentes desde el arranque. Los documentos sin texto extraíble y los vectores inválidos se rechazan antes de reemplazar el índice. [Revisión fijada del modelo](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3)

Durante la indexación, las consultas siguen viendo el último estado confirmado. Un intento simultáneo sobre el mismo documento devuelve `409`. Al terminar, los nuevos fragmentos y el estado `PROCESSED` se confirman juntos. Si falla una reindexación, se mantiene el índice anterior. Una primera indexación fallida queda como `FAILED`.

La indexación es síncrona. No hay ingesta asíncrona soportada: `process_document_worker` no tiene ejecutor y la antigua variable `ASYNC_INGEST_ENABLED` ya no tiene efecto.

## Data Models

Los esquemas completos están en `/openapi.json`.

- `DocumentUploadResponse`: `document_id`, `filename`, `status` (`DocumentStatus`), `mime_type`, `storage_path` y `metadata`.
- `DocumentProcessResponse`: `document_id` y `status` (siempre `PROCESSED`).
- `DocumentStatusResponse`: `document_id`, `filename`, `status` (`DocumentStatus`), `mime_type` y `storage_path`.
- `BatchImportResponse`: `batch_id`, `created`, `reused`, `rejected`, `failed` e `items` (`path_rel`, `status` ∈ `created`, `reused`, `rejected`, `failed`, `document_id` y `reason`).

## Authentication
Las rutas documentales requieren un JWT de acceso de Auth con firma RSA válida, `user_id` entero positivo y `exp` entero vigente. Cargar, por archivo o por lote, requiere el permiso activo `upload_documents`, administración del tenant activo o acceso de superadministrador. Google Drive reenvía el JWT del usuario y se rige por la misma regla.

El propietario, los administradores del tenant documental y quienes tengan `manage_documents` en ese tenant activo pueden procesar y reindexar. Los superadministradores tienen acceso global. Compartir un grupo da acceso al estado dentro del tenant, sin conceder permiso de reindexación. Las columnas de propiedad y tenant tienen prioridad sobre los metadatos históricos. La sincronización de carpetas exige administración del tenant activo o superadministrador.

## Architecture
- **FastAPI** para la capa API y **Pydantic** para validar peticiones y respuestas.
- **SQLAlchemy** con **PostgreSQL** y pgvector (HNSW y FTS).
- `sentence-transformers` con E5 en CPU, y Tesseract 5.5.4 para OCR.
- **Docker**, con usuario no root y runtime sin pip.

Capas: `interfaces` (rutas, esquemas y límites HTTP), `application` (casos de uso con puertos), `domain` (entidades y estados) e `infrastructure` (PostgreSQL, almacenamiento, extractores y modelo).

## Project Structure
- `app/main.py`: FastAPI, middleware, manejadores de error y precarga del modelo.
- `app/interfaces/api/`: rutas `v1`, esquemas, utilidades de formulario (MIME) y límites de cuerpo.
- `app/application/documents/use_cases/`: carga, lote, ingesta, extracción y sincronización local.
- `app/application/embeddings/use_cases/`: fragmentación estructural y embeddings.
- `app/domain/`: entidades de dominio.
- `app/infrastructure/`: base de datos, almacenamiento, extractores y proveedor E5.
- `app/config/`: configuración, seguridad y logging.
- `app/shared/`: límites y errores compartidos.

## Running the Service

Desde la raíz del repositorio, prepara el entorno según el [README principal](../../../README.md) y ejecuta:

```sh
docker compose -f docker/docker-compose.yml config --quiet
docker compose -f docker/docker-compose.yml up -d --build --wait rag-document-embedding-service
curl http://localhost:8003/api/v1/health/db
curl http://localhost:8003/api/v1/health/ai
```

Compose pasa las variables de ingesta explícitamente y comprueba el acceso a PostgreSQL y a la clave JWT pública antes de declarar el servicio sano. CORS admite `http://localhost:3000` y `http://127.0.0.1:3000` por defecto, con los métodos `GET` y `POST` y las cabeceras `Authorization`, `Content-Type`, `Idempotency-Key` y `X-CSRFToken`. Para otro origen, configura `EMBEDDING_CORS_ORIGINS` como arreglo JSON.

`MAX_CHUNK_SIZE` y `CHUNK_OVERLAP` se expresan en caracteres. El tamaño debe ser positivo y el solapamiento debe estar entre cero y el tamaño del fragmento menos uno. Fuera de Compose, ejecuta desde este directorio con las dependencias instaladas. Configura `DATABASE_URL`, `DOCUMENT_STORAGE_BASE_PATH` y `AUTH_JWT_PUBLIC_KEY_PATH` en el entorno o en el `.env` del servicio, y `E5_MODEL_DIR` si los pesos no están en `/opt/e5-model`. Inicia con `python -m uvicorn app.main:app --port 8003`.

Compose provisiona el rol `embedding_runtime` después del esquema. El servicio puede registrar documentos, actualizar su estado y reemplazar sus fragmentos. Para cambiar su contraseña local, configura `EMBEDDING_DB_PASSWORD` y vuelve a ejecutar el comando de arranque.

La imagen usa UID y GID 10004 por defecto. El directorio compartido `documents` debe admitir escritura por parte del usuario del contenedor. En Linux, crea el directorio con `mkdir -p documents` y configura `EMBEDDING_UID` y `EMBEDDING_GID` en `.env` con los valores de `id -u` e `id -g` de un usuario no root que pueda escribir allí. El chequeo de arranque comprueba ese permiso.

### Logs

Los fallos se registran en `app.errors` con método, plantilla de ruta (sin ids), tipo de excepción y SQLSTATE. Nunca incluyen SQL, parámetros, metadatos ni rutas de archivo. Un `AppError` inesperado o un error de base de datos responde `500` con un mensaje genérico. `app.health` registra los fallos de readiness, y `app.startup` la precarga del modelo.

### Sincronización de carpetas locales

Solo se habilita si defines `LOCAL_SYNC_BASE_PATH` con una carpeta dedicada. Esa carpeta no puede solaparse con `DOCUMENT_STORAGE_BASE_PATH` (los originales de todas las empresas) ni con `LOCAL_SYNC_STATE_DIR`; si se solapan, el servicio responde `503`.

`root_dir` se resuelve relativo a esa carpeta, y lo que quede fuera responde `403`. El índice SHA-256 se guarda por tenant y usuario en `LOCAL_SYNC_STATE_DIR`, por defecto `<almacén>/.sync_state`. Solo la administración del tenant activo o superadmin puede usarla. Todo lo que haya en la carpeta será importable por esas personas.

### Embeddings de consulta compartidos

Para que RagDocsChat delegue los embeddings de consulta, configura el mismo secreto aleatorio, de al menos 32 caracteres, en `EMBEDDING_INTERNAL_TOKEN` (este servicio) y en `SHARED_EMBEDDING_INTERNAL_TOKEN` (chat). Configura además `SHARED_EMBEDDING_SERVICE_URL`. Sin el token, la ruta queda desactivada.

### Pruebas

Con el servicio levantado, ejecuta la suite en su imagen de pruebas, que tiene 104 pruebas. Los registros sintéticos se preparan con credenciales separadas y la ingesta se prueba con el rol de ejecución.

```sh
docker compose -f docker/docker-compose.yml run --build --rm embedding-tests
```

El recorrido E2E usa login real de Auth, el servicio en ejecución, E5 y OCR: carga, 415, permisos, estado, reindexación, lote, rutas desactivadas y CORS. Crea y retira un tenant y tres usuarios sintéticos, e imprime `CLEANUP_FILE` por cada original que debes borrar de `documents/`. Nunca lo ejecutes contra producción.

```sh
docker compose -f docker/docker-compose.yml run --rm --no-deps embedding-tests python tests/e2e_flow.py
```

### Verificación de la imagen

El runtime no incluye `pip` ni `ensurepip`. El grafo se valida durante el build y el inventario se obtiene con `importlib.metadata`. OCR usa Tesseract 5.5.4 compilado desde fuente con checksum fijo, sin archivo/curl ni libxml2/libarchive/libcurl del sistema. Se conservan las licencias y los idiomas inglés y español, y `tests/test_native_ocr.py` prueba la extracción real de una imagen sintética.

Reconstruye **sin caché** antes de auditar o desplegar:

```sh
docker compose -f docker/docker-compose.yml build --pull --no-cache rag-document-embedding-service
```

`--pull` no invalida la capa de `apt-get upgrade`, así que una construcción con caché puede omitir correcciones de Debian ya publicadas. Para inventario, SO y paquetes empaquetados, usa el verificador transversal sobre las imágenes realmente levantadas. No instales el auditor en runtime.

El 18 de diciembre de 2026, Trivy 0.74.0 analizó la imagen reconstruida sin caché (`sha256:55d270f1…`, Debian 13.8). Reportó 50 coincidencias HIGH en 14 CVE de Debian, todas sin versión corregida y ninguna crítica, y ninguna en paquetes Python. El CVE crítico anterior de libxml2 (CVE-2026-6653) ya no aplica porque la imagen no incluye libxml2. La evidencia consolidada vigente se mantiene en [verificación de entrega](../../../docs/release/README.md). Los escaneos anteriores conservan su valor histórico y no describen esta imagen.

## Example Requests

**Subir documento**
```
POST /api/v1/documents/upload
Content-Type: multipart/form-data
file: contrato.pdf
metadata: {"project": "Alpha"}
process: true
Authorization: Bearer <token>
```

**Importar lote**
```
POST /api/v1/documents/import-batch
Content-Type: multipart/form-data
files: vault.zip
process: true
Authorization: Bearer <token>
```

**Reindexar documento existente**
```
POST /api/v1/documents/{document_id}/reindex
Authorization: Bearer <token>
```

**Consultar estado de documento**
```
GET /api/v1/documents/{document_id}/status
Authorization: Bearer <token>
```

## License
Este proyecto está licenciado bajo los términos del archivo LICENSE del repositorio.

## Conflictos de empresa y área

Con las [relaciones SQL activadas por defecto](../../../scripts/database/docs/OPERATIONS.md#áreas-y-documentos--segundo-incremento-plat-001b), una empresa o un área cambiada o inválida durante la carga devuelve 409 con `code: "document_relation_changed"`. El escritor revierte también los fallos al confirmar y permite reutilizar la sesión. La capa de carga retira el original recién creado y no inicia el procesamiento.

Solo ese código garantiza que el rechazo no creó ningún documento. Otros conflictos o fallos de compensación no llevan el marcador. Recarga la sesión antes de reenviar. El contrato de las cargas globales o sin área no cambia.

## Identidad vigente

Antes de autorizar, el servicio valida el JWT y consulta el perfil actual en `AUTH_IDENTITY_URL` de Auth. En Compose es `http://auth-service:8001/api/users/me/`; en ejecución directa, loopback 8001. Usa los grupos, membresías y privilegios actuales, incluidos sus alias heredados.

Auth rechaza las cuentas inactivas, eliminadas o con contraseña cambiada. Un error de autenticación responde 401, y Auth no disponible o una respuesta inválida responden 503. No hay caché, ni proxies de entorno, ni redirecciones del Bearer, y el timeout de socket es de cinco segundos. Las pruebas unitarias simulan Auth; el E2E y la verificación transversal comprueban la identidad con Auth y PostgreSQL reales.
