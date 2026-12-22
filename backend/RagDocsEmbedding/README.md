# RagDocsEmbedding

Recibe archivos individuales (`POST /api/v1/documents/upload` con idempotencia por `Idempotency-Key` y `content_sha256`, y `415` para tipos no admitidos antes de almacenar) o lotes Markdown/ZIP (`POST /api/v1/documents/import-batch` con resultado por elemento, sin truncado y con protección anti zip-bomb, symlinks y path-traversal). Conserva el original, normaliza Markdown (YAML frontmatter, `[[wikilinks]]`, `#tags`), ejecuta chunking estructural con `metadata.page`/`section` y genera embeddings locales (`intfloat/multilingual-e5-small`, precargado al arrancar) en CPU. La sincronización de carpetas del servidor y `internal/embed-query` están desactivadas salvo configuración explícita.

## Recorrido

```mermaid
flowchart LR
    client["Web, lote MD/ZIP o Drive"] --> ingest["Ingesta y autorización"]
    ingest --> originals[("Volumen de originales")]
    ingest --> extract["Extracción, OCR, Markdown y chunking estructural"]
    extract --> model["E5 en CPU"] --> db[("PostgreSQL, pgvector HNSW y FTS")]
```

## Arranque local

Ejecuta desde la raíz del proyecto (ver [instalación rápida](../../README.md#instalación-rápida-1-comando)):

```bash
docker compose up -d --build --wait rag-document-embedding-service
```

Puerto local **8003**.

## Guías

- [Contrato HTTP y autorización](docs/REFERENCE.md#api-endpoints).
- [Auditoría, hallazgos y mediciones](docs/AUDIT.md).
- [Operación y configuración](docs/REFERENCE.md#running-the-service).
- [Instrucciones del componente](AGENTS.md) y [skill documental-ingest](../../.agents/skills/documental-ingest/SKILL.md).
- [Mapa del backend](../README.md) y [verificación de entrega](../../docs/release/README.md).
