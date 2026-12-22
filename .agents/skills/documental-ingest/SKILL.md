---
name: documental-ingest
description: "Mantener RagDocsEmbedding al cambiar su API, persistencia o integración. Recibe archivos, conserva el original y genera fragmentos y embeddings locales para su recuperación."
---

# documental-ingest

Lee las [instrucciones del ámbito](../../../backend/RagDocsEmbedding/AGENTS.md) y abre desde el [README](../../../backend/RagDocsEmbedding/README.md) la guía del contrato o de operación relevante.

1. Revisa la carga desde web y Drive al cambiar multipart, respuestas o estados.
2. Conserva E5, el prefijo de pasaje y las 384 dimensiones que espera Chat.
3. Valida carga, OCR y reindexación con originales sintéticos, almacenamiento aislado y PostgreSQL.
4. Mantén iguales los límites y formatos del servicio y de `upload-policy.ts` en la web. Comprueba el `415` previo al almacenamiento y el resultado por elemento del lote.
5. Deja `sync-local` e `internal/embed-query` cerrados salvo configuración explícita, y retoma o registra el trabajo en [AUDIT.md](../../../backend/RagDocsEmbedding/docs/AUDIT.md).
