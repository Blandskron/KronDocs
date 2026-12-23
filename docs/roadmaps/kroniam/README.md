# KronIAM 1.0.0 · Sustitución de Auth

[Roadmap general](../../ROADMAP.md) · [Inventario y fuentes versionadas](compatibilidad.md) · [ADR-008](../../ADR_KRONIAM_IDENTITY_BOUNDARY.md)

I5 comprende las fases 1 a 7. I6 culmina con la fase 8. I1–I4 avanzan en paralelo con contratos estables. Preparar la interfaz una sola vez y terminar su presentación KDS en I6. Cada fila es un incremento revisable. P0 bloquea la conmutación o el retiro según su fase. P1 cubre capacidades opcionales y pasa a P0 si existe un consumidor activo. Dependencias expresadas por número KI. Ninguna prueba prevista constituye evidencia actual.

Para cerrar cada fila adjuntar al PR revisión, digest cuando aplique, entorno, pruebas reproducibles, resultados y reversión ensayada con datos sintéticos en `bd-final-check`. Guardar informes depurados en CI o `.release-reports/`. Ante desviaciones detener la fase. Hasta KI-72 mantener legacy como autoridad operativa y probar KronIAM en despliegues aislados. Nunca aceptar ambos emisores en una misma instancia ni volver automáticamente a legacy.

## Qué falta para retirar Auth

Revisión del código del 23 de diciembre de 2026. Auth no se puede retirar todavía. Orden recomendado:

1. **Identidad local (KI-32, KI-42).** Solo WorkspaceControl traduce `(iss, sub)` al `principal_id` local. Los otros 12 servicios usan el `sub` y la `organization` externos como identificadores locales, así que una persona migrada no vería sus documentos. Los nueve que comparten el verificador de DocsAccess dejan además membresías y permisos vacíos: nadie sería administrador de su empresa.
2. **Administración (KI-51).** AdminPage y el selector de personas de Documentos llaman a `/api/users/*`. WorkspaceControl ya ofrece áreas, grupos y directorio, pero faltan empresas, edición de miembros y grupos, y retirada de asignaciones. Ninguna pantalla usa aún `listWorkspaceDirectory`.
3. **Base de datos (KI-51, KI-81).** Profile, DocsExport, GoogleDriveImport y DocsAccess conservan funciones y permisos sobre `auth_user`. La limpieza de avatares también la consulta.
4. **Arranque y puerta de enlace (KI-81).** Los servicios esperan a `auth-service` en Compose, nueve consultan `/api/users/me/` y nginx mantiene `/gateway/auth/` y la conversión de cookie a bearer.
5. **Datos y ensayo (KI-41, KI-71, KI-72).** Falta importar las cuentas reales, probar los 13 servicios con KronIAM, medir la revocación en todos los nodos y ensayar el retorno.
6. **Decisiones (KI-12).** Falta aprobar la custodia de sesión, la política de MFA, el registro y los objetivos de recuperación.

## Fase 1 · Auditoría y decisión de compatibilidad

La [validación de 1.0.0](../../validacion-kroniam-1.0.0.md) añade evidencia operativa posterior al inventario de partida. Se comprobaron las rutas OIDC, la suspensión en DocsAccess, el importador real y el aislamiento de cinco repositorios con PostgreSQL. El resto de las operaciones HTTP, el catálogo completo instalado y los objetivos de recuperación siguen pendientes. Esta evidencia parcial tampoco cierra las fases 2 a 7.

