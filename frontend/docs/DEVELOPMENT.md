# Frontend documental

React 19, Vite y TypeScript estricto. Node 24 es la versión de desarrollo y CI. Ningún secreto de servidor debe llegar a las variables `VITE_*` (`VITE_AUTH_BASE_URL` … `VITE_AGENT_ORCHESTRATOR_BASE_URL`).

## Arquitectura vigente

La separación `app → pages → widgets/features → entities/shared` mantiene la sesión y el tema en Context mientras cada dominio conserva su estado local y controladores protegidos frente a cambios de cuenta o empresa (`useAgentExecution`, `library-controller`, `export-controller`, `drive-controller`, `transfers-controller`). No se usa Redux, Zustand ni frameworks externos de estilos.

## Convenciones

- Sigue la [guía de adaptadores React de KDS](../src/shared/ui/kds/README.md) para controles nuevos.
- ESLint reserva los literales de clases `k-*` de TS y TSX a `src/shared/ui/kds/`. Incluye cadenas y partes estáticas de plantillas. Evita construir clases KDS por concatenación dinámica, que el análisis estático no puede resolver.
- `npm run lint:css` verifica exclusivamente `src/shared/styles/extensions/**/*.css`. Usa variables semánticas y mezclas de tokens. Stylelint rechaza hexadecimales, nombres y funciones de color literales, propiedades desconocidas y `!important`.
- En extensiones se reservan los selectores antiguos `.ui-button`, `.ui-input`, `.ui-card`, `.ui-badge` y sus modificadores de doble guion. Amplía `selector-disallowed-list` en `.stylelintrc.json` y las pruebas de `tests/kds-css.test.js` al retirar otras primitivas. El CSS de `legacy/` permanece fuera de esta comprobación.

- `app/`: configuración, proveedores y navegación (`useAppRouter` valida las 15 rutas con títulos exhaustivos `Record<AppRoute, string>` y preserva query strings como `/studio?artifact=<id>`); `pages/`: composición de pantallas envueltas en `ErrorBoundary` con `resetKey={route}`.
- `features/`: API, controladores, hooks y UI del dominio; `entities/`: modelos compartidos.
- `shared/`: primitivas visuales, layout, HTTP, almacenamiento y tokens. No importa páginas ni funcionalidades (blindado automáticamente en `eslint.config.js` con `@typescript-eslint/no-restricted-imports`).
- Usa `@/` entre capas; una ruta relativa corta es válida dentro del mismo componente.
- Usa los tokens de KDS y sus alias de `src/shared/styles/kds-bridge.css`. Los roles aún sin migrar viven en `src/shared/styles/legacy/tokens.css`. `eslint.config.js` bloquea en tiempo de lint el uso de tokens fantasma (`--border-subtle`, `--surface-card`, `--text-muted`, `--surface-elevated`, `--surface-muted`, `--surface-primary`, `--accent-primary`).
- Los adaptadores HTTP de listado aceptan `signal?: AbortSignal` para cancelar peticiones en vuelo al filtrar o desmontar vistas (`AuditLogsPage`, `SettingsAIPage`, `useAgentExecution`) y normalizan colecciones defensivamente con `Array.isArray`.
- Conserva el aislamiento por sesión, tenant y generación de solicitud. Los permisos de UI son orientativos: la autorización efectiva pertenece al servidor.
- Los mensajes y documentos se renderizan como texto; evita HTML sin sanitizar. Las URL de avatar y los downloads conservan su contrato privado.
- No persistas contraseñas ni claves. El modo Bearer guarda tokens en el navegador; el modo cookie HttpOnly descrito abajo es la alternativa opcional y necesita el gateway del mismo origen.

## Verificación

