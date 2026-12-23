# Gates externos pendientes en `Blandskron/KronIAM`

Volver al [Roadmap único](../ROADMAP.md) · [Runbook de cutover](KRONIAM_CUTOVER_RUNBOOK.md) · [ADR-008](../ADR_KRONIAM_IDENTITY_BOUNDARY.md)

**Estado verificado contra `blandskron/kroniam:0.4.0.dev1`:** `MP-01`, `MP-02`, `MP-03`, `MP-04`, `MP-07` y `MP-10` ya están cumplidos e integrados en KronDocs. Este archivo conserva **únicamente los 4 mini-prompts aún pendientes** en [`Blandskron/KronIAM`](https://github.com/Blandskron/KronIAM) para desbloquear el incremento **`I5` (Cutover a KronIAM)** y retirar `backend/Auth` en **`I6`**.

> Ningún prompt acopla KronIAM a KronDocs: todo el dominio documental (Groq/Ollama, áreas jerárquicas, auditoría documental/MCP) permanece en `WorkspaceControl`.

---

## MP-05 · Correo SMTP, recuperación autoservicio y política opcional de autorregistro

**Prioridad:** `P1` (Requerido en `I5`) · **Etapa esperada en KronIAM:** `E4` (`T4-02`, `T4-03`, `T4-04`).

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/04-capacidades-y-configuracion.md, docs/08-seguridad.md y docs/13-roadmap.md.

1. Comprueba el estado actual en código y en el roadmap (bloque 15, E4: T4-02, T4-03, T4-04) de:
   - El motor de capacidades progresivas (`CapabilityConfig`) con precedencia `*_FILE` > variable de entorno > consola > defecto seguro.
   - Configuración SMTP con prueba controlada de envío y degradación limpia cuando no hay SMTP configurado (ocultando la recuperación por correo en UI y mostrando la vía administrativa/CLI).
   - Recuperación de contraseña autoservicio por enlace de un solo uso con hash, caducidad de 30 minutos, respuesta uniforme anti-enumeración, límites de tasa, revocación de sesiones previas y respeto de MFA.
   - Política opcional de registro público de cuentas estándar (apagada por defecto y que jamás otorga roles de plataforma ni de administración al primer registrado, conforme a `docs/04` y `docs/07`).

2. Informa qué partes están implementadas, cuáles están planificadas en E4 y si la política opcional de autorregistro (`public registration` desactivado por defecto) tiene ya ficha explícita en el backlog; en caso contrario, regístrala o impleméntala de forma genérica según corresponda al bloque activo.
```

---

## MP-06 · Federación con Google OIDC y vinculación segura por `subject`

**Prioridad:** `P1` (Requerido en `I5`) · **Etapa esperada en KronIAM:** `E4` (`T4-01`, `T4-06`) y `ADR-06`.

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/06-decisiones.md (ADR-06), docs/08-seguridad.md y docs/13-roadmap.md.

1. Comprueba si la integración opcional con Google OIDC (`T4-01` evaluación de `allauth` y `T4-06` asistente y vinculación segura de Google) ya está implementada o en qué bloque pendiente se encuentra.

2. Verifica que el diseño o implementación cumpla de forma genérica:
   - Identificación exclusiva por `(issuer, sub)` en `ExternalIdentity`, jamás vinculando automáticamente cuentas locales previas solo porque coincida la dirección de correo electrónico (`docs/08-seguridad.md#vinculación-de-cuentas-externas`).
   - Configuración mediante asistente en consola o secretos inyectados por entorno/archivo (`*_FILE`) con validación de URL pública HTTPS (o `localhost` en perfil `local`).
   - Funcionamiento transparente para cualquier aplicación cliente que inicie sesión contra KronIAM vía OIDC estándar (el cliente OIDC recibe un token normal de KronIAM sin acoplarse al SDK de Google).
```

---

## MP-08 · Importación genérica y auditable de identidades existentes por CLI

**Prioridad:** `P0` para instalaciones existentes (`I5`) · **Etapa esperada en KronIAM:** `E4` / operación.

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/05-arquitectura-y-dominio.md, docs/08-seguridad.md y docs/13-roadmap.md.

Al migrar instalaciones existentes desde otros sistemas Django/estándar hacia KronIAM, los operadores necesitan importar lotes de usuarios, organizaciones, membresías y vínculos de identidades externas (`issuer`, `sub`) sin escribir directamente en las tablas SQL de KronIAM (para no saltarse invariantes, normalización de correos ni auditoría) y obteniendo un mapa determinista `external_legacy_id -> kroniam_user_uuid (sub)`.

1. Comprueba si existe en KronIAM o en su roadmap (`docs/13-roadmap.md`, `T4-09` u otro bloque) algún comando CLI o servicio de dominio genérico para importación masiva/idempotente de identidades desde un manifiesto JSON/JSONL neutro.
2. Evalúa de forma genérica cómo tratar las contraseñas heredadas conforme a `docs/08-seguridad.md`:
   - Opción A: admitir verificadores heredados estándar de Django (p. ej. `pbkdf2_sha256` como hasher secundario de solo verificación en `PASSWORD_HASHERS`) que recifren automáticamente a Argon2id en el siguiente login exitoso (o exijan cambio si no cumplen la longitud mínima de política), o
   - Opción B: importar las cuentas en estado controlado con emisión de enlace de activación/restablecimiento de contraseña y preservación del `sub` UUID asignado.
3. Si no está contemplado, diseña (y cuando toque en el roadmap, implementa) un comando CLI genérico `kroniam import-users` (o equivalente), agnóstico de cualquier aplicación origen, transaccional, idempotente, auditado con `actor_type=cli`, probado en SQLite y PostgreSQL, que devuelva el mapeo de UUIDs creados sin imprimir secretos.
```

---

## MP-09 · Recursos protegidos RFC 8707 y metadatos OAuth para servidores MCP *(opcional)*

**Prioridad:** `P2` (Opcional si `KnowledgeStudio` expone MCP bajo KronIAM en `I5`) · **Etapa esperada en KronIAM:** `E6` (`T6-05`, `T6-08`).

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/11-agentes-mcp-a2a.md y docs/13-roadmap.md.

1. Comprueba el estado de `T6-05` y `T6-08` (KronIAM como servidor de autorización OAuth para servidores MCP externos que no dependen de Agnara).
2. Verifica o implementa en su bloque correspondiente:
   - Soporte obligatorio del parámetro `resource` (RFC 8707) en autorización y emisión de tokens, rechazando recursos no registrados.
   - Inclusión explícita de la audiencia del recurso MCP en el resultado de introspección (`aud`) y `iss` en las respuestas OAuth (RFC 9207).
   - Guía y prueba automatizada en CI con un servidor de recursos MCP genérico que publica sus metadatos RFC 9728 y rechaza tokens emitidos para otra aplicación/recurso.
```