**Revisión del 22 de diciembre de 2026.** [KI-11](KI-11.md) recoge operaciones, dependencias y 22 pruebas locales aprobadas. [KI-12](KI-12.md) fija la matriz de acceso, las incompatibilidades y el protocolo de medición. Quedan pendientes el contraste con tráfico y PostgreSQL, la línea base medida y la aprobación de objetivos. KI-21 sigue condicionado a ese cierre.

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| [KI-11](KI-11.md) · P0 · Auditoría estática documentada | Completar inventario de Auth, gateway, frontend, servicios, SQL, scripts y CI. Sin dependencias. | Rutas indirectas o clientes externos olvidados. Cruzar router, OpenAPI, proxy, llamadas y trazas depuradas. | Cada método y ruta tiene consumidor, códigos, datos, responsable y destino. Capturar pruebas de contrato legacy y grafo de tablas, vistas, triggers, roles y tareas. Cero elementos sin clasificar. | Revisar inventario sin tocar ejecución. |
| [KI-12](KI-12.md) · P0 · Dictamen emitido, pendiente de validación | Con 11, contrastar MP y ADR con contrato, manifiesto, OpenAPI y políticas de organización. | Confundir soporte publicado con paridad. Registrar para cada brecha adaptación local, dependencia externa o exclusión justificada. | Aprobar matriz de roles, MFA, alta, recuperación, revocación, clientes y datos. Fijar línea base de carga, ventana de observación, RPO y RTO de restauración antes de ensayar. | Mantener decisiones anteriores sin promover la preview. |

## Fase 2 · Infraestructura aislada

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-21 · P0 · Pendiente | Con 12, preparar Compose preview, registro de aplicación y bootstrap para `blandskron/kroniam:1.0.0`. | Digest antiguo, exposición de secretos o issuer divergente. Verificar nuevo digest, variables públicas, secretos montados, TLS y retornos exactos. Demo solo loopback. | Validar Compose base y overlay, instalación limpia, reinicio y registro repetido sin duplicados. Probar discovery desde navegador y red interna con igual issuer público. | Desactivar overlay y restaurar manifiesto previo. |
| KI-22 · P0 · Pendiente | Con 21, aislar PostgreSQL, redes, claves y copias de `kroniam_db` y `documents_db`. | Migración automática irreversible y caída de réplica única. Usar instancia nueva o copia descartable y respaldo cifrado previo. | Denegar acceso cruzado con roles de ejecución. Restaurar datos y claves en entorno separado y verificar login, integridad y tiempos. | Restaurar imagen y copia compatibles juntas. Nunca abrir base actualizada con versión anterior. |

## Fase 3 · Autenticación, sesiones y autorización

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-31 · P0 · Pendiente | Con 22, validar OAuth 2.0 y OIDC Authorization Code con PKCE S256 en Login y callback. | Suplantación o repetición. Cliente público sin secreto, discovery desde issuer fijo, state y nonce aleatorios de un uso. | Exigir coincidencia exacta de issuer en discovery, respuesta e ID Token, firma RS256 por JWKS, aud del cliente, exp, nonce y state. Probar rotación de kid, firma inválida, retorno ajeno y código repetido o vencido a 60 s. | Deshabilitar cliente de ensayo y limpiar sesiones. |
| KI-32 · P0 · Pendiente | Con 31, validar acceso opaco con resource mediante introspección RFC 7662 confidencial en cada API. | Permisos obsoletos o caída IAM. Exigir active, iss, aud del recurso, exp, sub, organización, alcance y rol. Denegar por defecto. | Rechazar ID Token, refresh, audiencia ajena y campos ausentes. Caché por huella y contexto hasta el menor de 30 s y vida restante, sin prolongación por lectura. Ante timeout o respuesta inválida, sin decisión vigente devolver 503 y bloquear operaciones sensibles. Inactivo 401, permiso insuficiente 403. | Vaciar cachés y aislar APIs de prueba. |
| KI-33 · P0 · Pendiente | Con 32, coordinar sesión de App, pestañas, renovación, MFA y salida. | Robo o reutilización. Definir custodia contra XSS y CSRF, excluir tokens de logs y almacenamiento persistente del navegador. | Serializar renovación, guardar primero refresh rotado, probar reutilización y revocación de familia. Ante 401 renovar una vez, ante invalid_grant reautenticar. Probar revocación, limpieza local aun sin red y end_session_endpoint con retorno registrado. Exigir política MFA por organización y probar acceso insuficiente. | Revocar familias de ensayo y forzar nuevo login. |

