# RagDocsEmbedding

Skill del componente: [documental-ingest](../../.agents/skills/documental-ingest/SKILL.md).

Lee el [README](README.md), las [reglas raíz](../../AGENTS.md) y la [verificación de entrega](../../docs/release/README.md). Delimita cada cambio en su PR y conserva los contratos vigentes.

- Revisa el cliente del frontend y GoogleDriveImport cuando cambies el contrato de carga.
- Mantén los embeddings compatibles con el modelo, la normalización y las 384 dimensiones del servicio de chat. Usa el prefijo de pasaje para indexar.
- Prueba carga, extracción y reindexación con documentos sintéticos y almacenamiento aislado. Valida Compose desde la raíz y los cambios de persistencia con PostgreSQL y pgvector.
- Retoma auditorías desde [docs/AUDIT.md](docs/AUDIT.md). Ejecuta el E2E sintético (`tests/e2e_flow.py`) tras cambiar el contrato y borra los originales que lista con `CLEANUP_FILE`.
- No abras rutas sin credencial: `sync-local` exige `LOCAL_SYNC_BASE_PATH` fuera del almacén de originales e `internal/embed-query` exige `EMBEDDING_INTERNAL_TOKEN`; sin ellos responden 404.
- Rechaza antes de almacenar: el tipo se decide en `form_utils.resolve_mime_type` y los límites de lote viven en `shared/constants.py`; mantén `frontend/src/features/documents/lib/upload-policy.ts` sincronizado.
- No registres SQL, metadatos ni rutas: los logs llevan método, plantilla de ruta, tipo y SQLSTATE. Audita imágenes construidas con `--pull --no-cache`.
