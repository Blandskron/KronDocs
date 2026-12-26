# Identidad y acceso con KronIAM

[KronIAM](https://github.com/Blandskron/KronIAM) es el único proveedor de identidad. Guarda las cuentas, las contraseñas, el segundo factor y las sesiones. KronDocs no tiene formularios de contraseña ni emite tokens. WorkspaceControl decide qué puede hacer cada persona dentro de KronDocs. La decisión está en el [ADR-008](ADR_KRONIAM_IDENTITY_BOUNDARY.md).

## Recorrido de una petición

1. La web inicia sesión en KronIAM con OAuth 2.0 (código de autorización y PKCE) y guarda un token de acceso opaco de 10 minutos y otro de renovación, que cambia en cada uso.
2. Cada petición lleva `Authorization: Bearer <token>`.
3. El servicio que la recibe consulta `GET /api/workspace/me/` de WorkspaceControl con ese mismo token.
4. WorkspaceControl lo comprueba en KronIAM por introspección, busca a la persona por emisor y `sub`, y devuelve su espacio activo, rol, áreas, grupos y permisos.

Los otros servicios no validan tokens ni conocen credenciales de KronIAM. Todos usan el mismo archivo `app/config/identity.py`; `scripts/ci/check_identity_client.py` comprueba que las copias sean idénticas.

| Situación | Respuesta |
| --- | --- |
| Token ausente, caducado, revocado o ajeno | 401 con `WWW-Authenticate: Bearer` |
| Persona pendiente, sin acceso o suspendida | 403 |
| Falta un permiso concreto | 403, o 404 si el recurso no debe revelarse |
| WorkspaceControl o KronIAM no disponibles, o respuesta inválida | 503 |

Los servicios no guardan la respuesta en caché, no siguen redirecciones con el token, ignoran los proxies del entorno y esperan cinco segundos como máximo. WorkspaceControl conserva hasta 30 segundos el resultado de la introspección (`KRONIAM_INTROSPECT_CACHE_TTL_SECONDS`), pero lee la persona y sus permisos de la base en cada petición: un cambio en KronDocs se aplica de inmediato.

`AUTH_IDENTITY_URL` indica la dirección de WorkspaceControl. Compose usa `http://workspace-control-service:8000/api/workspace/me/`; en ejecución directa el valor por defecto es `http://127.0.0.1:8020/api/workspace/me/`.

## Quién ve cada documento

Los identificadores de persona son texto. Cada documento, conversación compartida o resultado se limita al espacio activo, también para quien administra la plataforma. Los documentos sin espacio solo se ven en una sesión sin espacio activo. Los roles de KronIAM nunca conceden permisos en KronDocs.

`groups` llega siempre vacío: los grupos del espacio conceden permisos, no comparten documentos. El área de la persona es `active_area_id`, la de su membresía en el espacio activo. Una carpeta compartida por área muestra su nombre a esa misma área del mismo espacio; el acceso a cada documento no cambia.

## Primer administrador

La instalación crea en KronIAM una cuenta propietaria con `INITIAL_ADMIN_EMAIL` (por defecto `admin@krondocs.local`). La primera persona que entra con ese correo recibe la administración de la plataforma y el espacio `INITIAL_TENANT_NAME`. Ocurre una sola vez.

Si no defines `INITIAL_ADMIN_PASSWORD`, la contraseña se genera al instalar. Para leerla:

```sh
docker compose exec kroniam cat /run/kroniam-secrets/owner_password
```

Cámbiala en KronIAM después de entrar. Para recuperar el acceso, este comando da un enlace de un solo uso:

```sh
docker compose exec kroniam kroniam recover owner --email admin@krondocs.local
```

## Dar acceso a una persona

1. En la consola de KronIAM (`http://localhost:8085`), crea la cuenta o invítala. Debe ser miembro **activo** de la organización que usa KronDocs; si no, KronIAM rechaza la entrada.
2. La persona entra en KronDocs y ve **Acceso pendiente**.
3. En **Administración → Miembros**, quien administra pulsa **Dar acceso** y define rol, área y grupos.

También se puede dar acceso antes de la primera entrada con **Añadir desde KronIAM**. Para eso, KronDocs necesita leer el directorio: en la consola de KronIAM, concede a la aplicación KronDocs el permiso `kroniam:members:read`. Sin él, KronDocs lo indica y el resto funciona igual.

Para retirar el acceso solo en KronDocs, usa **Quitar acceso**. Para retirarlo en todas las aplicaciones, suspende la cuenta en KronIAM.

## Configuración

| Variable | Uso |
| --- | --- |
| `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_NAME` | Cuenta propietaria inicial |
| `INITIAL_TENANT_NAME` | Nombre del primer espacio |
| `KRONIAM_HOST_PORT` | Puerto local de KronIAM (8085) |
| `KRONIAM_PUBLIC_URL` | Dirección pública y emisor de los tokens |

La imagen de KronIAM está fijada por digest en [kroniam.yml](../docker/compose/kroniam.yml), con base de datos, rol y secretos propios. `kroniam-bootstrap` registra la aplicación desde [krondocs-application.toml](../docker/kroniam/krondocs-application.toml) en cada arranque sin duplicarla. Es una imagen de terceros para esta entrega: la auditoría de imágenes de KronDocs no la cubre.

## Instalaciones anteriores con Auth

El servicio Auth de Django se retiró. Al actualizar, las tablas `auth_*` se conservan como histórico y nadie puede entrar con aquellas cuentas. Las filas antiguas de `workspace_principals` tampoco se borran, para que los documentos conserven su dueño. No hay traspaso automático: las personas entran con su cuenta de KronIAM y reciben acceso de nuevo. Haz una copia antes de actualizar.