## Fase 4 · Migración ensayada de datos

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-41 · P0 · Pendiente | Con 33, adaptar preflight, exportación e import-users para personas, organizaciones, membresías e identidades externas verificadas. | Colisiones y alta en organización inicial por omisión. Aislar huérfanos y conflictos de correo, slug o identidad. Usar source e ID estables, propietario previo, JSONL sin contraseñas, roles ni secretos. | Ensayar dry-run, conflicto atómico y dos importaciones sin duplicados. Conciliar por tipo y estado. Preservar suspendidos, activar invitados por enlace y verificar recuperación. Revisar bajas y cambios aparte porque repetir no actualiza estado. | Restaurar copia IAM y desechar lote protegido según retención. |
| KI-42 · P0 · Pendiente | Con 41, traducir resultados a mapa de tenant y principal. Asignar roles por aplicación y organización mediante consola autorizada y reconciliar WorkspaceControl. | Fusión por correo o privilegio global. Vincular ID local a (iss, sub) y tenant a organización explícita. Prohibir comodín derivado de rol de empresa. | Cero duplicados, huérfanos o diferencias injustificadas de membresías, permisos efectivos, áreas, grupos, propietarios, firmas, historial y auditoría. Comparar antes y después por usuario y tenant, incluyendo cambio de correo, doble pertenencia y baja. Reaplicar sin cambios. | Deshacer lote transaccional y restaurar mapas y asignaciones previos conservando IDs locales. |

## Fase 5 · Consumidores por grupos

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-51 · P0 · Pendiente | Con 42, adaptar WorkspaceControl, Profile, Login, Admin, AuditLogs y SettingsAI. | Doble escritura o controles solo visuales. Delegar cuenta y seguridad al IAM, validar permisos de negocio en servidor. | E2E de alta, invitación, cambio de organización, perfil, administración delegada, auditoría y configuración IA. API directa rechaza escalada. Verificar rutas sustitutas sin Auth. | Revertir grupo completo en entorno aislado y restaurar proyecciones. |
| KI-52 · P0 · Pendiente | Con 51, migrar primero DocsLibrary, DocsAccess, DocsSearch, DocsExport, DocsTransfer y RagDocsEmbedding, después Conversation, RagDocsChat, KnowledgeStudio, AgentOrchestrator y GoogleDriveImport. | Acceso lateral por ID, índice, caché, cola o stream. Resolver principal local y revalidar permisos por objeto y operación en cada salto. | Ejecutar suite positiva y negativa por servicio y extremo a extremo para ingesta, lectura, búsqueda, citas, descarga, borrado, transferencia, chat y artefactos. Repetir con recurso ajeno y permiso retirado durante ejecución. | Revertir despliegue de ensayo por grupo y drenar trabajos afectados. |

## Fase 6 · Servicios y proveedores externos

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-61 · P0 · Pendiente | Con 52, clasificar directorio, llamadas internas, workers, agentes y sandbox por actor, destino y permiso. | Confundir servicio con persona. Limitar client_credentials al directorio documentado. Mantener controles internos independientes de Auth para otros saltos hasta disponer de contrato adecuado. | Probar rotación, mínimo privilegio, denegación de token de servicio en API humana, aprobaciones HITL y trazabilidad de actor y tenant. Bloquear corte si algún flujo esencial aún requiere Auth. | Revocar credenciales nuevas y restituir canal interno previo en ensayo. |
| KI-62 · P0 · Pendiente | Con 51, validar MP-05/06, Google Drive y proveedores IA. | Confundir Google login con consentimiento Drive. Separar secretos, scopes y revocaciones. | Ensayar SMTP, recuperación, registro según política, Google por issuer y sub, Drive y Groq/Ollama por tenant. Identificar simulaciones y exigir evidencia real autorizada para cada integración habilitada antes del corte. | Restablecer conectores previos y revocar concesiones de prueba. |
| KI-63 · P1 · Pendiente | Con 61, decidir MP-09 para MCP y A2A. | Depender de propuesta. Exigir contrato versionado o mantener deshabilitada la capacidad nueva. | Documentar ausencia de consumidores o probar audiencia, delegación, denegación y revocación con alternativa aprobada sin Auth. | Retirar adaptador experimental. |