```powershell
npm ci
npm run audit:dependencies
npm run lint
npm run lint:css
npm run typecheck
npm run format:check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Las pruebas de navegador usan identidad y documentos sintéticos y contratos HTTP simulados. No prueban una integración Google/Groq en vivo ni certifican cumplimiento WCAG completo. La verificación integral de servicios se documenta en [`docs/release`](../../docs/release/README.md).

Los comandos `dev` y `preview` escuchan en `127.0.0.1` de forma predeterminada, conforme al alcance local del proyecto. Playwright sirve `dist/` con `vite preview` en loopback: ejecuta `npm run build` antes de las pruebas de navegador. `npm run format` aplica el formato de código de `src/`.

El job de frontend de CI usa la imagen oficial de Playwright con los navegadores preinstalados. Si cambia la versión de `@playwright/test` en el lockfile, actualiza la etiqueta y el digest de la imagen en el [workflow de CI rápido](../../.github/workflows/ci-fast.yml).

## Modo de sesión cookie HttpOnly

El modo Bearer sigue siendo el predeterminado: la web llama a cada servicio por su puerto (`VITE_*_BASE_URL`) con `Authorization: Bearer`. El modo cookie evita que el JavaScript vea los tokens y para eso todo pasa por el mismo origen de la web, `http://localhost:3000`.

El contenedor `blandskron-frontend` publica un gateway en `/gateway/<servicio>/<ruta>`, definido en [`nginx.conf`](../nginx.conf). Reenvía la ruta y la query sin cambios al servicio interno de Docker:

| Prefijo | Servicio |
|---|---|
| `/gateway/auth/` | `auth-service:8001` |
| `/gateway/rag-chat/` | `rag-document-chat-service` |
| `/gateway/rag-documents/` | `rag-document-embedding-service` |
| `/gateway/search/` | `document-search-service` |
| `/gateway/access/` | `document-access-service` |
| `/gateway/library/` | `document-library-service` |
| `/gateway/transfer/` | `document-transfer-service` |
| `/gateway/export/` | `document-export-service` |
| `/gateway/drive-import/` | `google-drive-import-service` |
| `/gateway/conversation/` | `conversation-service` |
| `/gateway/profile/` | `profile-service` |
| `/gateway/studio/` | `knowledge-studio-service` (overlay `studio.yml`) |
| `/gateway/agents/` | `agent-orchestrator-service` (overlay `agents.yml`) |

Reglas del gateway:

