---
name: documental-profile
description: "Mantener Profile al cambiar su API, persistencia o integración. Gestiona el perfil de contacto y el avatar privado de la cuenta autenticada."
---

# documental-profile

Lee las [instrucciones del ámbito](../../../backend/Profile/AGENTS.md) y abre desde el [README](../../../backend/Profile/README.md) la guía del contrato o de operación relevante.

1. Mantén perfil propio, GET con versión y PUT con expected_version al modificar escrituras.
2. Comprueba vigencia con profile_identity_is_current y preserva el avatar JPEG privado.
3. Prueba conflictos y refresh con el editor web, incluida la conservación de borradores.
4. Contrasta métodos y respuestas con el registro de auditoría. Ejecuta los escenarios de recuperación móvil y borrador al quitar la foto en frontend/tests/browser/profile.spec.js.
5. Cuando cambie la base de Python, comprueba el inventario apk, la versión de zlib instalada y enlazada, el reinicio y el informe de la imagen final según la [referencia](../../../backend/Profile/docs/REFERENCE.md).
