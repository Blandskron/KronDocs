---
name: documental-rag
description: "Mantener RagDocsChat al cambiar su API, persistencia o integración. Recupera fragmentos autorizados y devuelve respuestas con fuentes a partir del contexto documental."
---

# documental-rag

Lee las [instrucciones del ámbito](../../../backend/RagDocsChat/AGENTS.md) y abre desde el [README](../../../backend/RagDocsChat/README.md) la guía del contrato o de operación relevante.

1. Rastrea preguntas, resúmenes e historial antes de tocar el filtro de recuperación.
2. Comprueba el alcance de propietario, empresa y asignaciones antes de construir el contexto para Groq.
3. Prueba permisos con PostgreSQL y usa un transporte simulado para el contrato de Groq.
