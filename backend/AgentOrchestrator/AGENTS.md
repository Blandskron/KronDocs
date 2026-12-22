# AgentOrchestrator

Lee el [contrato del servicio](README.md) y las [reglas del backend](../AGENTS.md).
Mantén las herramientas de consulta en el registro compartido de `app/interfaces/api/v1/runtime.py`. Las escrituras en Studio requieren aprobación vigente. Conserva el aislamiento por empresa y propietario también al recuperar operaciones, eventos y hallazgos.

Comprueba los adaptadores en memoria y PostgreSQL cuando modifiques la persistencia. Usa identidades y fuentes sintéticas. Para cambios del chat revisa también `frontend/src/features/agents`, la sesión activa y el cliente de DocsExport.