- Hacia Auth pasan las cookies tal cual. Auth valida `bd_access_token` y el CSRF ([contrato](../../backend/Auth/docs/API.md#modo-cookie-httponly-opcional)).
- Hacia los demás servicios, si la petición no trae `Authorization` y sí trae `bd_access_token`, el gateway envía `Authorization: Bearer <cookie>` y quita las cookies. Una cabecera `Authorization` explícita nunca se reemplaza, así que el modo Bearer también funciona por el gateway. Los servicios FastAPI no cambian.
- En `POST`, `PUT`, `PATCH` y `DELETE` autenticados por cookie, `X-CSRFToken` debe ser igual a la cookie `csrftoken`; si falta o no coincide, el gateway responde 403 sin llamar al servicio. La web debe enviar el valor de la cookie `csrftoken`, que no es HttpOnly, y no el `csrf_token` enmascarado del login.
- Un prefijo desconocido responde 404 y una ruta con segmentos `.` o `..`, también codificados, responde 400. Si un servicio opcional no está levantado, su prefijo responde 502 y el resto sigue funcionando.
- El cuerpo admite hasta 25 MB (1 MB hacia Auth) y las respuestas no se almacenan en búfer, para que el streaming del chat y de agentes llegue en vivo.

Para probarlo sin cambios en la web, levanta el stack y entra por el gateway:

```powershell
docker compose -f docker/docker-compose.yml up -d --build --wait auth-service blandskron-frontend
# Navegador o cliente HTTP con cookies, contra http://localhost:3000:
# POST /gateway/auth/api/users/session/login/   {"username": "...", "password": "..."}
# GET  /gateway/auth/api/users/me/
# POST /gateway/auth/api/users/session/logout/  con X-CSRFToken = cookie csrftoken
```

### Activar el modo cookie en la web

Con `VITE_AUTH_SESSION_MODE=cookie` (en `.env` o en el entorno del contenedor; el valor por defecto es `bearer`) la web cambia así:

- Todas las URLs base pasan a ser rutas del gateway en el mismo origen (`/gateway/auth`, `/gateway/library`, etc.) y se ignoran las `VITE_*_BASE_URL`. Así el navegador envía las cookies y no hace falta CORS con credenciales.
- Login, renovación y logout usan `/api/users/session/login/`, `/session/refresh/` y `/session/logout/`. La web no guarda tokens: en `localStorage` solo queda el usuario, el `sessionId` y `mode: "cookie"`.
- Las peticiones a servicios van sin `Authorization`, con `credentials: "same-origin"`. En `POST`, `PUT`, `PATCH` y `DELETE` se agrega `X-CSRFToken` con el valor de la cookie `csrftoken`, también en el reintento después de un 401.
- Al cargar la página la sesión se valida con `/api/users/me/`. Si la cookie de acceso venció se renueva una vez; si la renovación falla, la sesión se cierra en la web.
- Una sesión Bearer que ya estaba guardada sigue funcionando hasta que se cierra o vence; el siguiente login entra en modo cookie. Si la web vuelve a `bearer`, una sesión cookie guardada se descarta y se pide login otra vez.
- El registro sigue usando `/api/users/register/`. En modo cookie los tokens del cuerpo se descartan sin guardarse y la sesión se abre con el login por cookie.
- Google usa el mismo gateway en modo cookie. El navegador genera un nonce, envía el ID token una vez y guarda solo el perfil y el identificador local de sesión. La configuración de Drive es independiente. Consulta la [guía de Auth](../../backend/Auth/docs/OPERATIONS.md).
- Cambiar de cuenta es cerrar sesión y entrar con otra: la web descarta el estado de la sesión anterior por `sessionId`, usuario y tenant, igual que en Bearer.

```powershell
$env:VITE_AUTH_SESSION_MODE = "cookie"
docker compose -f docker/docker-compose.yml up -d --build --wait blandskron-frontend
```

El servidor de desarrollo de Vite (`npm run dev`) no tiene este gateway: el modo cookie se prueba con el contenedor y con `npm run dev` se trabaja en modo Bearer. Detrás de un proxy TLS, Auth debe reconocer el esquema HTTPS (ver [operación de Auth](../../backend/Auth/docs/OPERATIONS.md)) para que la verificación de `Origin` del CSRF no falle. El límite de intentos de login usa `REMOTE_ADDR`; detrás del gateway todos los clientes comparten la dirección del contenedor web.

La prueba del gateway levanta nginx con este mismo archivo y servicios simulados:

```powershell
$env:NGINX_BIN = (Get-Command nginx).Source
python scripts/ci/test_web_gateway.py
```

## Design System

`shared/styles/kds-bridge.css` usa los botones monocromáticos de KDS. La marca KronDocs sirve de apoyo en foco, selección, enlaces y detalles de identidad. El puente resuelve los colores por tema, mantiene el paso de 4 px, deriva 20, 40, 48 y 64 px y unifica los radios de paneles y controles en 8 px. Las insignias y controles redondos mantienen su forma. Las transiciones usan 160 ms y respetan el movimiento reducido. Los estados de IA, fuente verificada y pendiente se definen en `shared/styles/extensions/tokens.css`. Los estilos se distribuyen en `primitives.css`, `navigation.css`, `chat.css` (incluyendo selectores y paneles agénticos `.agent-*`, `.command-palette-*` y `.reading-mode-serif`), `documents.css`, `integrations.css` (incluyendo tarjetas, tablas y alertas compartidas `.settings-ai-*` y `.ui-*` para Configuración IA, Knowledge Studio y Auditoría) y `dialogs.css`. Perfil y administración mantienen sus hojas locales y consumen los mismos tokens.

Las suites de Playwright ejecutan `@axe-core/playwright` (`AxeBuilder`) tanto en tema oscuro como en tema claro sobre las vistas principales y operativas (`/login`, `/`, `/documents`, `/documents/assignments`, `/settings/ai`, `/studio`, `/applications`, `/admin`, `/admin/audit`, `/profile` y `AgentRunPanel`).

Las superficies son opacas. El lienzo se basa en grises claros y blancos o en negros y grises oscuros. Usa `--kron-button-bg` y `--kron-button-text` mediante los alias de acción principal. Reserva sombra para superposiciones. La interfaz respeta la preferencia de movimiento reducido (`prefers-reduced-motion`).

Los recursos de marca SVG (`krondocs-isotipo.svg`, lockups dark/light, variantes monocromáticas y `favicon.svg`) residen en `frontend/public/`. La interfaz usa Inter y el código usa JetBrains Mono. Vite incluye los subconjuntos latinos de KDS. Los glifos adicionales, Sora para la marca y Source Serif 4 para lectura se sirven desde `frontend/public/fonts/` bajo SIL Open Font License 1.1. La landing comparte estos recursos. Al actualizar KDS, verifica los rangos Unicode y las descargas en Chromium con texto en español y latín extendido. Ver [BRAND_GUIDELINES.md](../../docs/BRAND_GUIDELINES.md) y [kds/README.md](../src/shared/ui/kds/README.md).

Usa `Button` para nuevas acciones, `IconButton` para controles con iconos y nombre accesible, `Badge` para estados semánticos, `PageHeader` para cabeceras editoriales y `ThemeSwitcher` para la preferencia `Oscuro / Claro / Sistema`. `ModalDialog` centraliza foco, Escape, contención y restitución al disparador; los formularios pueden indicar `initialFocusRef`. Las vistas de selección por URL usan navegación y estado actual anunciado, sin fingir un widget de pestañas.

La densidad de los controles KDS se guarda por navegador en `krondocs:density`. Antes de cargar React, `theme-init.js` establece `data-density` en la raíz. El proveedor expone `density` y `setDensity` mediante `useTheme()`. Los valores compact, default y comfortable resuelven `--kron-size` a 36, 44 y 52 px. Si falta la clave, es inválida o el almacenamiento está bloqueado, se inicia en default. Con escritura bloqueada los cambios se conservan en memoria durante la sesión de la página. Los componentes heredados mantienen sus medidas. El selector de cuenta está previsto en E04-C10.

Context conserva sesión y tema. El tema lee `krondocs:theme` (con fallback `blandskron:theme` para compatibilidad), sigue el sistema en la primera visita (oscuro si no hay matchMedia) y soporta `"dark" | "light" | "system"`. Las rutas locales /theme-init.js y /theme-init.css deben estar disponibles antes de cargar React. La sesión distingue credenciales renovadas de identidad/tenant; no agregues JWT a las dependencias de un editor ni traslades borradores a un store global.

Los clientes HTTP distinguen JSON y blobs por tipos; los adaptadores de cada endpoint mantienen DTO y normalización, con las validaciones de formato existentes. TypeScript no sustituye la validación de datos externos ni la autorización del servidor.

## Dependencias y alcance

`npm run audit:dependencies` ejecuta la auditoría de npm y bloquea los hallazgos nuevos. Admite temporalmente GHSA-fc5q-39xc-vjpf para la copia transitiva de `picomatch` 4.0.7 y su cadena actual de Vite y TypeScript ESLint. La aplicación recibe texto y documentos, mientras que los patrones glob de compilación y lint se definen en el repositorio. La imagen final distribuye los archivos compilados con Nginx. Cuando se publique una versión corregida compatible, actualiza el lockfile y retira la excepción. [Aviso de picomatch](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)

Las incorporaciones son herramientas de desarrollo: TypeScript/tipos, ESLint, Prettier y axe. `minimatch` está fijado por override a una versión corregida de la línea 11 para las herramientas de desarrollo, por [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249); el lockfile y las comprobaciones se validan con esa resolución. No se añadió un framework de estilos, routing ni estado.

Las referencias técnicas principales son [TypeScript strict](https://www.typescriptlang.org/tsconfig/strict), [React lazy](https://react.dev/reference/react/lazy) y [Disclosure de WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/).
