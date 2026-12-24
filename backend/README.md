# Backend documental

Once APIs principales (más tres módulos opcionales) cubren identidad, control del espacio de trabajo, gestión documental, colaboración, estudio, agentes e importación. PostgreSQL comparte los datos entre dominios mediante roles de ejecución por servicio. KronIAM gestiona las cuentas y `WorkspaceControl` resuelve la identidad vigente para los demás servicios, además de integraciones IA, áreas y auditoría. Ingesta y Acceso comparten el volumen de originales.

```mermaid
flowchart LR
    web["Frontend"] --> iam["KronIAM"]
    web --> control["WorkspaceControl"]
    control --> iam
    web --> docs["Ingesta, búsqueda, acceso y biblioteca"]
    web --> work["Chat, transferencias, conversaciones, perfil y PDF"]
    web -.-> drive["Importación Drive"]
    drive -->|"Archivos a Ingesta"| docs
    docs -->|"Identidad"| control
    work -->|"Identidad"| control
    control --> db[("PostgreSQL y pgvector")]
    docs --> db
    work --> db
    drive --> db
```

## Servicios

| API | Puerto | Responsabilidad |
| --- | ---: | --- |
| [WorkspaceControl](WorkspaceControl/README.md) | 8020 | Identidad vigente, espacios, miembros, áreas, grupos, integraciones IA y auditoría ([ADR-008](../docs/ADR_KRONIAM_IDENTITY_BOUNDARY.md)). |
| [RagDocsEmbedding](RagDocsEmbedding/README.md) | 8003 | Recibe archivos, conserva el original y genera fragmentos y embeddings locales para su recuperación. |
| [RagDocsChat](RagDocsChat/README.md) | 8002 | Recupera fragmentos autorizados y devuelve respuestas con fuentes a partir del contexto documental. |
| [DocsSearch](DocsSearch/README.md) | 8004 | Expone búsqueda, detalle y selección de documentos visibles para la identidad vigente. |
| [DocsAccess](DocsAccess/README.md) | 8005 | Entrega contenido y originales autorizados y coordina el borrado documental. |
| [DocsLibrary](DocsLibrary/README.md) | 8006 | Organiza carpetas, favoritos y documentos recientes dentro de la biblioteca autorizada. |
| [DocsTransfer](DocsTransfer/README.md) | 8007 | Registra el historial privado de cargas y descargas que comunica la web. |
| [Conversation](Conversation/README.md) | 8008 | Persiste conversaciones y mensajes privados del chat documental y sus vínculos autorizados. |
| [Profile](Profile/README.md) | 8015 | Gestiona el perfil de contacto y el avatar privado de la cuenta autenticada. |
| [DocsExport](DocsExport/README.md) | 8016 | Genera y almacena el PDF de una instantánea de chat con historial y descarga privados. |
| [GoogleDriveImport](GoogleDriveImport/README.md) | 8017 | Conecta Google Drive mediante OAuth PKCE y coordina importaciones recuperables hacia Ingesta. |
| [KnowledgeStudio](KnowledgeStudio/README.md) | 8018 | Servicio opcional (`STUDIO_ENABLED=true`, overlay `docker/compose/studio.yml`) para artefactos con citas verificadas, visualizaciones deterministas y estudio offline. |
| [AgentOrchestrator](AgentOrchestrator/README.md) | 8019 | Servicio opcional (`AGENTS_ENABLED=true`, overlay `docker/compose/agents.yml`) para orquestación agéntica multi-paso, checkpoints en `agents.*`, aprobación humana, cuotas, análisis determinista y handoff a Studio/PDF. |
| [CodeSandboxRunner](CodeSandboxRunner/README.md) | *(red interna)* | Sidecar opcional (`CODE_MODE_ENABLED=true`, overlay `docker/compose/code-mode.yml`) con Deno con denegaciones explícitas sin salida a internet ni secretos. |

## Guías

- [Arquitectura del proyecto](../docs/architecture.md) y [operación local](../docs/operations.md).
- [Identidad y acceso](../docs/identidad.md) y [frontera con KronIAM (ADR-008)](../docs/ADR_KRONIAM_IDENTITY_BOUNDARY.md).
- [Base de datos](../scripts/database/README.md).
- [Instrucciones raíz](../AGENTS.md) y [skill de integración](../.agents/skills/documental-backend/SKILL.md).
