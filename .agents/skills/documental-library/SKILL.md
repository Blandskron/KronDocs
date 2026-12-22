---
name: documental-library
description: "Mantener DocsLibrary al cambiar su API, persistencia o integración. Organiza carpetas, favoritos y documentos recientes dentro de la biblioteca autorizada."
---

# documental-library

Lee las [instrucciones del ámbito](../../../backend/DocsLibrary/AGENTS.md) y abre desde el [README](../../../backend/DocsLibrary/README.md) la guía del contrato o de operación relevante.

1. Comprueba visibilidad documental al listar, asignar o marcar favoritos.
2. Revisa el protocolo de bloqueo por dueño, documento y ancestros antes de cambiar vínculos.
3. Prueba paginación y carreras de movimientos o borrados con el rol runtime real.

## Contratos de biblioteca

Revisa la [matriz de operaciones](../../../backend/DocsLibrary/docs/AUDIT.md) y actualiza tests/test_library_contract.py al cambiar rutas. Comprueba con el rol de ejecución la conservación de empresa en PATCH, el catálogo con varias membresías y la numeración compartida entre editores. Prueba el reintento de una página fallida y distingue errores de listas vacías.
