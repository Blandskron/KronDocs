---
name: documental-access
description: "Mantener DocsAccess al cambiar su API, persistencia o integración. Entrega contenido y originales autorizados y coordina el borrado documental."
---

# documental-access

Lee las [instrucciones del ámbito](../../../backend/DocsAccess/AGENTS.md) y abre desde el [README](../../../backend/DocsAccess/README.md) la guía del contrato o de operación relevante.

1. Revisa autorización, rutas del volumen y reconciliación al cambiar lectura o borrado.
2. Conserva el protocolo de concurrencia con Ingesta y Biblioteca y los permisos del volumen compartido.
3. Prueba referencias ajenas y repeticiones o fallos parciales del borrado.
4. Verifica las respuestas de cada operación en test_access_contract.py y la proyección de metadatos del agente en test_document_permissions.py. Actualiza el [registro de operaciones](../../../backend/DocsAccess/docs/AUDIT.md).
