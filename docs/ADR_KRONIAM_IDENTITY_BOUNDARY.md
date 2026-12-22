# ADR-008 — Frontera de Identidad entre KronIAM y KronDocs, Contrato `PrincipalContext` y Política de Autoridad Única (`KIAM-F0-T01`)

**Estado:** Aprobado  
**Fecha:** 2026-12-21  
**Ámbito:** Transversal (`backend/*`, `frontend/`, `scripts/database/`, `docker/`)  
**Roadmap relacionado:** [Migración hacia KronIAM](roadmaps/kroniam-migration/README.md) · [Compatibilidad y responsabilidades](roadmaps/kroniam-migration/COMPATIBILITY_AND_RESPONSIBILITIES.md)

---

## 1. Contexto

El servicio interno `backend/Auth` (Django + SimpleJWT) concentra actualmente responsabilidades heterogéneas que acoplan a los microservicios documentales y a la base `documents_db` con detalles internos de implementación:

1. **Acoplamiento de esquema y tipo de identificador:** `public.auth_user` usa clave primaria entera (`int32`), la tabla `public.tenant_memberships` impone una columna generada `auth_user_id bigint` con `FOREIGN KEY` hacia `public.auth_user(id)`, y los verificadores de 11 microservicios exigen `user_id` entero positivo (`int > 0`), incompatible con sujetos `sub` UUIDv4 estándar de OIDC/KronIAM.
2. **Acoplamiento de revocación por hash MD5 de contraseña:** `Profile`, `DocsExport` y `GoogleDriveImport` validan el claim propietario `hash_password` (MD5 hexadecimal de `auth_user.password`) mediante funciones SQL `SECURITY DEFINER` que consultan directamente `public.auth_user`.
3. **Claims pesados sin estándares OIDC:** Los JWT RS256 emitidos por `Auth` incrustan 24 claims (incluyendo `tenant_memberships` completo y alias duplicados `grupos`/`permisos`), omiten `sub`, `iss`, `aud` y `kid`, y se verifican montando un archivo `public.pem` mediante volumen Docker compartido (`auth_verification_keys`) sin descubrimiento OIDC ni JWKS.
4. **Lógica de producto dentro del servicio de identidad:** `Auth` administra rutas de configuración de IA (`/api/integrations/*`, cifrado `secrets1.` de Groq y descargas/reanudación de Ollama), consulta de auditoría de negocio (`GET /api/audit-logs/`) y árboles jerárquicos de áreas documentales (`tenant_areas`).

