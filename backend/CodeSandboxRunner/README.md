# CodeSandboxRunner (`code-sandbox-runner`)

Sidecar opcional y endurecido para **Modo 3 — Code Mode** ([ADR-007](../../docs/ADR_CODE_MODE_SANDBOX.md), `AG-010`).

## Controles de aislamiento

- **Sin `eval()`, `exec()` ni `node:vm`:** cada script se ejecuta en un proceso hijo aislado `deno run --no-remote --no-npm --no-prompt --v8-flags=--max-old-space-size=128` con `clearEnv: true` y denegaciones explícitas de lectura, escritura, red, entorno, subprocesos, FFI y sistema.
- **Sin salida a internet ni puertos en host:** opera en una red Docker interna (`internal: true`) accesible únicamente por `agent-orchestrator-service`.
- **Contenedor endurecido:** `read_only: true`, `cap_drop: ["ALL"]`, `security_opt: ["no-new-privileges:true"]`, `mem_limit: 256m`, `cpus: 0.5`, `pids_limit: 64`.
- **Cero secretos:** nunca recibe JWTs, API keys, `DATABASE_URL` ni montaje de `./documents`.
- **Producción multi-tenant:** añadir `runtime: runsc` (gVisor) en el overlay `docker/compose/code-mode.yml`.

## Contrato interno

Consulta la [especificación OpenAPI](openapi.yaml) de las dos rutas.

El navegador solo se comunica con AgentOrchestrator. El coordinador no persiste datos y recibe código y evidencia autorizada por el orquestador. La red privada de Compose limita el acceso al servicio. Si se configura `SANDBOX_INTERNAL_TOKEN` externamente en ambos procesos, el coordinador exige `X-Sandbox-Token`. El perfil local no lo provisiona.

- `GET /health` devuelve `status`, `runtime` y `busy`. Antes de escuchar en el puerto interno 8090 se ejecuta un hijo que comprueba los siete permisos. Una ejecución en curso no invalida la salud.
- `POST /execute` recibe `application/json` con `code` (hasta 8192 bytes), `data` (objeto opcional) y `timeout_ms` (entero opcional de 500 a 10000). El plazo efectivo queda limitado por `CODE_SANDBOX_TIMEOUT_MS`, de 5000 ms por defecto. La lectura admite 256 KiB y cinco segundos. El script debe definir `function transform(data)` y devolver un valor JSON.
- La respuesta 200 contiene `ok`, `output`, `stdout` y `duration_ms`. Los fallos incluyen `error_code` y un mensaje público. El coordinador descarta stderr. El límite de 64 KiB se aplica a toda la salida estándar, incluido el marcador interno del resultado.
- El servicio admite un hijo simultáneo por contenedor. HTTP 429 incluye `Retry-After`. Los fallos de ejecución devuelven 422. El chat permite un reintento explícito desde la ejecución fallida.

El hijo recibe el programa por stdin y solo una ruta fija de caché en tmpfs. El coordinador no necesita permisos de lectura ni escritura sobre documentos. La salida se trata como contenido no confiable. El análisis estático complementa el aislamiento de Deno y del contenedor.

Para construir los perfiles usa `compose.yaml` desde la raíz como indica el [README principal](../../README.md). Con el contenedor de prueba ya saludable, `TEST_DENO_CONTAINER=1` permite ejecutar la prueba de permisos de pytest dentro de la imagen cuando no hay Deno en el host.
