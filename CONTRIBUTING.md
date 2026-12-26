# Contribuir a KronDocs — Document Intelligence (antes Blandskron Documental)

Puedes contribuir reportando errores, proponiendo mejoras o enviando cambios de código y documentación.

1. Revisa las [issues](https://github.com/Blandskron/KronDocs/issues) y los [pull requests](https://github.com/Blandskron/KronDocs/pulls) abiertos. Describe el problema, los pasos para reproducirlo cuando corresponda y el alcance del cambio. Para informar una vulnerabilidad, sigue la [política de seguridad](SECURITY.md).
2. Lee el [README](README.md), las [reglas del repositorio](AGENTS.md) y la documentación del componente. Trabaja en una rama independiente, usa documentos sintéticos y conserva la compatibilidad con instalaciones existentes. Mantén los secretos y los datos personales fuera de las contribuciones.
3. Abre un pull request dirigido a [develop](docs/CI_CD_STRATEGY.md). Describe el comportamiento anterior, el cambio y cómo lo verificaste. Enlaza la issue si existe e incluye las limitaciones de las pruebas.

La [verificación de entrega](docs/release/README.md) describe cómo probar con datos sintéticos en un entorno aislado. Para cambios de frontend, ejecuta `npm ci`, `npm test` y `npm run build`, más las pruebas de navegador que correspondan al recorrido afectado.

El código y la documentación del proyecto se distribuyen bajo la [licencia MIT](LICENSE). Respeta las licencias y los avisos de autoría de los recursos de terceros.

## Mantenimiento y skills

Empieza por el README del ámbito que vas a cambiar. Cada uno presenta un diagrama y enlaza las guías y sus instrucciones AGENTS.md. Los contratos se mantienen en el README de cada servicio o en su guía enlazada. Para el sistema completo, consulta [arquitectura](docs/architecture.md), [operación](docs/operations.md), [verificación](docs/release/README.md), [estrategia de CI/CD](docs/CI_CD_STRATEGY.md), [extensibilidad LLM/MCP](docs/ADR_EXTENSIBILITY_LLM_MCP.md), [ADR-006 Orquestación Agéntica](docs/ADR_AGENT_ORCHESTRATOR.md), [ADR-007 Code Mode Sandbox](docs/ADR_CODE_MODE_SANDBOX.md) y [ADR-008 Frontera de Identidad KronIAM](docs/ADR_KRONIAM_IDENTITY_BOUNDARY.md).

Codex descubre las skills versionadas en .agents/skills. Los AGENTS.md locales enlazan la skill de su ámbito para facilitar el acceso desde el componente. [Documentación de OpenAI sobre skills de repositorio](https://developers.openai.com/blog/skills-agents-sdk)

| Ámbito | Entrada | Skill |
| --- | --- | --- |
| Documentación y arquitectura | [Arquitectura](docs/architecture.md) | [ui-ux-pro-max](.agents/skills/ui-ux-pro-max/SKILL.md) |
| Marca y Design System | [BRAND_GUIDELINES](docs/BRAND_GUIDELINES.md) · [KDS](frontend/src/shared/ui/kds/README.md) | [ui-ux-pro-max](.agents/skills/ui-ux-pro-max/SKILL.md) |
| Roadmap KronDocs | [ROADMAP](docs/ROADMAP.md) | [documental-project](.agents/skills/documental-project/SKILL.md) |
| Medición y presupuestos | [Benchmark](docs/BENCHMARK.md) | [documental-project](.agents/skills/documental-project/SKILL.md) |
| Backend | [README](backend/README.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |
| Frontend | [README](frontend/README.md) | [documental-frontend](.agents/skills/documental-frontend/SKILL.md) |
| Base de datos | [README](scripts/database/README.md) | [documental-database](.agents/skills/documental-database/SKILL.md) |
| Identidad (KronIAM) | [Identidad y acceso](docs/identidad.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |
| RagDocsEmbedding | [README](backend/RagDocsEmbedding/README.md) | [documental-ingest](.agents/skills/documental-ingest/SKILL.md) |
| RagDocsChat | [README](backend/RagDocsChat/README.md) | [documental-rag](.agents/skills/documental-rag/SKILL.md) |
| DocsSearch | [README](backend/DocsSearch/README.md) | [documental-search](.agents/skills/documental-search/SKILL.md) |
| DocsAccess | [README](backend/DocsAccess/README.md) | [documental-access](.agents/skills/documental-access/SKILL.md) |
| DocsLibrary | [README](backend/DocsLibrary/README.md) | [documental-library](.agents/skills/documental-library/SKILL.md) |
| DocsTransfer | [README](backend/DocsTransfer/README.md) | [documental-transfer](.agents/skills/documental-transfer/SKILL.md) |
| Conversation | [README](backend/Conversation/README.md) | [documental-conversations](.agents/skills/documental-conversations/SKILL.md) |
| Profile | [README](backend/Profile/README.md) | [documental-profile](.agents/skills/documental-profile/SKILL.md) |
| DocsExport | [README](backend/DocsExport/README.md) | [documental-export](.agents/skills/documental-export/SKILL.md) |
| GoogleDriveImport | [README](backend/GoogleDriveImport/README.md) | [documental-drive](.agents/skills/documental-drive/SKILL.md) |
| WorkspaceControl | [README](backend/WorkspaceControl/README.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |
| KnowledgeStudio (opcional) | [README](backend/KnowledgeStudio/README.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |
| AgentOrchestrator (opcional) | [README](backend/AgentOrchestrator/README.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |
| CodeSandboxRunner (opcional) | [README](backend/CodeSandboxRunner/README.md) | [documental-backend](.agents/skills/documental-backend/SKILL.md) |

Al cambiar una API, revisa el contrato y sus consumidores. Si cambias el despliegue, actualiza la guía operativa y su diagrama. Cita el commit o la imagen probada al registrar resultados.
