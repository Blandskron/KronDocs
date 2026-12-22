# Catálogo de Mini-Prompts Agnósticos para el Repositorio `KronIAM`

[Volver al plan de migración](README.md) · [Compatibilidad y responsabilidades](COMPATIBILITY_AND_RESPONSIBILITIES.md) · [Backlog](BACKLOG.md)

Cada mini-prompt de este catálogo corresponde **exclusivamente a capacidades propias de un proveedor IAM/CIAM universal**. Se han excluido deliberadamente todas las capacidades específicas del dominio documental (proveedores LLM Groq/Ollama, áreas jerárquicas de documentos, metadatos tributarios y bitácoras de negocio documental/agentes), que permanecen en KronDocs (`WorkspaceControl`).

> [!IMPORTANT]
> **Modo de uso:** Ejecuta cada mini-prompt pendiente de forma independiente dentro del repositorio [`https://github.com/Blandskron/KronIAM`](https://github.com/Blandskron/KronIAM) respetando el orden de bloques de su `docs/13-roadmap.md`. Ningún prompt introduce vocabulario, permisos ni dependencias de ningún producto consumidor concreto.
>
> **Estado verificado con `blandskron/kroniam:0.4.0.dev1` (`2026-12-22`):** **`MP-01`, `MP-02`, `MP-03`, `MP-04`, `MP-07` y `MP-10` ya fueron implementados y verificados** (OIDC/OAuth 2.0 conforme, `KRONIAM_INTERNAL_URL`, roles por aplicación, `kroniam register-application`, organizaciones con claim `organization` en token + API `/api/v1/organizations/{id}/members/`, imagen multi-arch `amd64`/`arm64` y licencia). Los mini-prompts aún pendientes en upstream son **`MP-05`, `MP-06`, `MP-08` y `MP-09`**.

---

## MP-01 · Proveedor OIDC / OAuth 2.0 estándar (PKCE S256, JWKS, introspección y logout)

**Prioridad para consumidores OIDC:** `P0` (Bloqueante para `F3`) · **Referencia esperada en KronIAM:** Etapa `E3` (`T3-01` a `T3-06`, `T3-10`, `T3-11`).

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/06-decisiones.md y docs/13-roadmap.md.

1. Comprueba primero el estado real en código y documentación del proveedor OpenID Connect 1.0 y OAuth 2.0:
   - Verifica si ya existen los módulos `applications` y `oidc`, o en qué tarea exacta de E3 (bloques 10 a 14: T3-01..T3-11) se encuentra el repositorio.
   - Confirma la evaluación de `django-oauth-toolkit` en Python 3.14 sobre SQLite y PostgreSQL (ADR-03, ADR-04, ADR-05).

2. Verifica o implementa de forma 100 % genérica y conforme a estándares abiertos (sin acoplamiento a ninguna aplicación consumidora específica):
   - Descubrimiento `/.well-known/openid-configuration` y metadatos RFC 8414 + endpoint JWKS público con `kid` y soporte de rotación de claves RS256.
   - Flujo Authorization Code con PKCE `S256` obligatorio (rechazando `plain`, flujo implícito, password grant, `redirect_uri` con comodines o no exactos y reutilización de código).
   - Emisión de ID Token RS256 con claims estándar (`iss`, `sub` UUID, `aud`, `exp`, `iat`, `nonce`) e inclusión de `iss` en respuestas de autorización (RFC 9207).
   - Endpoints estándar de `UserInfo`, rotación de `refresh_token` con revocación de familia ante reutilización, revocación (RFC 7009), introspección (RFC 7662) que refleje de inmediato usuarios suspendidos/eliminados y cierre de sesión iniciado por el RP (OIDC RP-Initiated Logout) con `post_logout_redirect_uri` registrado.

3. Entrega un diagnóstico de lo ya existente frente a lo pendiente y, para el bloque activo que corresponda en el roadmap, implementa con pruebas en SQLite y PostgreSQL, validación de contrato en `tests/test_contract.py`, auditoría transaccional y documentación del protocolo.
```

---

## MP-02 · Introspección de baja latencia, audiencias RFC 8707 e `issuer` en redes de contenedores

**Prioridad para arquitecturas de microservicios:** `P0` (Bloqueante para `F3`) · **Referencia esperada en KronIAM:** `ADR-05`, `ADR-12`, `docs/09-imagen-y-operacion.md` y `E3` (`T3-01`, `T3-06`, `T3-08`).

```text
Actúa dentro del repositorio de KronIAM siguiendo estrictamente AGENTS.md, docs/ESTADO.md, docs/06-decisiones.md (ADR-03, ADR-05, ADR-12), docs/09-imagen-y-operacion.md y docs/13-roadmap.md.

Un sistema consumidor compuesto por un frontend en navegador y múltiples microservicios backend en contenedores necesita validar tokens emitidos por KronIAM tanto en despliegues locales con Docker Compose como contra un KronIAM remoto.

1. Comprueba en el código actual y en el diseño de E3 (T3-01, T3-04, T3-06, T3-08):
   - Cómo resuelve KronIAM la topología donde el navegador accede al proveedor mediante una URL pública en loopback (p. ej. `http://localhost:<puerto>`) mientras los contenedores backend se comunican con KronIAM por nombre de servicio interno en la red de Docker (p. ej. `http://kroniam:8000`), manteniendo un único `issuer` canónico (`KRONIAM_PUBLIC_URL`) sin rechazar peticiones de backchannel (`token`, `introspect`, `userinfo`, `jwks`) por validación de `ALLOWED_HOSTS`.
   - Qué contrato exacto devuelve el endpoint de introspección (RFC 7662) para servidores de recursos autenticados, incluyendo `active`, `iss`, `sub`, `aud` / `resource` (RFC 8707), `client_id`, `scope`, `exp`, organización y roles de la aplicación audiencia.
   - Si ADR-05 (access token opaco con introspección) cubre escenarios con múltiples microservicios por petición mediante directrices claras de caché breve o si está contemplado opcionalmente RFC 9068 (JWT Profile for OAuth 2.0 Access Tokens).

2. Si aún no está resuelto o probado en código:
   - Diseña o implementa de forma completamente genérica el soporte de llamadas backchannel container-to-container preservando `ADR-12` (el `issuer` siempre sale de `KRONIAM_PUBLIC_URL`, nunca de `Host`), documentando y probando en contenedor real la interacción navegador + API en red Docker separada.
   - Documenta el contrato exacto de autenticación y respuesta de introspección para servidores de recursos (Resource Servers) independientes.
```

---

## MP-03 · Modelo genérico de aplicaciones, roles por aplicación y claims acotados por audiencia

**Prioridad para RBAC de aplicaciones:** `P0` (Bloqueante para `F3`/`F4`) · **Referencia esperada en KronIAM:** Etapa `E3` (`T3-02`, `T3-05`, `T3-07`).

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/05-arquitectura-y-dominio.md y docs/13-roadmap.md.

1. Comprueba si el modelo de autorización actual (`authorization/`) ya soporta el ámbito `Scope.APPLICATION` junto a `PLATFORM` y `ORGANIZATION`, o si continúa pendiente en E3 (`T3-02`, `T3-05`, `T3-07`).

2. Verifica o implementa de manera completamente agnóstica y reutilizable para cualquier aplicación cliente:
   - Registro de entidades `Application` (con identificador de recurso/audiencia) y `OAuthClient` (tipos confidencial/público, `redirect_uris` exactos, secreto almacenado únicamente con hash).
   - Definición dinámica de roles y permisos propios de cada `Application` registrada (p. ej. códigos `app:recurso:acción` o códigos de rol definidos por el administrador de la aplicación, sin ningún nombre de producto cableado en el código fuente de KronIAM).
   - Asignación y revocación auditada de roles de aplicación a miembros de una organización, respetando la regla de no escalada (`authorization`) y caducidad opcional.
   - Inclusión en la respuesta de introspección / tokens **únicamente** de los roles asignados para la `Application` correspondiente a la audiencia solicitada, garantizando mediante pruebas que la aplicación A jamás reciba roles de la aplicación B ni privilegios internos de plataforma (`is_superuser` / `platform.owner`).
```

---

## MP-04 · Provisión idempotente por CLI de aplicaciones y clientes OIDC para despliegues automatizados

**Prioridad para despliegue local en 1 comando y CI E2E:** `P0` (Bloqueante para `F3`/`F5`) · **Referencia esperada en KronIAM:** Extensión natural de `E1` (`T1-08` `create-owner`) y `E3` (`T3-02`, `T3-07`, `T3-08`).

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/07-arranque-inicial.md, docs/09-imagen-y-operacion.md y docs/13-roadmap.md.

En despliegues locales automatizados con Docker Compose y pipelines de integración continua (CI E2E sin intervención humana en el navegador), un operador necesita inicializar una instancia limpia de KronIAM con secretos generados en tiempo de arranque (nunca por defecto en la imagen) y registrar de forma idempotente una aplicación/cliente OIDC.

1. Comprueba qué comandos CLI existen actualmente en `installation/management/commands/` y en el roadmap de E3:
   - Verifica el comportamiento actual de `kroniam create-owner` (incluyendo `--password-file` e idempotencia o código de salida cuando la instancia ya está inicializada) y si `KRONIAM_PUBLIC_URL` + `create-owner` bastan para dejar `/health/ready` en `200` y la instancia en estado `initialized` sin abrir `/setup/`.
   - Comprueba si en E3 está contemplado un comando CLI idempotente (p. ej. `kroniam register-client` o similar) para registrar o asegurar una `Application`, sus roles declarativos y su `OAuthClient` (público PKCE o confidencial con `--client-secret-file` / salida única a archivo protegido en volumen), sin depender de clics manuales en `/console/`.

2. Si no existe o no está especificado en E3:
   - Añade al diseño/implementación del bloque correspondiente de E3 una interfaz CLI genérica, auditable (`actor_type=cli`), idempotente y sin credenciales por defecto para aprovisionar clientes OAuth/OIDC y roles de aplicación desde automatizaciones de infraestructura, probada tanto en SQLite como en PostgreSQL sobre la imagen real.
```

---

## MP-05 · Correo SMTP, recuperación autoservicio y política configurable de autorregistro

**Prioridad para autoservicio de cuentas:** `P1` (Requerido en `F4`) · **Referencia esperada en KronIAM:** Etapa `E4` (`T4-02`, `T4-03`, `T4-04`) y `docs/04-capacidades-y-configuracion.md`.

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/04-capacidades-y-configuracion.md, docs/08-seguridad.md y docs/13-roadmap.md.

1. Comprueba el estado actual en código y en el roadmap (bloque 15, E4: T4-02, T4-03, T4-04) de:
   - El motor de capacidades progresivas (`CapabilityConfig`) con precedencia `*_FILE` > variable de entorno > consola > defecto seguro.
   - Configuración SMTP con prueba controlada de envío y degradación limpia cuando no hay SMTP configurado (ocultando la recuperación por correo en UI y mostrando la vía administrativa/CLI).
   - Recuperación de contraseña autoservicio por enlace de un solo uso con hash, caducidad de 30 minutos, respuesta uniforme anti-enumeración, límites de tasa, revocación de sesiones previas y respeto de MFA.
   - Política opcional de registro público de cuentas estándar (apagada por defecto y que jamás otorga roles de plataforma ni de administración al primer registrado, conforme a `docs/04` y `docs/07`).

2. Informa qué partes están implementadas, cuáles están planificadas en E4 y si la política opcional de autorregistro (`public registration` desactivado por defecto) tiene ya ficha explícita en el backlog; en caso contrario, regístrala o impleméntala de forma genérica según corresponda al bloque activo.
```

---

## MP-06 · Federación con Google OIDC y vinculación segura por `subject`

**Prioridad para paridad de login social:** `P1` (Requerido en `F4`) · **Referencia esperada en KronIAM:** Etapa `E4` (`T4-01`, `T4-06`) y `ADR-06`.

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/06-decisiones.md (ADR-06), docs/08-seguridad.md y docs/13-roadmap.md.

1. Comprueba si la integración opcional con Google OIDC (`T4-01` evaluación de `allauth` y `T4-06` asistente y vinculación segura de Google) ya está implementada o en qué bloque pendiente se encuentra.

2. Verifica que el diseño o implementación cumpla de forma genérica:
   - Identificación exclusiva por `(issuer, sub)` en `ExternalIdentity`, jamás vinculando automáticamente cuentas locales previas solo porque coincida la dirección de correo electrónico (`docs/08-seguridad.md#vinculación-de-cuentas-externas`).
   - Configuración mediante asistente en consola o secretos inyectados por entorno/archivo (`*_FILE`) con validación de URL pública HTTPS (o `localhost` en perfil `local`).
   - Funcionamiento transparente para cualquier aplicación cliente que inicie sesión contra KronIAM vía OIDC estándar (el cliente OIDC recibe un token normal de KronIAM sin acoplarse al SDK de Google).
```

---

## MP-07 · Multiorganización activa, claim de organización en tokens y API de directorio para aplicaciones

**Prioridad para aislamiento multi-tenant:** `P0` (Bloqueante para `F4`/`F5`) · **Referencia esperada en KronIAM:** Etapas `E5` (`T5-01` a `T5-07`) y `E6` (`T6-01`, `T6-03`).

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/05-arquitectura-y-dominio.md, docs/12-interfaces-y-documentacion.md y docs/13-roadmap.md.

Un producto SaaS o autohospedado multi-tenant que delega su identidad en KronIAM necesita:
(a) crear y aislar múltiples organizaciones (`Organization`), suspenderlas con efecto inmediato y delegar la administración de miembros/grupos (`org.owner`, `org.admin`);
(b) conocer de forma inequívoca en el token o introspección qué organización está activa en ese acceso y qué roles/grupos tiene el usuario dentro de dicha organización;
(c) consultar desde su backend la lista básica de miembros activos (`sub`, `display_name`, `email`, `status`) de una organización concreta (p. ej. para selectores de colaboración entre miembros de la misma organización) autenticándose como cliente/cuenta de servicio autorizada, ya que `/api/v1/people/` hoy solo admite cookie de sesión de consola con permiso global `kroniam:users:read`.

1. Comprueba en código y en el roadmap (`E5`: `T5-01..T5-07` y `E6`: `T6-01..T6-03`) qué existe hoy y cómo están especificadas estas tres capacidades.
2. Verifica si la API `/api/v1/` (o un endpoint acotado por organización como `/api/v1/organizations/{org_id}/members/`) contempla autenticación por token OAuth (`client_credentials` o access token con audiencia de KronIAM y permiso `kroniam:members:read` acotado estrictamente a esa organización, sin exponer usuarios de otras organizaciones ni exigir reconfirmación interactiva de consola).
3. Si falta esa pieza en el diseño de `E5`/`E6`, documéntala como tarea genérica en el roadmap de KronIAM o impleméntala en su bloque correspondiente con la batería completa de aislamiento entre dos organizaciones (`T5-06`).
```

---

## MP-08 · Importación genérica y auditable de identidades existentes por CLI

**Prioridad para migración de sistemas existentes sin pérdida de cuentas:** `P1` (Requerido en `F4`) · **Referencia esperada en KronIAM:** Capacidad transversal de migración (`E4` / operación).

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/05-arquitectura-y-dominio.md, docs/08-seguridad.md y docs/13-roadmap.md.

Al migrar instalaciones existentes desde otros sistemas Django/estándar hacia KronIAM, los operadores necesitan importar lotes de usuarios, organizaciones, membresías y vínculos de identidades externas (`issuer`, `sub`) sin escribir directamente en las tablas SQL de KronIAM (para no saltarse invariantes, normalización de correos ni auditoría) y obteniendo un mapa determinista `external_legacy_id -> kroniam_user_uuid (sub)`.

1. Comprueba si existe en KronIAM o en su roadmap (`docs/13-roadmap.md`, `T4-09` u otro bloque) algún comando CLI o servicio de dominio genérico para importación masiva/idempotente de identidades desde un manifiesto JSON/JSONL neutro.
2. Evalúa de forma genérica cómo tratar las contraseñas heredadas conforme a `docs/08-seguridad.md`:
   - Opción A: admitir verificadores heredados estándar de Django (p. ej. `pbkdf2_sha256` como hasher secundario de solo verificación en `PASSWORD_HASHERS`) que recifren automáticamente a Argon2id en el siguiente login exitoso (o exijan cambio si no cumplen la longitud mínima de política), o
   - Opción B: importar las cuentas en estado controlado con emisión de enlace de activación/restablecimiento de contraseña y preservación del `sub` UUID asignado.
3. Si no está contemplado, diseña (y cuando toque en el roadmap, implementa) un comando CLI genérico `kroniam import-users` (o equivalente), agnóstico de cualquier aplicación origen, transaccional, idempotente, auditado con `actor_type=cli`, probado en SQLite y PostgreSQL, que devuelva el mapeo de UUIDs creados sin imprimir secretos.
```

---

## MP-09 · Recursos protegidos RFC 8707 y metadatos OAuth para servidores MCP

**Prioridad para servidores MCP externos:** `P2` (Fase avanzada `F4`/`E6`) · **Referencia esperada en KronIAM:** Etapa `E6` (`T6-05`, `T6-08`) y `docs/11-agentes-mcp-a2a.md`.

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/11-agentes-mcp-a2a.md y docs/13-roadmap.md.

1. Comprueba el estado de `T6-05` y `T6-08` (KronIAM como servidor de autorización OAuth para servidores MCP externos que no dependen de Agnara).
2. Verifica o implementa en su bloque correspondiente:
   - Soporte obligatorio del parámetro `resource` (RFC 8707) en autorización y emisión de tokens, rechazando recursos no registrados.
   - Inclusión explícita de la audiencia del recurso MCP en el resultado de introspección (`aud`) y `iss` en las respuestas OAuth (RFC 9207).
   - Guía y prueba automatizada en CI con un servidor de recursos MCP genérico que publica sus metadatos RFC 9728 y rechaza tokens emitidos para otra aplicación/recurso.
```

---

## MP-10 · Publicación multi-arquitectura (`amd64`/`arm64`) y definición de licencia en Docker Hub

**Prioridad operativa de cadena de suministro:** `P1` (Requerido antes de `F5`) · **Referencia esperada en KronIAM:** `P-01`, `P-02`, `docs/06-decisiones.md` y `docs/09-imagen-y-operacion.md`.

```text
Actúa dentro del repositorio de KronIAM siguiendo AGENTS.md, docs/ESTADO.md, docs/06-decisiones.md (P-01, P-02) y docs/09-imagen-y-operacion.md.

1. Comprueba el estado actual de distribución de la imagen oficial `blandskron/kroniam`:
   - En `docs/09-imagen-y-operacion.md` consta que `0.1.0.dev1` se probó en CI para `linux/amd64` y `linux/arm64`, pero en Docker Hub solo se publicó el manifiesto `linux/amd64`, y la decisión de licencia `P-01` permanece pendiente.
2. Verifica qué falta en los scripts de construcción/publicación (`deploy/`, `.github/workflows/ci.yml`) para que, cuando el propietario autorice publicar una etiqueta estable (a partir de `0.3.0`), el índice OCI en Docker Hub incluya simultáneamente `linux/amd64` y `linux/arm64` (necesario para desarrolladores en Apple Silicon / ARM64 que ejecuten `docker compose up`), junto con SBOM, metadatos OCI de licencia (una vez resuelta `P-01`) y sin requerir autorización no solicitada para publicar durante esta comprobación.
```
