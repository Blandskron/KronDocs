# Backlog de Migración hacia KronIAM

[Plan maestro](README.md) · [Compatibilidad y responsabilidades](COMPATIBILITY_AND_RESPONSIBILITIES.md) · [Mini-prompts KronIAM](KRONIAM_MINI_PROMPTS.md) · [Runbook de cutover y rollback](CUTOVER_RUNBOOK.md)

Todas las tareas son atómicas, revisables en un único PR hacia `develop` (según [la estrategia de CI/CD](../../CI_CD_STRATEGY.md)) y reversibles sin pérdida de datos. Las fichas de fases completadas (`F0`–`F3`) se conservan en el historial de Git; aquí permanecen activas las fichas de `F4`–`F6`.

| ID | Fase | Objetivo resumido | Estado | Prioridad | Puntos | Gate KronIAM | Depende de |
|---|---|---|---|---:|---:|---|---|
| KIAM-F0-T01 | F0 | ADR-008 de frontera de identidad, contrato `PrincipalContext` y política de autoridad única | Hecha ([ADR-008](../../ADR_KRONIAM_IDENTITY_BOUNDARY.md)) | P0 | 2 | `0.1.0.dev1` | — |
| KIAM-F0-T02 | F0 | Overlay opcional `--profile kroniam-preview` con `blandskron/kroniam:0.4.0.dev1` multi-arch y BD `kroniam_db` aislada | Hecha (`0.4.0.dev1`) | P1 | 3 | `0.4.0.dev1` | — |
| KIAM-F1-T01 | F1 | Microservicio de dominio `WorkspaceControl` (FastAPI) y rol mínimo `workspace_control_runtime` | Hecha | P0 | 3 | Ninguno | — |
| KIAM-F1-T02 | F1 | Extraer router y credenciales IA (`/api/integrations/*`, `secrets1.` y descargas Ollama) a `WorkspaceControl` | Hecha | P0 | 5 | Ninguno | — |
| KIAM-F1-T03 | F1 | Extraer visor de auditoría de negocio (`GET /api/audit-logs/`) desde `Auth` a `WorkspaceControl` | Hecha | P1 | 2 | Ninguno | — |
| KIAM-F1-T04 | F1 | Extraer áreas jerárquicas (`tenant_areas`), grupos documentales y directorio de miembros del espacio a `WorkspaceControl` | Hecha | P1 | 5 | Ninguno | — |
| KIAM-F2-T01 | F2 | Crear tabla `public.workspace_principals` en `documents_db` y backfill idempotente conservando `principal_id` legado | Hecha | P0 | 3 | Ninguno | — |
| KIAM-F2-T02 | F2 | Reemplazar FK generada `tenant_memberships -> public.auth_user` por FK hacia `workspace_principals` | Hecha | P0 | 3 | Ninguno | — |
| KIAM-F2-T03 | F2 | Desacoplar `Profile`, `DocsExport`, `GoogleDriveImport` y `DocsAccess` de `public.auth_user` y `hash_password` MD5 | Hecha | P0 | 5 | Ninguno | KIAM-F2-T02 |
| KIAM-F2-T04 | F2 | Unificar `IdentityVerifier` en los 12 microservicios (soporte `TEXT`/UUID y selector `AUTH_PROVIDER=legacy\|kroniam`) | Hecha | P0 | 5 | Ninguno | KIAM-F1-T04, KIAM-F2-T03 |
| KIAM-F3-T01 | F3 | Implementar verificador backend OIDC/OAuth 2.0 contra KronIAM (RFC 7662 / JWKS / RFC 8707 + sync JIT) | Hecha | P0 | 5 | `0.3.0.dev1` (**Cumplido**) | KIAM-F2-T04 |
| KIAM-F3-T02 | F3 | Bootstrap declarativo de KronIAM en Compose (1 comando) y soporte de instancia KronIAM remota | Hecha | P0 | 3 | `0.3.0.dev1` (**Cumplido**) | KIAM-F0-T02, KIAM-F3-T01 |
| KIAM-F3-T03 | F3 | Flujo OAuth 2.0 Authorization Code + PKCE S256 y RP-Initiated Logout en React y gateway Nginx | Hecha | P0 | 5 | `0.3.0.dev1` (**Cumplido**) | KIAM-F3-T01, KIAM-F3-T02 |
| KIAM-F3-T04 | F3 | Delegar cambio de contraseña, sesiones y seguridad de cuenta desde `ProfilePage` hacia `/account/` de KronIAM | Hecha | P1 | 2 | `0.3.0.dev1` (**Cumplido**) | KIAM-F3-T03 |
| [KIAM-F4-T01](phases/F4.md#kiam-f4-t01) | F4 | Herramienta auditable de migración de usuarios y membresías (`auth_user` → KronIAM + `workspace_principals`) | Bloqueada (gate `MP-08`) | P0 | 5 | `E4` (`MP-08`) | KIAM-F3-T02 |
| [KIAM-F4-T02](phases/F4.md#kiam-f4-t02) | F4 | Sincronización multiorganización (`Organization` ↔ `tenants`) y roles de aplicación por empresa activa | Hecha (`0.4.0.dev1`) | P0 | 5 | `0.4.0.dev1` (**Cumplido**) | KIAM-F1-T04 |
| [KIAM-F4-T03](phases/F4.md#kiam-f4-t03) | F4 | Adaptar `AdminPage` (`/admin`) y selector de asignaciones al directorio de organización de KronIAM | Hecha (`0.4.0.dev1`) | P1 | 3 | `0.4.0.dev1` (**Cumplido**) | KIAM-F4-T02 |
| [KIAM-F4-T04](phases/F4.md#kiam-f4-t04) | F4 | Paridad e integración de capacidades opcionales: recuperación SMTP, Google OIDC y audiencia MCP (`KnowledgeStudio`) | Bloqueada (gate `MP-05/06/09`) | P1 | 3 | `E4` / `E6` | KIAM-F3-T03 |
| [KIAM-F5-T01](phases/F5.md#kiam-f5-t01) | F5 | Conmutación controlada a `AUTH_PROVIDER=kroniam` por defecto y simulacro certificado de rollback | Pendiente (`F4`) | P0 | 3 | `0.4.0.dev1` (**`MP-10` Cumplido**) | KIAM-F4-T01, KIAM-F4-T04 |
| [KIAM-F5-T02](phases/F5.md#kiam-f5-t02) | F5 | Actualizar suite sintética `bd-final-check`, respaldos y workflows `ci-fast`, `ci-integration` y `release` | Pendiente (`F5-T01`) | P0 | 5 | `0.4.0.dev1` | KIAM-F5-T01 |
| [KIAM-F6-T01](phases/F6.md#kiam-f6-t01) | F6 | Retirar `auth-service`, contenedores auxiliares y volúmenes RSA legados de Docker Compose | Pendiente (`F5`) | P0 | 3 | `F5` cerrada | KIAM-F5-T02 |
| [KIAM-F6-T02](phases/F6.md#kiam-f6-t02) | F6 | Migración SQL de eliminación de tablas Django Auth y roles `auth_migrate` / `auth_runtime` en `documents_db` | Pendiente (`F5`) | P0 | 3 | `F5` cerrada | KIAM-F6-T01 |
| [KIAM-F6-T03](phases/F6.md#kiam-f6-t03) | F6 | Eliminar `backend/Auth/`, código legado en microservicios/frontend, job `auth-fast` y skill obsoleta | Pendiente (`F5`) | P1 | 3 | `F5` cerrada | KIAM-F6-T02 |
| [KIAM-F6-T04](phases/F6.md#kiam-f6-t04) | F6 | Actualizar documentación operativa, diagramas, variables `.env.example` y evidencia final de release | Pendiente (`F5`) | P1 | 2 | `F5` cerrada | KIAM-F6-T03 |

**Totales:** 7 fases · **24 tareas** (**16 hechas**, 8 pendientes en `F4`–`F6`) · **86 puntos** (**59 hechos** — `F0`–`F3` + `KIAM-F4-T02/T03` completados sobre `blandskron/kroniam:0.4.0.dev1`; 27 restantes condicionados a `MP-05/06/08/09` y cutover `F5`–`F6`).
