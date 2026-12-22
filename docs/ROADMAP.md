# Roadmap de KronDocs — Document Intelligence

> **Marca oficial:** **KronDocs — Document Intelligence** (*Turn Documents into Intelligence* · *Open Source · By BLANDSKRON*)
> **Repositorio:** `Blandskron/KronDocs` (transición desde `AgenteIADocumental` / *Blandskron Documental* preservando compatibilidad operativa).

Este roadmap solo recoge trabajo pendiente.

## En curso — Adopción de KronDesignSystem

Adopción de `@blandskron/design-system` en el frontend: [plan, estado y riesgos](roadmaps/kron-design-system/README.md) · [backlog](roadmaps/kron-design-system/BACKLOG.md).

## En curso — Migración de Auth interno hacia KronIAM

Diagnóstico y roadmap por fases (`F0`–`F6`) para sustituir `backend/Auth` por la imagen oficial multi-arquitectura `blandskron/kroniam:0.4.0.dev1`, con contratos, rollback y mini-prompts para KronIAM: [plan y diagnóstico](roadmaps/kroniam-migration/README.md) · [backlog](roadmaps/kroniam-migration/BACKLOG.md).

- **Completado (`F0`–`F3`, `F4-T02/T03` y utilidades `F4-T01`/`F5-T01`):** ADR-008, overlay `--profile kroniam-preview` (`0.4.0.dev1`), microservicio `WorkspaceControl` (`/api/audit-logs/`, `/api/integrations/*`, `/api/workspace/*`), `workspace_principals` + desacople de FKs y funciones SQL, verificadores RFC 7662 en los 13 microservicios, flujo OIDC/PKCE S256 + `/account/` en frontend, sincronización multiorganización (`Organization ↔ tenants`), directorio de miembros, herramienta de preflight/reconciliación y [runbook de cutover y rollback](roadmaps/kroniam-migration/CUTOVER_RUNBOOK.md).
- **Siguiente (`F4`–`F6`, condicionado a gates de KronIAM `MP-05/06/08/09`):** importación en lote de usuarios, paridad SMTP/Google/MCP, cutover por defecto a `AUTH_PROVIDER=kroniam` y retiro definitivo de `backend/Auth`.

## Completado

Las fases 1 a 4 de la transformación de marca (KD-101 a KD-404: auditoría, identidad visual, implementación UX/UI y validación) están cerradas. Sus criterios y la evidencia de entrega se conservan en la [versión archivada de este documento](https://github.com/Blandskron/KronDocs/blob/31150a8/docs/ROADMAP.md). Las cifras de validación vigentes están en la [validación de la iniciativa KDS](roadmaps/kron-design-system/QUALITY_GATES.md).
