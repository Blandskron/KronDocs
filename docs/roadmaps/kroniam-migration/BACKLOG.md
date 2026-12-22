# Backlog de Migración hacia KronIAM

[Plan maestro](README.md) · [Compatibilidad y responsabilidades](COMPATIBILITY_AND_RESPONSIBILITIES.md) · [Mini-prompts KronIAM](KRONIAM_MINI_PROMPTS.md)

Todas las tareas son atómicas, revisables en un único PR hacia `develop` (según [la estrategia de CI/CD](../../CI_CD_STRATEGY.md)) y reversibles sin pérdida de datos. Las estimaciones usan escala Fibonacci acotada (`1`, `2`, `3`, `5`).

| ID | Fase | Objetivo resumido | Estado | Prioridad | Puntos | Gate KronIAM | Depende de |
|---|---|---|---|---:|---:|---|---|
| [KIAM-F0-T01](phases/F0.md#kiam-f0-t01) | F0 | ADR-008 de frontera de identidad, contrato `PrincipalContext` y política de autoridad única | Hecha ([ADR-008](../../ADR_KRONIAM_IDENTITY_BOUNDARY.md)) | P0 | 2 | `0.1.0.dev1` | — |
| [KIAM-F0-T02](phases/F0.md#kiam-f0-t02) | F0 | Overlay opcional `--profile kroniam-preview` con `blandskron/kroniam:0.3.0.dev1` (OIDC + `KRONIAM_INTERNAL_URL` + manifiesto TOML) y BD `kroniam_db` aislada | Hecha (actualizada a `0.3.0.dev1`) | P1 | 3 | `0.3.0.dev1` | — |
| [KIAM-F1-T01](phases/F1.md#kiam-f1-t01) | F1 | Microservicio de dominio `WorkspaceControl` (FastAPI) y rol mínimo `workspace_control_runtime` | Hecha | P0 | 3 | Ninguno | — |
| [KIAM-F1-T02](phases/F1.md#kiam-f1-t02) | F1 | Extraer router y credenciales IA (`/api/integrations/*`, `secrets1.` y descargas Ollama) a `WorkspaceControl` | Hecha | P0 | 5 | Ninguno | — |
| [KIAM-F1-T03](phases/F1.md#kiam-f1-t03) | F1 | Extraer visor de auditoría de negocio (`GET /api/audit-logs/`) desde `Auth` a `WorkspaceControl` | Hecha | P1 | 2 | Ninguno | — |
| [KIAM-F1-T04](phases/F1.md#kiam-f1-t04) | F1 | Extraer áreas jerárquicas (`tenant_areas`), grupos documentales y directorio de miembros del espacio a `WorkspaceControl` | Hecha | P1 | 5 | Ninguno | — |
| [KIAM-F2-T01](phases/F2.md#kiam-f2-t01) | F2 | Crear tabla `public.workspace_principals` en `documents_db` y backfill idempotente conservando `principal_id` legado | Hecha | P0 | 3 | Ninguno | — |
| [KIAM-F2-T02](phases/F2.md#kiam-f2-t02) | F2 | Reemplazar FK generada `tenant_memberships -> public.auth_user` por FK hacia `workspace_principals` | Hecha | P0 | 3 | Ninguno | — |
| [KIAM-F2-T03](phases/F2.md#kiam-f2-t03) | F2 | Desacoplar `Profile`, `DocExport`, `GoogleDriveImport` y `DocAccess` de `public.auth_user` y `hash_password` MD5 | Hecha | P0 | 5 | Ninguno | KIAM-F2-T02 |
| [KIAM-F2-T04](phases/F2.md#kiam-f2-t04) | F2 | Unificar `IdentityVerifier` en los 12 microservicios (soporte `TEXT`/UUID y selector `AUTH_PROVIDER=legacy\|kroniam`) | Lista | P0 | 5 | Ninguno | KIAM-F1-T04, KIAM-F2-T03 |
| [KIAM-F3-T01](phases/F3.md#kiam-f3-t01) | F3 | Implementar verificador backend OIDC/OAuth 2.0 contra KronIAM (RFC 7662 / JWKS / RFC 8707 + sync JIT) | En progreso (`WorkspaceControl`, `Profile`, `Export`, `Drive`) | P0 | 5 | `0.3.0.dev1` (**Cumplido**) | KIAM-F2-T04 |
| [KIAM-F3-T02](phases/F3.md#kiam-f3-t02) | F3 | Bootstrap declarativo de KronIAM en Compose (1 comando) y soporte de instancia KronIAM remota | Hecha | P0 | 3 | `0.3.0.dev1` (**Cumplido**) | KIAM-F0-T02, KIAM-F3-T01 |
| [KIAM-F3-T03](phases/F3.md#kiam-f3-t03) | F3 | Flujo OAuth 2.0 Authorization Code + PKCE S256 y RP-Initiated Logout en React y gateway Nginx | En progreso (módulo OIDC/PKCE S256 + env) | P0 | 5 | `0.3.0.dev1` (**Cumplido**) | KIAM-F3-T01, KIAM-F3-T02 |
| [KIAM-F3-T04](phases/F3.md#kiam-f3-t04) | F3 | Delegar cambio de contraseña, sesiones y seguridad de cuenta desde `ProfilePage` hacia `/account/` de KronIAM | Desbloqueada (`0.3.0.dev1`) | P1 | 2 | `0.3.0.dev1` (**Cumplido**) | KIAM-F3-T03 |
| [KIAM-F4-T01](phases/F4.md#kiam-f4-t01) | F4 | Herramienta auditable de migración de usuarios y membresías (`auth_user` → KronIAM + `workspace_principals`) | Bloqueada (gate) | P0 | 5 | `>= 1.0.0` (`MP-08`) | KIAM-F3-T02 |
| [KIAM-F4-T02](phases/F4.md#kiam-f4-t02) | F4 | Sincronización multiorganización (`Organization` ↔ `tenants`) y roles de aplicación por empresa activa | Bloqueada (gate) | P0 | 5 | `>= 1.1.0` (`MP-03`, `MP-07`) | KIAM-F1-T04, KIAM-F4-T01 |
| [KIAM-F4-T03](phases/F4.md#kiam-f4-t03) | F4 | Adaptar `AdminPage` (`/admin`) y selector de asignaciones al directorio de organización de KronIAM | Bloqueada (gate) | P1 | 3 | `>= 1.1.0` (`MP-07`) | KIAM-F4-T02 |
| [KIAM-F4-T04](phases/F4.md#kiam-f4-t04) | F4 | Paridad e integración de capacidades opcionales: recuperación SMTP, Google OIDC y audiencia MCP (`KnowledgeStudio`) | Bloqueada (gate) | P1 | 3 | `>= 1.0.0` / `1.2.0` (`MP-05`, `MP-06`, `MP-09`) | KIAM-F3-T03 |
| [KIAM-F5-T01](phases/F5.md#kiam-f5-t01) | F5 | Conmutación controlada a `AUTH_PROVIDER=kroniam` por defecto y simulacro certificado de rollback | Bloqueada (gate) | P0 | 3 | Estable (`MP-10`) | KIAM-F4-T02, KIAM-F4-T03, KIAM-F4-T04 |
| [KIAM-F5-T02](phases/F5.md#kiam-f5-t02) | F5 | Actualizar suite sintética `bd-final-check`, respaldos y workflows `ci-fast`, `ci-integration` y `release` | Bloqueada (gate) | P0 | 5 | Estable (`MP-10`) | KIAM-F5-T01 |
| [KIAM-F6-T01](phases/F6.md#kiam-f6-t01) | F6 | Retirar `auth-service`, contenedores auxiliares y volúmenes RSA legados de Docker Compose | Bloqueada (gate) | P0 | 3 | `F5` cerrada | KIAM-F5-T02 |
| [KIAM-F6-T02](phases/F6.md#kiam-f6-t02) | F6 | Migración SQL de eliminación de tablas Django Auth y roles `auth_migrate` / `auth_runtime` en `documents_db` | Bloqueada (gate) | P0 | 3 | `F5` cerrada | KIAM-F6-T01 |
| [KIAM-F6-T03](phases/F6.md#kiam-f6-t03) | F6 | Eliminar `backend/Auth/`, código legado en microservicios/frontend, job `auth-fast` y skill obsoleta | Bloqueada (gate) | P1 | 3 | `F5` cerrada | KIAM-F6-T02 |
| [KIAM-F6-T04](phases/F6.md#kiam-f6-t04) | F6 | Actualizar documentación operativa, diagramas, variables `.env.example` y evidencia final de release | Bloqueada (gate) | P1 | 2 | `F5` cerrada | KIAM-F6-T03 |

**Totales:** 7 fases · **24 tareas** (**10 hechas**, 2 en progreso, 12 pendientes) · **86 puntos** (**34 hechos**, 17 pendientes en `F2`–`F3` ya desbloqueados con `blandskron/kroniam:0.3.0.dev1`; 35 en `F4`–`F6` acoplados a hitos `E4`–`E6` / estable de KronIAM).
