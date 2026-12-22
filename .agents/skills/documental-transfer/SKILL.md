---
name: documental-transfer
description: "Mantener DocsTransfer al cambiar su API, persistencia o integración. Registra el historial privado de cargas y descargas que comunica la web."
---

# documental-transfer

Lee las [instrucciones del ámbito](../../../backend/DocsTransfer/AGENTS.md) y abre desde el [README](../../../backend/DocsTransfer/README.md) la guía del contrato o de operación relevante.

1. Preserva las transiciones terminales y las actualizaciones idempotentes; un evento describe el cliente y no concede acceso.
2. Conserva el orden de locks y el alcance de la función de referencias documentales.
3. Verifica que el fallo del diario no repita ni bloquee la transferencia y que la limpieza conserve activos.
4. Consulta el [registro de auditoría](../../../backend/DocsTransfer/docs/AUDIT.md) antes de retomar trabajo: lista endpoints validados, hallazgos y riesgos residuales.
5. Tras cambios de contrato ejecuta la suite `transfer-tests`, `tests/e2e_flow.py` y `npx playwright test transfers`; registra la evidencia en AUDIT.md.
