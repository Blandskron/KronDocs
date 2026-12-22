# Auditoría de biblioteca · 14 de diciembre de 2026

Base 84f790f en develop. Orden de comprobación bajo /api/v1 según dependencias de cada flujo.

- GET `/health` validado. Sonda de vida pública sin parámetros. Responde 200 sin caché incluso si falla la base.
- GET `/health/db` validado. Disponibilidad para Compose. Verifica RSA, tablas, versiones, etiquetas y permiso de función SQL. Error genérico 503 sin caché.
- GET `/folders` validado. Raíces propias y compartidas por empresa o área, o parent_folder_id propio. Documento visible por conteo sin consulta por fila. DocumentSearchPage y selector de destino permiten reintentar desde el desplazamiento fallido.
- POST `/folders` validado. Nombre y padre opcional. CreateFolderDialog usa 201 y trata duplicados 409. Para compartir se exige contexto de empresa.
- PATCH `/folders/{folder_id}` validado. PATCH parcial por dueño, sin cambio de padre. Conserva empresa de una carpeta compartida al sustituir metadatos. No hay editor web directo.
- DELETE `/folders/{folder_id}` validado. Respuesta deleted. La cascada retira hijos y asociaciones sin borrar documentos. Repetir devuelve falso. Sin botón directo identificado.
- GET `/folders/{folder_id}/documents` validado. Listado paginado de una carpeta propia, 404 sin acceso. DocumentSearchPage conserva la página ante errores.
- POST `/folders/{folder_id}/documents/{document_id}` validado. Alta de vínculo personal idempotente. Mantiene deleted por compatibilidad histórica. La web usa movimiento, no alta individual.
- DELETE `/folders/{folder_id}/documents/{document_id}` validado. Solo retira el vínculo propio. El indicador deleted distingue una repetición sin cambios. API sin consumidor web directo.
- PATCH `/library/documents/{document_id}/folder` validado. MoveDocumentModal requiere folder_id. null quita las asociaciones, omisión 422. Bloquea documento y ancestros.
- GET `/library/recent` validado. Recientes por actualización de documentos procesados, no por visitas. DocumentSearchPage y controlador paginado.
- GET `/library/favorites` validado. Paginación privada por usuario tras verificar acceso. El controlador usa además marcadores para páginas parciales.
- POST `/library/markers` validado. Lote acotado document_ids. Omite documentos ocultos. Evita inferir favoritos desde una página parcial.
- POST `/library/favorites/{document_id}` validado. El controlador comprueba count y evita dobles envíos. Alta idempotente y 0 si no hay acceso.
- DELETE `/library/favorites/{document_id}` validado. Retira el favorito propio sin conceder lectura. La respuesta count refleja si se retiró una fila.
- GET `/documents/{document_id}/versions` validado. Historial descendente tras comprobar lectura. Se consulta el identificador visible sin materializar el contenido del documento. Sin acceso devuelve 404.
- POST `/documents/{document_id}/versions` validado. Alta 201 de referencia, tamaño, resumen y hash opcional. Serialización adicional por documento para numeración compartida, retención y validación BIGINT. Cada alta crea una versión.
- POST `/documents/{document_id}/versions/compare` validado. Se exigen dos números existentes. Compara texto aportado o descriptores almacenados. Se excluyen solo cabeceras del diff al contar cambios. Versiones ausentes 404.
- GET `/tags` validado. Catálogo ordenado por nombre e ID. Sin empresa activa solo se infiere una membresía inequívoca, de lo contrario lista vacía.
- POST `/tags` validado. 201 con nombre normalizado y color validado. Solo una colisión de nombre del tenant devuelve 409. Los errores no reflejan el color recibido.
- DELETE `/tags/{tag_id}` validado. Eliminación por ID dentro de la empresa activa. Una repetición o contexto ajeno devuelve deleted falso.
- GET `/documents/{document_id}/tags` validado. Se filtra por permiso documental y empresa del catálogo. Se conserva el soporte a documentos sin empresa con permiso de lectura. Recurso oculto 404.
- POST `/documents/{document_id}/tags` validado. Asociación idempotente por tag_id y documento. Valida catálogo y contexto bajo bloqueo de referencia. Un destino ajeno devuelve 404.
- DELETE `/documents/{document_id}/tags/{tag_id}` validado. Desvinculación acotada por empresa y visibilidad. El indicador deleted distingue el segundo intento. No borra la etiqueta ni el documento.

## Decisiones y evidencia