Para migrar gradualmente hacia la imagen oficial de Docker Hub [`blandskron/kroniam`](https://hub.docker.com/r/blandskron/kroniam) sin romper la independencia de ambos productos ni debilitar la seguridad durante la transición, se requiere fijar una frontera arquitectónica estricta antes de modificar código o esquemas.

---

## 2. Decisión

### 2.1 Aislamiento físico y lógico de datos y despliegue

- **Bases de datos separadas:** KronIAM opera exclusivamente contra su propia base de datos lógica (`kroniam_db` con rol dedicado `kroniam_runtime` sin permisos sobre `documents_db`, o una instancia PostgreSQL externa). KronDocs opera exclusivamente contra `documents_db`.
- **Volúmenes separados:** Las claves maestras, secretos de instancia y estado de KronIAM viven únicamente en su volumen `/data` (`kroniam_data`). KronDocs no monta archivos internos ni volúmenes de claves de KronIAM.
- **Cero acoplamiento de código ni dominio:** KronIAM permanece 100 % agnóstico de KronDocs. Ninguna tabla documental, permiso `documents.*`, área jerárquica (`tenant_areas`), metadato fiscal (`tax_id`), auditoría documental/MCP/agentes (`public.audit_logs`) ni integración LLM (`Groq`/`Ollama`) se traslada a KronIAM. Todas esas responsabilidades se mantienen en KronDocs (`WorkspaceControl` y microservicios de dominio).

### 2.2 Contrato canónico interno `PrincipalContext`

Todos los microservicios backend de KronDocs (`RagDocsChat`, `RagDocsEmbedding`, `DocsSearch`, `DocsAccess`, `DocsLibrary`, `DocsTransfer`, `Conversation`, `Profile`, `DocsExport`, `GoogleDriveImport`, `KnowledgeStudio`, `AgentOrchestrator` y el nuevo `WorkspaceControl`) consumirán únicamente un objeto inmutable `PrincipalContext` entregado por el adaptador `IdentityVerifier`, nunca el payload crudo del token ni consultas directas a `public.auth_user`.

```python
@dataclass(frozen=True, slots=True)
class TenantMembershipContext:
    membership_id: str
    tenant_id: str
    tenant_name: str
    area_id: str | None
    area_name: str | None
    role: str                      # "TENANT_ADMIN" | "LEADER" | "USER"
    groups: tuple[str, ...]
    group_ids: tuple[str, ...]
    permissions: frozenset[str]


@dataclass(frozen=True, slots=True)
class PrincipalContext:
    principal_id: str              # TEXT canónico en documents_db (entero legado en str o UUID sub)
    external_issuer: str           # "legacy:krondocs-auth" o KRONIAM_ISSUER canónico
    external_sub: str              # ID legado en str o UUID sub emitido por KronIAM
    email: str                     # Puede ser "" solo en cuentas legadas previas al saneamiento F4
    display_name: str
    is_platform_admin: bool        # Equivalente desacoplado de administración global de plataforma
    active_tenant_id: str | None
    active_area_id: str | None
    active_role: str | None        # "TENANT_ADMIN" | "LEADER" | "USER" | "SUPERADMIN" | None
    active_permissions: frozenset[str]
    memberships: tuple[TenantMembershipContext, ...] = ()
```

**Reglas del contrato `PrincipalContext`:**

1. `principal_id` es siempre `str` no vacío (`1..128` caracteres ASCII imprimibles). Ningún microservicio puede exigir que sea numérico ni castearlo a `int`/`bigint`.
2. Para usuarios migrados desde `backend/Auth`, `principal_id` conserva su identificador textual previo (`"1"`, `"2"`, …) mapeado mediante `(external_issuer, external_sub)` en `public.workspace_principals`, evitando reescribir tablas históricas. Para usuarios nuevos creados en KronIAM, `principal_id == external_sub` (UUIDv4).
3. Ningún microservicio de negocio puede depender de `hash_password`, `password`, `django_session` ni de privilegios Django (`is_staff`, `auth_group`, `auth_permission`).
4. En el frontend, el cliente de sesión consume un DTO equivalente entregado por el endpoint de sesión (`GET /api/v1/session/me` en `WorkspaceControl` en modo `kroniam`, o `GET /api/users/me/` en modo `legacy`) y **no** asume que el access token sea un JWT decodificable con `atob` (compatibilidad con tokens opacos de KronIAM según `ADR-05`).

### 2.3 Mapeo completo de los 24 claims actuales de `Auth` hacia `PrincipalContext`

Referencia inspeccionada: [backend/Auth/users/serializers.py](../backend/Auth/users/serializers.py) (`serialize_user_profile` y `MyTokenObtainPairSerializer.add_current_claims`).

| Claim actual en `Auth` | Tipo legado | Destino en `PrincipalContext` | Origen en modo `legacy` | Origen en modo `kroniam` |
|---|---|---|---|---|
| `token_type` | `str` (`"access"`/`"refresh"`) | *(Validación de transporte, no entra al dominio)* | Claim SimpleJWT (`== "access"`) | Validado por RFC 7662 (`active: true`, tipo de token de acceso) |
| `exp` | `int` (Unix) | *(Validación de transporte)* | Verificación PyJWT `exp` | Validación `exp` en introspección / JWKS |
| `iat` | `int` (Unix) | *(Validación de transporte y corte `session_revoked_at`)* | Claim SimpleJWT | `iat` en introspección / JWKS |
| `jti` | `str` | *(Trazabilidad/transporte)* | Claim SimpleJWT | Identificador de token si existe; no obligatorio en dominio |
| `user_id` | `int` (`auth_user.id`) | **`principal_id: str`** y **`external_sub: str`** | `str(payload["user_id"])` | Resuelto vía `workspace_principals` desde `(iss, sub)` UUID |
| `hash_password` | `str` (MD5 32 hex) | **Retirado (prohibido en dominio)** | Reemplazado en `F2` por `workspace_principals.status` + `session_revoked_at` | Inexistente; revocación inmediata vía RFC 7662 en KronIAM |
| `username` | `str` | **Retirado del contrato central** (fallback solo en `display_name`) | `profile["username"]` | Inexistente en KronIAM (identificación por `sub` y `email`) |
| `email` | `str` | **`email: str`** | `profile["email"]` | Claim `email` de OIDC / `UserInfo` / `workspace_principals` |
| `first_name`, `last_name` | `str` | **Consolidados en `display_name: str`** | `get_full_name() or username` | Claim `name` / `display_name` de KronIAM |
| `display_name` | `str` | **`display_name: str`** | `profile["display_name"]` | `display_name` de KronIAM (fallback `email`) |
| `is_staff` | `bool` | **Retirado** (solo abría Django Admin y lecturas `/api/users/groups/`) | No concede acceso documental | No existe en KronIAM como permiso de aplicación |
| `is_superuser`, `is_superadmin` | `bool` | **`is_platform_admin: bool`** | `bool(profile["is_superuser"])` | Rol de aplicación global asignado explícitamente a la audiencia de KronDocs (nunca heredado automáticamente de `platform.owner` de KronIAM) |
| `groups`, `grupos` | `list[str]` | **Retirados del contrato central** (grupos globales Django) | Solo compatibilidad temporal en `LegacyAuthVerifier` | Sustituidos por grupos por organización/espacio en `memberships[*].groups` |
| `permissions`, `permisos` | `list[str]` | **Retirados del contrato central** (permisos globales Django) | Solo compatibilidad temporal en `LegacyAuthVerifier` | Sustituidos por `active_permissions` |
| `roles` | `list[str]` | Derivado de `is_platform_admin` + `[m.role for m in memberships]` | `profile["roles"]` | Roles de aplicación para la audiencia `KRONIAM_AUDIENCE` en la organización activa |
| `tenant_memberships` | `list[dict]` | **`memberships: tuple[TenantMembershipContext, ...]`** | `profile["tenant_memberships"]` | Proyección en `documents_db` (`tenants`, `tenant_memberships`, `tenant_areas`, `tenant_groups`) acotada a la organización activa validada por KronIAM |
| `active_tenant_id` | `str \| None` | **`active_tenant_id: str \| None`** | `profile["active_tenant_id"]` | Mapeo de la organización activa en el token de KronIAM (`Organization.id` → `tenants.tenant_id`) |
| `active_area_id` | `str \| None` | **`active_area_id: str \| None`** | `profile["active_area_id"]` | Resuelto desde `documents_db` (`tenant_memberships.area_id` del espacio activo) |
| `active_role` | `str \| None` | **`active_role: str \| None`** | `profile["active_role"]` | Rol de aplicación activo (`TENANT_ADMIN`, `LEADER`, `USER`) o `"SUPERADMIN"` si `is_platform_admin` sin membresía |
| `active_permissions` | `list[str]` | **`active_permissions: frozenset[str]`** | `frozenset(profile["active_permissions"])` | Unión de permisos base del rol activo + `tenant_group_permissions` del espacio activo en `documents_db` (o `{"*"}` si `is_platform_admin` sin membresía) |

### 2.4 Política de autoridad única (`AUTH_PROVIDER`)

Durante las fases de coexistencia (`F2`–`F5`), el código de KronDocs soporta ambos adaptadores, pero **un despliegue solo puede tener una autoridad de identidad activa a la vez**:

- **Backend:** variable `AUTH_PROVIDER` con valores permitidos exclusivamente `"legacy"` o `"kroniam"`. Cualquier otro valor (incluido un intento de modo `"both"` o `"dual"`) debe abortar el arranque del servicio (*fail-closed*).
- **Frontend:** variable runtime `VITE_AUTH_PROVIDER` con valores permitidos exclusivamente `"legacy"` o `"kroniam"`, inyectada por `20-runtime-config.sh` sin recompilar la imagen estática.
- **Invariante de seguridad:** Cuando `AUTH_PROVIDER=kroniam`, los tokens emitidos por `backend/Auth` (SimpleJWT) se rechazan sistemáticamente con `401`. Cuando `AUTH_PROVIDER=legacy`, los tokens de KronIAM se rechazan con `401`. Así se evita tener dos autoridades con estados de revocación divergentes.

### 2.5 Interoperabilidad: contenedor local en Compose vs servicio KronIAM remoto

La configuración de KronDocs hacia KronIAM se define 100 % mediante variables externas y secretos montados (`*_FILE`), soportando dos topologías con el mismo código y las mismas imágenes:

| Variable | Uso en contenedor local (Docker Compose) | Uso contra KronIAM remoto |
|---|---|---|
| `KRONIAM_EXTERNAL_ONLY` | `false` (Compose levanta `blandskron/kroniam:<tag>`) | `true` (Compose omite el contenedor local) |
| `KRONIAM_ISSUER` | URL pública canónica visible por el navegador (p. ej. `http://localhost:8085` o `http://localhost:8001` tras el corte) | URL pública HTTPS del IAM corporativo (p. ej. `https://id.empresa.com`) |
| `KRONIAM_INTERNAL_BASE_URL` | Dirección backchannel interna en la red Docker (p. ej. `http://kroniam:8000`) para introspección/JWKS sin salir al host | Igual a `KRONIAM_ISSUER` (HTTPS directo) |
| `KRONIAM_AUDIENCE` | Identificador de recurso de KronDocs (p. ej. `urn:blandskron:krondocs:api`) | Igual (registrado en la `Application` del KronIAM remoto) |
| `KRONIAM_INTROSPECTION_CLIENT_ID` | Cliente confidencial provisionado por `kroniam-bootstrap` | Cliente confidencial entregado por el operador del IAM |
| `KRONIAM_INTROSPECTION_CLIENT_SECRET_FILE` | Archivo protegido en `runtime_secrets` | Secreto montado por el orquestador/sistema de secretos |
| `KRONIAM_INTROSPECTION_CACHE_TTL_SECONDS` | `15` s por defecto (`0` para desactivar caché) | Configurable según presupuesto de latencia y ventana de revocación |
| `VITE_OIDC_ISSUER`, `VITE_OIDC_CLIENT_ID`, `VITE_OIDC_REDIRECT_URI` | URL pública de KronIAM y cliente público PKCE S256 del navegador | URL HTTPS remota y cliente público PKCE S256 registrado |

**Regla de emisor (`ADR-12` de KronIAM):** La validación del claim `iss` compara siempre contra `KRONIAM_ISSUER` (exacto, sin barra final), nunca contra el hostname interno de transporte `KRONIAM_INTERNAL_BASE_URL` ni contra la cabecera `Host` de la petición.

---

## 3. Consecuencias y criterios de rollback

- **Positivas:**
  - Permite ejecutar las fases `F0`, `F1` y `F2` en KronDocs de inmediato, sin bloquearse esperando `E3`–`E5` de KronIAM y sin introducir contratos temporales desechables.
  - Garantiza que `documents_db` conserve intacto el 100 % de sus datos históricos (`owner_user_id TEXT`) sin migraciones destructivas de claves.
  - Permite consumir KronIAM indistintamente como contenedor local en un comando o como servicio remoto compartido por todo el ecosistema Kron.
- **Compromisos asumidos:**
  - Introducir la tabla de proyección `public.workspace_principals` en `documents_db` y el servicio `WorkspaceControl` añade una pieza de dominio propia en KronDocs, pero elimina de raíz el acoplamiento con Django Auth.
  - La introspección RFC 7662 introduce un salto HTTP hacia KronIAM amortiguado por caché en memoria acotada (`<= 15 s`), cuyo impacto se medirá en `F3`/`F5` con `scripts/eval/benchmark_local_budget.py`.
- **Rollback:**
  - En `F0` (documental): `git revert` del ADR sin impacto operativo.
  - En `F2`–`F5` (coexistencia): fijar `AUTH_PROVIDER=legacy` y `VITE_AUTH_PROVIDER=legacy` restaura de inmediato `backend/Auth` como autoridad única.
