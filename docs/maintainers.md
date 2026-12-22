# Documentación y skills del repositorio

Empieza por el README del ámbito que vas a cambiar. Cada uno presenta un diagrama y enlaza las guías y sus instrucciones AGENTS.md. Los detalles se mantienen en docs/ junto al código que describen. Para el sistema completo, consulta [arquitectura](architecture.md), [operación](operations.md), [verificación](release/README.md), [estrategia de CI/CD](CI_CD_STRATEGY.md), [extensibilidad LLM/MCP](ADR_EXTENSIBILITY_LLM_MCP.md), [ADR-006 Orquestación Agéntica](ADR_AGENT_ORCHESTRATOR.md), [ADR-007 Code Mode Sandbox](ADR_CODE_MODE_SANDBOX.md) y [ADR-008 Frontera de Identidad KronIAM](ADR_KRONIAM_IDENTITY_BOUNDARY.md).

Codex descubre las skills versionadas en .agents/skills. Los AGENTS.md locales enlazan la skill de su ámbito para facilitar el acceso desde el componente. [Documentación de OpenAI sobre skills de repositorio](https://developers.openai.com/blog/skills-agents-sdk)

| Ámbito | Entrada | Skill |
| --- | --- | --- |
| Documentación y arquitectura | [docs/maintainers.md](maintainers.md) | [ui-ux-pro-max](../.agents/skills/ui-ux-pro-max/SKILL.md) |
| Marca y Design System | [BRAND_GUIDELINES](BRAND_GUIDELINES.md) · [KDS](../frontend/src/shared/ui/kds/README.md) | [ui-ux-pro-max](../.agents/skills/ui-ux-pro-max/SKILL.md) |
| Roadmap KronDocs | [ROADMAP](ROADMAP.md) | [documental-project](../.agents/skills/documental-project/SKILL.md) |
| Adopción de KronDesignSystem | [Iniciativa KDS](roadmaps/kron-design-system/README.md) · [Backlog](roadmaps/kron-design-system/BACKLOG.md) | [documental-frontend](../.agents/skills/documental-frontend/SKILL.md) |
| Migración a KronIAM | [Plan](roadmaps/kroniam-migration/README.md) · [Backlog](roadmaps/kroniam-migration/BACKLOG.md) | [documental-project](../.agents/skills/documental-project/SKILL.md) |
| Backend | [README](../backend/README.md) | [documental-backend](../.agents/skills/documental-backend/SKILL.md) |
| Frontend | [README](../frontend/README.md) | [documental-frontend](../.agents/skills/documental-frontend/SKILL.md) |
| Base de datos | [README](../scripts/database/README.md) | [documental-database](../.agents/skills/documental-database/SKILL.md) |
| Auth | [README](../backend/Auth/README.md) | [documental-auth](../.agents/skills/documental-auth/SKILL.md) |
| RagDocsEmbedding | [README](../backend/RagDocsEmbedding/README.md) | [documental-ingest](../.agents/skills/documental-ingest/SKILL.md) |
| RagDocsChat | [README](../backend/RagDocsChat/README.md) | [documental-rag](../.agents/skills/documental-rag/SKILL.md) |
| DocsSearch | [README](../backend/DocsSearch/README.md) | [documental-search](../.agents/skills/documental-search/SKILL.md) |
| DocsAccess | [README](../backend/DocsAccess/README.md) | [documental-access](../.agents/skills/documental-access/SKILL.md) |
| DocsLibrary | [README](../backend/DocsLibrary/README.md) | [documental-library](../.agents/skills/documental-library/SKILL.md) |
| DocsTransfer | [README](../backend/DocsTransfer/README.md) | [documental-transfer](../.agents/skills/documental-transfer/SKILL.md) |
| Conversation | [README](../backend/Conversation/README.md) | [documental-conversations](../.agents/skills/documental-conversations/SKILL.md) |
| Profile | [README](../backend/Profile/README.md) | [documental-profile](../.agents/skills/documental-profile/SKILL.md) |
| DocsExport | [README](../backend/DocsExport/README.md) | [documental-export](../.agents/skills/documental-export/SKILL.md) |
| GoogleDriveImport | [README](../backend/GoogleDriveImport/README.md) | [documental-drive](../.agents/skills/documental-drive/SKILL.md) |
| WorkspaceControl | [README](../backend/WorkspaceControl/README.md) | [documental-backend](../.agents/skills/documental-backend/SKILL.md) |
| KnowledgeStudio (opcional) | [README](../backend/KnowledgeStudio/README.md) | [documental-backend](../.agents/skills/documental-backend/SKILL.md) |
| AgentOrchestrator (opcional) | [README](../backend/AgentOrchestrator/README.md) | [documental-backend](../.agents/skills/documental-backend/SKILL.md) |
| CodeSandboxRunner (opcional) | [README](../backend/CodeSandboxRunner/README.md) | [documental-backend](../.agents/skills/documental-backend/SKILL.md) |

Al cambiar una API, revisa el contrato y sus consumidores. Si cambias el despliegue, actualiza la guía operativa y su diagrama. Cita el commit o la imagen probada al registrar resultados.