El orden de entrega priorizó disponibilidad y acceso, después la integridad de escrituras y por último la recuperación de la interfaz. El inventario se cerró por operación con una prueba de contrato y otra del flujo correspondiente. La suite final incluye tests/test_library_contract.py, que compara método y ruta con OpenAPI, exige el código de éxito documentado y verifica el 401 real en las 22 operaciones protegidas.

- **Disponibilidad.** Las sondas separan caída de dependencias y vida del proceso. Se revisaron el límite de cuerpo de 64 KiB, los errores sin valores de entrada y la consulta de identidad a Auth con timeout de socket de cinco segundos. SQLAlchemy usa pre_ping, una conexión persistente por defecto, hasta diez en total y 30 segundos para conexión y espera de pool. Esto no limita la duración de cada sentencia. Los logs de aplicación tienen fecha, nivel y nombre en texto. No se verificó exportación centralizada de trazas ni se midió capacidad bajo carga sostenida.
- **Integridad.** ManageLibrary delega en el repositorio las transacciones y filtros de acceso. tests/test_runtime_role.py cubre cambios parciales, borrado, dos empresas y versiones con PostgreSQL. Dos sesiones concurrentes con editores distintos produjeron los números 1 y 2. Con retención de dos, tres escrituras conservaron las dos últimas. La comprobación SQL de roles pasó sin ampliar permisos.
- **Coste de lectura.** tests/test_library_pages.py comparó páginas de 1 y 7 filas. El número de consultas se mantuvo en 1 para carpetas, 3 para recientes y favoritos por separado y 4 para contenido. Es una prueba de crecimiento de consultas, sin inferir mejoras de latencia. La consulta de permisos del historial solo proyecta el identificador.
- **Interfaz.** En búsqueda y selección de destino se puede reintentar la primera página o el mismo desplazamiento sin perder elementos ya cargados. Se evita anunciar una carpeta vacía durante un error. Las listas de versiones y etiquetas rechazan respuestas incompatibles en el adaptador TypeScript. Su cobertura es de API y adaptador, sin afirmar un recorrido gráfico para esas operaciones. Playwright usa respuestas controladas. El servicio no ejecuta modelos, RAG ni herramientas de agentes.

## Verificación local en bd-final-check

Se usaron datos sintéticos y configuración derivada de .env.example. Compose validó la configuración base y la de verificación. Con la imagen de ejecución, una cuenta temporal de Django inició sesión por HTTP. OpenAPI publicó 24 operaciones en 17 rutas. La sonda de base, carpetas, recientes y favoritos respondieron 200 y el historial inexistente devolvió 404. Se eliminó la cuenta. Los tests aislados sustituyen la consulta a Auth.

- Backend con la imagen library-tests, 322 pruebas aprobadas en 273,76 segundos. Ruff y compilación correctos. Quedan avisos de obsolescencia en la integración de FastAPI con OpenTelemetry y Starlette TestClient con httpx.
- Frontend con formato, lint, tipos, comprobación de formato, 150 pruebas unitarias y build correctos. Playwright completó 56 de 56 en la segunda ejecución sin cambios de timeout ni aserciones. En la primera, el encabezado de ajustes de IA superó los cinco segundos de espera.
- pip-audit 2.10.1 sobre el inventario congelado de la etapa base no informó vulnerabilidades conocidas. Se mantuvieron las dependencias durante la centralización de cabeceras. El inventario no verifica hashes de procedencia.
- Trivy 0.76.2 sobre la imagen final local `sha256:95b5880d7b427d95f9fea1f1cb15cf1d71526d4b70911d0b07f4631129377b93` informó cero coincidencias HIGH o CRITICAL en Alpine y python-pkg. Alpine 3.25 no figuraba en su lista de fin de soporte. El resultado depende del inventario reconocido y la base de avisos. La imagen usa Alpine actualizado durante la construcción y excluye pip y ensurepip del runtime. LIB-F01 y LIB-F02 quedan como evidencia de la imagen Debian anterior. Reevaluar cada reconstrucción.

El alcance defensivo cubrió controles de acceso, manejo de errores y dependencias. Se excluyeron pruebas ofensivas y certificación en producción. Para repetir, usar los servicios library-tests y library-audit del perfil test tras provisionar library-db-role según la [referencia](REFERENCE.md). Para revertir, restaurar juntos servicio y frontend mediante reversión del commit y reconstruir. No cambian variables ni esquema. Revertir código no recupera versiones ya retiradas por retención.
