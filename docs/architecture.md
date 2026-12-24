# Arquitectura

## Topología y límites de confianza

La web estática se sirve mediante Nginx. El navegador consume las APIs directamente por HTTP en loopback con las URL públicas configuradas en Compose. Los servicios comparten la base `documents_db` de PostgreSQL 16, con roles de ejecución por servicio. KronIAM usa otra base, `kroniam_db`, con su propio rol. Ingesta y Acceso comparten el volumen de archivos originales. Los grupos del diagrama representan responsabilidades y cada fila de la tabla identifica una API desplegable.

```mermaid
flowchart LR
    browser["Navegador · React y TypeScript"]

    subgraph localStack["Docker Compose · desarrollo local"]
        web["Nginx · aplicación y configuración pública"]
        iam["KronIAM · cuentas y sesiones"]
        control["WorkspaceControl · permisos y administración"]
        ingest["Ingesta · extracción, OCR y E5"]
        chat["Chat RAG · E5 y recuperación"]
        documentApis["Búsqueda, Acceso, Biblioteca y Transferencias"]
        collaborationApis["Conversaciones, Perfil y Exportación"]
        drive["Importación de Drive · opcional"]
        database[("PostgreSQL 16 + pgvector")]
        originals[("Volumen de documentos originales")]
    end

    groq["Groq · generación"]
    google["Google · OAuth y Drive API"]

    browser -->|"Carga la aplicación"| web
    browser -->|"Inicio de sesión"| iam
    browser -->|"Administración"| control
    control -->|"Comprueba el token"| iam
    ingest -->|"Identidad vigente"| control
    chat -->|"Identidad vigente"| control
    documentApis -->|"Identidad vigente"| control
    collaborationApis -->|"Identidad vigente"| control
    drive -.->|"Identidad vigente"| control
    browser -->|"Carga"| ingest
    browser -->|"Preguntas"| chat
    browser --> documentApis
    browser --> collaborationApis
    browser -.->|"Conexión e importación"| drive
    iam -->|"Base propia"| database
    control --> database
    ingest --> database
    chat --> database
    documentApis --> database
    collaborationApis --> database
    drive --> database
    ingest -->|"Escribe originales"| originals
    documentApis -->|"Acceso usa el volumen"| originals
    chat -->|"Pregunta y contexto autorizado"| groq
    drive -.->|"OAuth y lectura de archivos"| google
    drive -.->|"Entrega archivos a ingesta"| ingest
```

Los servicios consultan la identidad y los permisos vigentes en WorkspaceControl (`AUTH_IDENTITY_URL`), que comprueba el token en KronIAM. Una persona suspendida o un permiso retirado en KronDocs afecta a la siguiente operación. Si WorkspaceControl o KronIAM fallan, las APIs responden 503. Los servicios no guardan claves ni credenciales de KronIAM. [Identidad y acceso](identidad.md) · [Perfil](../backend/Profile/README.md) · [Exportación](../backend/DocsExport/README.md)

La visibilidad de documentos se evalúa en el servidor. En el chat, los filtros de acceso se aplican en la recuperación híbrida (vectorial `pgvector` HNSW + búsqueda léxica FTS fusionada con RRF), antes de construir el contexto `<document_context>` que cruza el límite externo hacia Groq (configurable por empresa en `/settings/ai` o mediante proveedores OpenAI-compatible/Ollama opcionales). Las restricciones SQL mantienen relaciones válidas entre empresa, área, jerarquía y membresías. [Chat RAG](../backend/RagDocsChat/README.md) · [Esquema y preflight](../scripts/database/README.md) · [Extensibilidad LLM/MCP](ADR_EXTENSIBILITY_LLM_MCP.md)

## De la carga a la respuesta y al PDF

La secuencia muestra una carga con procesamiento inmediato y una pregunta vectorial normal. La ingesta conserva el original, extrae texto con OCR cuando corresponde, divide el contenido y genera vectores de 384 dimensiones con `intfloat/multilingual-e5-small`. El chat usa el mismo modelo para la pregunta. Para resumir documentos seleccionados, puede recuperar su contexto directamente según el contrato de RAG.

