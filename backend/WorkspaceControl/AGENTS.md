# Colaborar en WorkspaceControl

Skill del ámbito: [documental-backend](../../.agents/skills/documental-backend/SKILL.md).

Lee el [README](README.md), [ADR-008](../../docs/ADR_KRONIAM_IDENTITY_BOUNDARY.md) y las [reglas raíz](../../AGENTS.md).

- `workspace_control_runtime` jamás debe recibir privilegios sobre `public.auth_user`, `public.documents` ni `public.document_embeddings`.
- Las tablas de negocio de `WorkspaceControl` son `tenants`, `tenant_areas`, `tenant_memberships`, `tenant_groups`, `tenant_group_permissions`, `tenant_user_groups`, `tenant_integrations`, `workspace_principals` y `audit_logs` (`SELECT, INSERT`).
- Verifica `ruff check app tests`, `pytest`, `pip-audit` (`workspace-control-audit`) y `scripts/database/workspace-control/verify_role.sql` antes de cerrar cambios.