## Fase 7 · Validación y conmutación de I5

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-71 · P0 · Pendiente | Con 61, 62 y decisión 63, certificar seguridad, accesibilidad, rendimiento y regresión en bd-final-check. | Ventanas acumuladas entre cachés, streams y trabajos. Medir desde revocación confirmada hasta última autorización en todos los nodos con relojes sincronizados. | Máximo 60 s en cada caso de suspensión, baja, retirada de rol o permiso y revocación, incluso con caché caliente y caída IAM. Interrumpir streams y revalidar antes de efectos diferidos. Cero cruces entre dos empresas con usuarios exclusivos y compartidos. Comparar p95, p99, errores y carga de introspección con límites de KI-12. Probar WCAG 2.2 AA con teclado, lector, foco, contraste y zoom 400 % en login, consentimiento, MFA, errores y retorno. | Bloquear promoción, corregir o escalar barreras externas y repetir matriz. |
| KI-72 · P0 · Pendiente | Con 71, actualizar runbook, CI y respaldos. Ensayar ida y vuelta antes de cambiar el proveedor predeterminado. | Escrituras divergentes. Congelar cambios de identidad y permisos, drenar sesiones, respaldar, aplicar delta y reconciliar KI-42. Registrar bajas urgentes en ambos planes de recuperación. | Cronometrar retorno a legacy en menos de 2 min sin pérdida ni reactivaciones. Conmutar proxy, frontend y APIs juntos, invalidar sesiones, comprobar rechazo del emisor anterior, login y acceso documental. Exigir ci-fast y ci-integration verdes y observación durante ventana KI-12 antes de liberar escrituras. | Ante fuga, desajuste, bloqueo de login o umbral excedido, cerrar tráfico, restituir versión y autoridad previas, aplicar bajas, purgar caché, reautenticar y reabrir tras pruebas. Si falla reconciliación mantener cierre seguro. |

## Fase 8 · Retiro definitivo en I6

| ID · prioridad · estado | Objetivo, componentes y dependencias | Riesgo y mitigación | Aceptación y pruebas | Reversión |
| --- | --- | --- | --- | --- |
| KI-81 · P0 · Pendiente | Con 72 y vistas I6 validadas, desconectar Auth de consumidores, red, arranque, proxy y scripts sin eliminarlo todavía. | Dependencias dormidas. Revisar imports, URLs, variables, certificados, jobs, CI, FKs, vistas, funciones, triggers y procedimientos de restauración. | Instalación limpia y actualización con Auth inaccesible, ciclo completo de trabajos y recuperación sin llamadas ni dependencias activas. Adjuntar búsqueda estática, trazas y catálogo SQL. Exigir cero residuos operativos antes de borrar. | Restaurar artefactos de despliegue anteriores con IAM como única autoridad. |
| KI-82 · P0 · Pendiente | Con 81, retirar backend/Auth, endpoints antiguos, selector legacy, JWT y cookies heredados, RSA exclusivos, Compose, dependencias, auth-fast, skill y referencias operativas. | Destrucción de históricos. Separar limpieza SQL en último cambio con copia restaurada de prueba, inventario de propiedad y retención aprobados. Preservar tablas compartidas y migraciones de actualización necesarias. | Repetir KI-71, CI, restauración y actualización desde instalación existente. Rutas obsoletas ausentes, cero referencias ejecutables, secretos exclusivos revocados, README, ADR, runbook y catálogo vigentes. Clasificar referencias históricas. | Antes de purgar, revertir cambios por separado. Tras purga, restaurar copia aislada y reconciliar deltas bajo RPO/RTO acordados. El objetivo de 2 min deja de aplicar tras retirar legacy. |