```mermaid
sequenceDiagram
    actor web as Usuario en la web
    participant ingest as Ingesta
    participant auth as WorkspaceControl y KronIAM
    participant disk as Volumen documental
    participant db as PostgreSQL y pgvector
    participant chat as Chat RAG
    participant groq as Groq
    participant pdf as Exportación

    web->>ingest: Cargar archivo con el token de KronIAM
    ingest->>auth: Consultar identidad y permisos vigentes
    auth-->>ingest: Identidad autorizada
    ingest->>disk: Guardar original
    ingest->>db: Registrar documento pendiente
    ingest->>ingest: Extraer texto, dividir y vectorizar
    ingest->>db: Guardar fragmentos y marcar como procesado
    ingest-->>web: Identificador y estado

    web->>chat: Pregunta y documentos seleccionados
    chat->>auth: Consultar identidad y permisos vigentes
    auth-->>chat: Identidad autorizada
    chat->>chat: Vectorizar pregunta
    chat->>db: Buscar fragmentos con filtros de acceso
    db-->>chat: Fragmentos permitidos
    chat->>groq: Pregunta y contexto acotado
    groq-->>chat: Respuesta generada
    chat-->>web: Respuesta y fuentes documentales

    web->>pdf: Solicitar PDF con instantánea del mensaje
    pdf->>db: Verificar identidad y referencias
    pdf->>db: Guardar bytes y metadatos en una transacción
    pdf-->>web: Identificador de exportación
    web->>pdf: Descargar PDF propio
    pdf-->>web: Bytes PDF
```

Las fuentes de chat incluyen identificadores de documento y fragmento. La exportación recibe la instantánea desde la web y valida las referencias persistidas cuando se incluyen. Si el mensaje todavía es local, el PDF puede guardarse sin vincularlo a ese mensaje. Una clave de operación conserva la idempotencia ante reintentos. [Contrato de ingesta](../backend/RagDocsEmbedding/README.md) · [Contrato de chat](../backend/RagDocsChat/README.md) · [Contrato de exportación](../backend/DocsExport/README.md)

## Mapa de servicios

Los puertos son los del host en la configuración local predeterminada.

| Servicio | Puerto | Responsabilidad |
| --- | ---: | --- |
| [Frontend](../frontend/README.md) | 3000 | Sesión, biblioteca, chat, gestión e integraciones. |
| [Chat RAG](../backend/RagDocsChat/README.md) | 8002 | Recuperación autorizada y respuestas con fuentes. |
| [Ingesta](../backend/RagDocsEmbedding/README.md) | 8003 | Almacenamiento, extracción, indexación y reindexación. |
| [Búsqueda](../backend/DocsSearch/README.md) | 8004 | Búsqueda, detalle y selección documental. |
| [Acceso](../backend/DocsAccess/README.md) | 8005 | Contenido, vista previa, descarga y borrado. |
| [Biblioteca](../backend/DocsLibrary/README.md) | 8006 | Carpetas, favoritos y documentos recientes. |
| [Transferencias](../backend/DocsTransfer/README.md) | 8007 | Historial de cargas y descargas. |
| [Conversaciones](../backend/Conversation/README.md) | 8008 | Historial y mensajes de chat. |
| [Perfil](../backend/Profile/README.md) | 8015 | Perfil personal y avatar privado. |
| [Exportación](../backend/DocsExport/README.md) | 8016 | PDF, historial propio y descarga. |
| [Google Drive](../backend/GoogleDriveImport/README.md) | 8017 | OAuth con PKCE S256, importación acotada e historial. |
| [Knowledge Studio (opcional)](../backend/KnowledgeStudio/README.md) | 8018 | Artefactos con citas verificadas, visualizaciones deterministas y estudio offline (`STUDIO_ENABLED=true`, overlay `docker/compose/studio.yml`). |
| [Agent Orchestrator (opcional)](../backend/AgentOrchestrator/README.md) | 8019 | Orquestación agéntica multi-paso, checkpoints en `agents.*`, aprobación humana, cuotas y handoff a Studio (`AGENTS_ENABLED=true`, overlay `docker/compose/agents.yml`). |
| [WorkspaceControl](../backend/WorkspaceControl/README.md) | 8020 | Identidad vigente para los demás servicios, espacios, miembros, áreas, grupos, integraciones IA (Groq/Ollama) y auditoría ([ADR-008](ADR_KRONIAM_IDENTITY_BOUNDARY.md)). |
| [Code Sandbox Runner (opcional)](../backend/CodeSandboxRunner/README.md) | *(solo red interna)* | Ejecución aislada Deno con denegaciones explícitas sin salida a internet ni secretos (`CODE_MODE_ENABLED=true`, overlay `docker/compose/code-mode.yml`). |
| [KronIAM](identidad.md) | 8085 | Cuentas, contraseñas, segundo factor y sesiones. Imagen `blandskron/kroniam:1.0.0` con base aislada `kroniam_db`. |
