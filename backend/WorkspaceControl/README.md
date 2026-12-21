# WorkspaceControl

Servicio de dominio de **KronDocs — Document Intelligence** responsable de la configuración operativa por espacio de trabajo (integraciones de IA Groq/Ollama, auditoría de negocio documental, áreas jerárquicas, grupos de permisos documentales y proyección local `workspace_principals`), separado explícitamente de la autoridad de identidad según [ADR-008](../../docs/ADR_KRONIAM_IDENTITY_BOUNDARY.md).

## Arranque local

```bash
docker compose up -d --build --wait workspace-control-service
```

Puerto local: **8020** (gateway en modo cookie: `/gateway/workspace/`).

## Rutas base (`KIAM-F1-T01`)

- `GET /api/v1/health`: sonda de proceso.
- `GET /api/v1/health/db`: sonda de conectividad PostgreSQL (`workspace_control_runtime`), tabla de proyección `workspace_principals`, tablas de espacio/integraciones/auditoría y disponibilidad de la clave pública de verificación.
