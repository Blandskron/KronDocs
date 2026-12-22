# Migración Gradual de Autenticación Interna hacia KronIAM

Plan arquitectónico y operativo para sustituir gradualmente el servicio interno `backend/Auth` de **KronDocs — Document Intelligence** por **KronIAM**, consumiendo directamente su imagen oficial versionada de Docker Hub ([`blandskron/kroniam`](https://hub.docker.com/r/blandskron/kroniam), repositorio [`Blandskron/KronIAM`](https://github.com/Blandskron/KronIAM)), sin acoplamiento entre productos, sin duplicar autoridades de identidad y preservando datos históricos, aislamiento multi-tenant, seguridad y arranque local con Docker Compose.

**Estado actual.** `F0` cerrada (`KIAM-F0-T01`, `KIAM-F0-T02`), `KIAM-F1-T01` (`WorkspaceControl`) y `KIAM-F2-T01` (`workspace_principals`) completadas el `2026-12-21`. Ningún componente crítico en producción local ha sido eliminado ni sustituido. Siguientes tareas desbloqueadas de inmediato sin bloqueos externos: `KIAM-F1-T02` (extraer `/api/integrations/*` a `WorkspaceControl`), `KIAM-F1-T03` (extraer `/api/audit-logs/`), `KIAM-F1-T04` (extraer áreas/grupos documentales) y `KIAM-F2-T02` (reemplazar FK `tenant_memberships -> auth_user`). Las fases `F3` a `F6` están gobernadas por gates verificables sobre versiones publicadas de `blandskron/kroniam`.

| Documento | Contenido |
|---|---|
| [ADR-008 Frontera de identidad](../../ADR_KRONIAM_IDENTITY_BOUNDARY.md) | Decisión formal de aislamiento de BD, contrato `PrincipalContext`, mapeo de los 24 claims de `Auth` y conmutador `AUTH_PROVIDER` |
| [Compatibilidad y separación de responsabilidades](COMPATIBILITY_AND_RESPONSIBILITIES.md) | Frontera exacta entre IAM universal y dominio KronDocs, auditoría real contra `blandskron/kroniam:0.1.0.dev1` (`df85c31`) y brechas detectadas |
| [Mini-prompts para KronIAM](KRONIAM_MINI_PROMPTS.md) | Prompts independientes, agnósticos y accionables para verificar o implementar capacidades de IAM universal en `Blandskron/KronIAM` |
| [Backlog priorizado](BACKLOG.md) | Índice maestro de las 24 tareas (`F0`–`F6`) ordenadas por prioridad, puntos, gates de KronIAM y dependencias |
| [F0 · Contratos frontera y preview aislado](phases/F0.md) | ADR de identidad desacoplada y overlay opcional de prueba con `blandskron/kroniam:0.1.0.dev1` |
| [F1 · Extracción de dominio desde Auth](phases/F1.md) | Extracción de integraciones IA (Groq/Ollama), auditoría de negocio y estructura documental (`WorkspaceControl`) |
| [F2 · Desacoplamiento SQL y verificador unificado](phases/F2.md) | Proyección `workspace_principals`, eliminación de FKs/funciones SQL atadas a `public.auth_user` y adaptador `IdentityVerifier` |
| [F3 · Integración OIDC / OAuth 2.0](phases/F3.md) | Validación estándar RFC 7662 / JWKS / RFC 8707, bootstrap declarativo Compose/remoto y PKCE S256 en frontend |
| [F4 · Migración de datos y multiempresa](phases/F4.md) | Migración idempotente de usuarios/membresías, multiorganización, delegación de `/admin` y paridad Google/SMTP/MCP |
| [F5 · Coexistencia controlada, cutover y CI/CD](phases/F5.md) | Conmutación de autoridad única, simulacro de rollback, actualización de `verify.mjs`, respaldos y pipelines |
| [F6 · Retiro definitivo de Auth interno](phases/F6.md) | Eliminación de `backend/Auth`, contenedores/volúmenes legados, tablas Django en `documents_db` y código muerto |

---

## 1. Principios rectores

1. **Independencia arquitectónica:** KronIAM es y debe seguir siendo un IAM universal, autónomo y agnóstico. KronIAM **no** conoce tablas, modelos, áreas documentales, permisos cableados (`documents.*`) ni integraciones de IA (`Groq`/`Ollama`) de KronDocs. KronDocs consume únicamente la imagen oficial `blandskron/kroniam:<tag>@sha256:<digest>` y sus protocolos/APIs públicas, manteniendo bases de datos separadas (`kroniam_db` vs `documents_db`) sin tablas ni roles PostgreSQL compartidos.
2. **Separación estricta de responsabilidades:** Todo lo propio del negocio documental (configuración cifrada `secrets1.` de Groq y descargas de Ollama, auditoría de eventos documentales/MCP/Agentes, jerarquía de áreas con prevención de ciclos ligada a `documents`, visibilidad por documento/carpeta/asignación y perfil extendido con avatar privado) permanece en KronDocs fuera de `Auth`.
3. **Compatibilidad real verificada:** El roadmap parte de lo que **realmente existe** en `blandskron/kroniam:0.1.0.dev1` (commit `df85c31`, digest `sha256:c713605d09195ec514871375ca3ec69e6b487b735c26ce21712d2803e320f04d`: etapas `E1` y `E2` completadas; sin OAuth2/OIDC aún, planificado en `E3`). No se asumen endpoints ni claims inexistentes.
4. **Migración incremental sin doble autoridad:** Durante la transición coexisten el código adaptador `legacy` y `kroniam`, pero una variable explícita (`AUTH_PROVIDER=legacy|kroniam`) garantiza que **solo una autoridad emite y valida credenciales en cada instante**, evitando divergencia de revocaciones.
5. **Interoperabilidad por estándares abiertos:** Integración mediante OpenID Connect Core 1.0, OAuth 2.0 Authorization Code + PKCE S256 (RFC 7636), Discovery (RFC 8414), Token Introspection (RFC 7662) / JWKS (`kid`), Resource Indicators (RFC 8707) y RP-Initiated Logout. Configuración 100 % externa para operar KronIAM como contenedor local en Docker Compose o como servicio IAM remoto compartido por todo el ecosistema Kron.

---

## 2. Diagnóstico técnico del proyecto actual (KronDocs)

### 2.1 Radiografía del servicio interno `backend/Auth` (41 rutas / 73 operaciones)
La auditoría del código (`backend/Auth/users/`, `backend/Auth/core/`) demuestra que `Auth` no es un servicio de identidad aislado, sino un **monolito híbrido acoplado por base de datos** a `documents_db`:

- **Modelo de identidad:** Usa el modelo estándar `django.contrib.auth.models.User` (`public.auth_user` con PK `id` entero `int32`), más 2 tablas propias gestionadas por Django (`public.users_loginattemptbudget` y `public.users_googleidentity`) y 12 tablas de framework Django/SimpleJWT (`auth_group*`, `auth_permission`, `django_*`, `token_blacklist_*`), todas propiedad de `auth_migrate`.
- **Ocho modelos con `managed = False` sobre tablas SQL compartidas (`users/models.py:12-132`):** `Tenant` (`tenants`), `TenantArea` (`tenant_areas`), `TenantMembership` (`tenant_memberships`), `TenantGroup` (`tenant_groups`), `TenantGroupPermission` (`tenant_group_permissions`), `TenantUserGroup` (`tenant_user_groups`), `TenantIntegration` (`tenant_integrations`) y `AuditLog` (`audit_logs`).
- **JWT no estándar con claims pesados (`users/serializers.py:162-216`):** SimpleJWT RS256 (10 min access / 24 h refresh) montado por archivo (`auth_signing_keys` y `auth_verification_keys`). **No emite `sub`, `iss`, `aud` ni `kid`**. Incrusta 24 claims incluyendo `user_id` (`int`), `hash_password` (MD5 hex de `auth_user.password`), `is_superuser`, `tenant_memberships` completo, `active_tenant_id`, `active_area_id`, `active_role` y `active_permissions` (mezclando 16 permisos de rol en `TENANT_ROLE_PERMISSIONS` y 15 permisos de grupo en UI).
- **Lógica de producto incrustada en `Auth`:**
  - Router y configuración de proveedores LLM (`/api/integrations/ai/provider/`, `/api/integrations/groq/*`, `/api/integrations/ollama/*`), cifrado Fernet `secrets1.` y workers daemon en `core/gunicorn_config.py` (`resume_interrupted_pulls`) con `pg_advisory_lock`.
  - Consulta de auditoría transversal (`GET /api/audit-logs/`), cuya tabla `public.audit_logs` recibe escrituras directas de `Auth`, `DocsAccess`, `KnowledgeStudio` (`mcp.*`) y `AgentOrchestrator` (`agent.*`).
  - Árbol jerárquico de áreas documentales (`/api/users/tenant-areas/`) con columna `tenants.area_revision` y triggers SQL anti-ciclos ligados directamente a `public.documents`.

### 2.2 Acoplamientos detectados en los 13 microservicios restantes y PostgreSQL
| Grupo de servicios | Mecanismo actual de autenticación y autorización | Acoplamientos críticos a desacoplar |
|---|---|---|
| **7 servicios con validación HTTP en vivo:** `RagDocsChat` (8002), `RagDocsEmbedding` (8003), `DocsSearch` (8004), `DocsAccess` (8005), `DocsLibrary` (8006), `DocsTransfer` (8007), `Conversation` (8008) | `PyJWT` RS256 con `/app/auth_keys/public.pem` (`verify_aud=False`, exige `user_id: int > 0` y `token_type == "access"`) + llamada síncrona en cada request a `GET http://auth-service:8001/api/users/me/` validando las 17 claves del perfil legado. | Exigen `user_id` entero (incompatible con UUID `sub` de KronIAM); dependen de volumen local `public.pem` sin JWKS; `RagDocsChat` lee `public.tenant_integrations`; `DocsAccess` escribe en `public.audit_logs` e invoca además 3 funciones SQL sobre `public.auth_user`, `tenants` y `tenant_memberships`. |
| **3 servicios con verificación SQL directa:** `Profile` (8015), `DocsExport` (8016), `GoogleDriveImport` (8017) | `PyJWT` RS256 con `public.pem` exigiendo `user_id: int` y **`hash_password` (`[0-9A-F]{32}`)** + funciones SQL `SECURITY DEFINER`: `profile_identity_is_current(bigint, text)`, `export_identity_is_current(bigint, text)`, `drive_identity_is_current(bigint, text)` y `drive_access_is_allowed(bigint, text)`. | **Acoplamiento duro en BD:** las 4 funciones SQL hacen `SELECT ... FROM public.auth_user WHERE id = identifier AND upper(md5(password)) = fingerprint FOR SHARE`. Además `app.maintenance.avatars` en `Profile` consulta `public.auth_user`. |
| **2 servicios opcionales de IA/Agentes:** `KnowledgeStudio` (8018, incluye MCP `/api/v1/mcp`) y `AgentOrchestrator` (8019) | `KnowledgeStudio` valida `public.pem` local stateless (`require: ["exp", "user_id"]`, sin `verify_aud=False`); `AgentOrchestrator` valida `public.pem` + caché 10 s contra `AUTH_IDENTITY_URL` y propaga el JWT downstream. | `KnowledgeStudio` fallaría si un token estándar incluye `aud` sin configurar `audience`; ambos escriben en `public.audit_logs`; `AgentOrchestrator` lee `public.tenant_integrations`. |
| **1 sidecar aislado:** `CodeSandboxRunner` (red interna `code_sandbox_net`) | Token interno opcional `x-sandbox-token`; nunca recibe JWT de usuario ni accede a BD. | **Ninguno** (ya está 100 % desacoplado de `Auth`). |
| **Integridad SQL en `documents_db`:** `006_tenant_user_links.sql` (`005_tenant_user_links.sql`) | Columna `tenant_memberships.auth_user_id bigint GENERATED ALWAYS AS (...) STORED` que exige `user_id ~ '^[1-9][0-9]{0,9}$'` + `FOREIGN KEY (auth_user_id) REFERENCES public.auth_user(id) ON DELETE CASCADE`. | Impide almacenar UUIDs en `tenant_memberships.user_id` y bloquea cualquier eliminación de `public.auth_user` mientras la constraint exista. |

### 2.3 Acoplamientos en Frontend, Compose y CI/CD
- **Frontend (`frontend/`):** `LoginPage` envía credenciales directas por formulario (`POST /api/users/login/`, `/register/`, `/password-reset/*`, `/google/login/` con SDK GSI), decodifica claims del access token con `atob` en `auth.user.ts`, soporta modo `bearer` (`localStorage`) y `cookie` (`bd_access_token` + `csrftoken` vía `frontend/nginx.conf` `/gateway/*`), y concentra en `authClient` (`8001`) llamadas de `AdminPage`, `AuditLogsPage`, `SettingsAIPage`, `ProfilePage` y `DocumentSearchPage` (`listUsers`).
- **Compose y Secretos (`docker/compose/auth.yml`, `infra.yml`):** Cadena rígida `database-schema → auth-db-roles → auth-migrate → tenant-integrity → auth-bootstrap → auth-service`, tras la cual arrancan los demás microservicios esperando `auth-service: service_healthy` y montando `auth_verification_keys`.
- **Release y CI (`.github/workflows/ci-fast.yml`, `ci-integration.yml`, `scripts/release/verify.mjs`):** Aserciones explícitas sobre variables y montajes de `auth-service` en `ci-fast.yml`, ejecución de scripts `verify_auth_contract.py` y `test_tenant_*.py` dentro del contenedor `auth-service` mediante `docker compose exec auth-service python ...`, y job `auth-fast`.

---

## 3. Arquitectura objetivo y estrategia de identidad

### 3.1 Topología objetivo (Local en Docker Compose o KronIAM Remoto)

```mermaid
flowchart LR
    browser["Navegador · React + OIDC PKCE"]

    subgraph iamBoundary["Autoridad de Identidad (Contenedor local o URL remota)"]
        kroniam["KronIAM · blandskron/kroniam:<tag>\nOIDC / OAuth 2.0 · Consola · Cuenta"]
        kroniamDb[("kroniam_db + volumen /data\n(100% aislado de KronDocs)")]
        kroniam --> kroniamDb
    end

    subgraph krondocsStack["KronDocs · Dominio Documental"]
        web["Nginx · SPA y Gateway opcional"]
        ws["WorkspaceControl · Áreas, Grupos Doc,\nConfig IA (Groq/Ollama) y Auditoría"]
        apis["Microservicios Documentales, RAG,\nPerfil, Export, Drive, Studio y Agentes"]
        docsDb[("PostgreSQL 16 · documents_db\nworkspace_principals + pgvector")]
        web --> ws
        web --> apis
        ws --> docsDb
        apis --> docsDb
    end

    browser -->|"1. Authorization Code + PKCE S256"| kroniam
    browser -->|"2. App y APIs con Access Token"| web
    ws -->|"3. Introspection RFC 7662 / JWKS"| kroniam
    apis -->|"3. Introspection RFC 7662 / JWKS"| kroniam
```

- **Modo local por defecto (`docker compose up -d`):** Compose levanta `kroniam` desde la imagen oficial `blandskron/kroniam:<versión>` conectada a una base lógica separada `kroniam_db` (con rol dedicado `kroniam_runtime` sin permisos sobre `documents_db`) y su volumen `/data` propio (`kroniam_data`).
- **Modo servicio remoto:** Basta con omitir el contenedor local y apuntar `KRONIAM_ISSUER` / `KRONIAM_INTERNAL_BASE_URL` y `VITE_OIDC_ISSUER` a una instancia corporativa externa de KronIAM sin tocar código ni esquemas.

### 3.2 Estrategia de mapeo de identidades sin reescritura destructiva (`workspace_principals`)
Todas las tablas de negocio de `documents_db` (`documents`, `conversations`, `user_profiles`, `document_exports`, `google_drive_*`, `transfer_events`, `notifications`, `audit_logs`, `studio.*`, `agents.*`) ya almacenan el identificador de usuario como **`TEXT`** (`"1"`, `"2"`, …).

Para evitar migraciones masivas de claves primarias/foráneas sobre datos históricos y permitir al mismo tiempo UUIDs nativos de KronIAM:

1. Se introduce en `documents_db` la tabla **`public.workspace_principals`**:
   - `principal_id TEXT PRIMARY KEY` — Identificador interno estable del sujeto en KronDocs.
   - `external_issuer TEXT` y `external_sub TEXT` (`UNIQUE (external_issuer, external_sub)`) — Vínculo inmutable con el `(iss, sub)` UUID de KronIAM.
   - `email TEXT`, `display_name TEXT`, `status TEXT` (`ACTIVE`, `SUSPENDED`, `DELETED`), `is_platform_admin BOOLEAN DEFAULT FALSE`, `synced_at TIMESTAMPTZ`.
2. **Cuentas heredadas migradas:** Conservan su `principal_id` original (`"1"`, `"2"`, …) y reciben su par `(kroniam_issuer, kroniam_uuid_sub)`. **Cero filas históricas de documentos, chats, artefactos o avatares necesitan modificarse.**
3. **Cuentas nuevas nacidas en KronIAM:** Al autenticarse por primera vez (o sincronizarse), crean su fila con `principal_id = external_sub` (UUID en texto), soportado nativamente por todas las columnas `TEXT` de `documents_db`.

### 3.3 Fases de la migración gradual

| Fase | Nombre | Gate de KronIAM | Resultado verificable |
|---|---|---|---|
| **[F0](phases/F0.md)** | Contratos frontera y preview aislado | `0.1.0.dev1` (actual) | ADR aprobado y `blandskron/kroniam:0.1.0.dev1` arrancando aislado en perfil opcional sin tocar `Auth` |
| **[F1](phases/F1.md)** | Extracción de dominio desde `Auth` | Ninguno (100 % local) | `WorkspaceControl` asume `/api/integrations/*` (Groq/Ollama), `/api/audit-logs/` y áreas/grupos documentales |
| **[F2](phases/F2.md)** | Desacoplamiento SQL y `IdentityVerifier` | Ninguno (100 % local) | `workspace_principals` activo; fin de FKs/funciones SQL contra `public.auth_user` y fin de `user_id: int` / `hash_password` |
| **[F3](phases/F3.md)** | Integración estándar OIDC / OAuth 2.0 | KronIAM `>= 0.3.0` (`E3`) | Backend valida tokens de KronIAM (RFC 7662 / JWKS / RFC 8707), bootstrap Compose automatizado y login PKCE en React |
| **[F4](phases/F4.md)** | Migración de datos y paridad multiempresa | KronIAM `>= 1.0.0` / `1.1.0` (`E4`+`E5`/`E6`) | Usuarios y empresas migrados sin pérdida; multiorganización, Google OIDC, SMTP y audiencia MCP operativos |
| **[F5](phases/F5.md)** | Coexistencia controlada, cutover y CI/CD | KronIAM estable (`E3`–`E5`) | `AUTH_PROVIDER=kroniam` por defecto, simulacro real de rollback probado y suite `verify.mjs` + CI en verde |
| **[F6](phases/F6.md)** | Retiro definitivo de `Auth` interno | `F5` cerrada y validada | `backend/Auth/`, `auth.yml`, volúmenes RSA legados y tablas Django en `documents_db` eliminados por completo |

---

## 4. Matriz de riesgos

Probabilidad (`P`) e Impacto (`I`) de 1 a 5 (`Exposición = P × I`).

| ID | Riesgo | P | I | Exp. | Mitigación | Fase |
|---|---|---:|---:|---:|---|---|
| `RK-01` | Asumir en KronDocs capacidades OIDC/multiorganización aún no publicadas en `blandskron/kroniam:0.1.0.dev1` | 5 | 5 | **25** | Ejecutar primero `F0`–`F2` (desacoplamiento interno) y condicionar `F3`–`F6` a los gates objetivos verificados mediante los [mini-prompts en KronIAM](KRONIAM_MINI_PROMPTS.md) | `F0`–`F4` |
| `RK-02` | Desajuste de `issuer` entre navegador (`http://localhost:8001`) y red interna Docker (`http://kroniam:8000`) | 4 | 4 | **16** | Separar URL pública canónica (`KRONIAM_ISSUER`) de endpoints internos de transporte/introspección o discovery verificados en `MP-02` y `KIAM-F3-T01` | `F3` |
| `RK-03` | Latencia adicional por introspección síncrona (`ADR-05` de KronIAM) en peticiones RAG/búsqueda concurrentes | 3 | 4 | **12** | Caché local en memoria por hash SHA-256 del token con TTL corto (`15 s`) invalidable y medición con `benchmark_local_budget.py` (`MP-02`, `KIAM-F3-T01`) | `F3`, `F5` |
| `RK-04` | Cuentas heredadas en `public.auth_user` sin email, con emails duplicados o con hashes PBKDF2 al migrar a KronIAM (que exige email único y Argon2id ≥ 15 chars) | 4 | 4 | **16** | Preflight de solo lectura en `KIAM-F4-T01`, normalización asistida antes del corte y soporte de importación/activación controlada en KronIAM (`MP-08`) | `F4` |
| `RK-05` | Doble autoridad de identidad durante la coexistencia (tokens de `Auth` y `KronIAM` aceptados a la vez) | 2 | 5 | **10** | Selector excluyente `AUTH_PROVIDER=legacy\|kroniam`; jamás aceptar ambos emisores simultáneamente en el mismo arranque | `F2`–`F5` |
| `RK-06` | Pérdida de revocación inmediata en `Profile`, `DocsExport` y `GoogleDriveImport` al retirar `hash_password` MD5 | 3 | 4 | **12** | Reemplazar las funciones SQL MD5 por introspección RFC 7662 + estado `ACTIVE` en `workspace_principals` | `F2`, `F3` |
| `RK-07` | Contaminar KronIAM con lógica documental, áreas jerárquicas o configuración Groq/Ollama | 2 | 5 | **10** | Extraer todo el dominio no-IAM a `WorkspaceControl` en `F1` y prohibir dependencias específicas en los mini-prompts | `F1` |
| `RK-08` | Ruptura de los scripts de CI (`ci-integration.yml`, `verify.mjs`) que ejecutan pruebas Python dentro del contenedor `auth-service` | 4 | 3 | **12** | Reubicar los runners de pruebas SQL/contratos a contenedores de dominio (`WorkspaceControl` / `database-schema`) antes de retirar `auth-service` | `F5`, `F6` |

Volver al [Roadmap general de KronDocs](../../ROADMAP.md).
