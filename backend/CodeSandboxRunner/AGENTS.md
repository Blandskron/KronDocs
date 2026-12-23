# CodeSandboxRunner

Lee el [contrato interno](README.md) y el [ADR de Code Mode](../../docs/ADR_CODE_MODE_SANDBOX.md).
Mantén el servicio en la red privada, sin puertos publicados ni montajes del host.
Comprueba que una transformación sintética funciona antes de interpretar un fallo como denegación de permisos.
Coordina los cambios de formato y límites con `AgentOrchestrator/app/infrastructure/sandbox/sandbox_client.py` y el panel del agente. Evita registrar código, datos, credenciales o stderr del hijo.
