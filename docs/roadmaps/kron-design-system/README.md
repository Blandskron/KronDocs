# Kron Design System en KronDocs

Plan de adopción de `@blandskron/design-system` en el frontend. Solo describe el trabajo pendiente; las tareas cerradas se consultan en el historial de Git.

**Estado.** E02 en curso, sin tareas P0 pendientes. Las siguientes tareas P1 disponibles son [KDS-E02-C14-T001](stages/E02.md#kds-e02-c14-t001) (`EmptyState`) y [KDS-E02-C15-T001](stages/E02.md#kds-e02-c15-t001) (`ErrorState`). [KDS-E04-C01-T001](stages/E04.md#kds-e04-c01-t001) no tiene dependencias, pero abrir E04 requiere la revisión de E02.

| Documento | Para qué sirve |
|---|---|
| [Backlog](BACKLOG.md) | Índice de tareas abiertas con prioridad, puntos y dependencias |
| [Etapas](stages/) | Fichas de cada tarea: alcance, pasos, aceptación y evidencia |
| [Validación](QUALITY_GATES.md) | Controles comunes, presupuestos y pruebas visuales |
| [Compatibilidad](COMPATIBILITY_MATRIX.md) | Componentes por migrar y selectores legados por revisar |
| [Línea base](baseline/README.md) | Hallazgos visuales abiertos, capturas previas y rutas que deben conservarse |
| [Propuestas para KDS](DESIGN_SYSTEM_FEEDBACK.md) | Mejoras para KronDesignSystem, separadas de las tareas del frontend |
| [Guía de adaptadores](../../../frontend/src/shared/ui/kds/README.md) | Uso de Button, Field, Select, Card, Dialog y demás adaptadores |

## Alcance pendiente

| Etapa | Tareas | Puntos |
|---|---:|---:|
| [E00 · Investigación y diagnóstico](stages/E00.md) | 4 | 9 |
| [E02 · Componentes fundamentales](stages/E02.md) | 8 | 18 |
| [E03 · Landing pública e identidad comercial](stages/E03.md) | 15 | 25 |
| [E04 · Layout y navegación de la aplicación](stages/E04.md) | 17 | 47 |
| [E05 · Migración de módulos documentales](stages/E05.md) | 13 | 37 |
| [E06 · Inteligencia artificial y experiencias especializadas](stages/E06.md) | 16 | 46 |
| [E07 · Administración y gestión empresarial](stages/E07.md) | 13 | 35 |
| [E08 · Calidad, accesibilidad y rendimiento](stages/E08.md) | 17 | 43 |
| [E09 · Consolidación y Production Readiness](stages/E09.md) | 16 | 39 |
| **Total pendiente** | **119** | **299** |

Las estimaciones usan 1, 2, 3 o 5 puntos por tarea. Recalibrar con más pantallas antes de fijar fechas.

## Decisiones vigentes

- **D-01 a D-03.** Superficies opacas y neutras, blancos en claro y grises o negros en oscuro. Botón principal monocromo. La marca krondocs aporta acentos con contraste verificado.
- **D-04 y D-05.** Inter para interfaz, Sora para marca y landing, Source Serif 4 para lectura y JetBrains Mono para código. Tema inicial según el sistema y fuentes locales.
- **D-06.** El botón cuadrado con icono indica el hover con fondo y conserva el subrayado de KDS en el resto; la variante sin subrayado sigue como propuesta FB-03. Evitar excepciones globales.
- Fijar la versión exacta de KDS y revisar dependencias, licencias, compatibilidad y tamaño antes de actualizar. No incorporar CDN.
- Respetar el [orden de importación](../../../frontend/src/shared/styles/index.css). El legado sin capa conserva prioridad. Antes de retirar un selector, comprobar consumidores en todas las rutas y en Markdown. Las extensiones usan tokens y se limitan a su consumidor.
- El alcance es frontend. Conservar los contratos HTTP, permisos, aislamiento de sesión y tenant, navegación y accesibilidad.

## Cómo mantener este plan

1. Trabajar en una tarea por vez dentro del alcance autorizado. Comprobar dependencias, priorizar P0, leer la ficha y [las instrucciones de frontend](../../../frontend/AGENTS.md). Confirmar el código real y tomar referencias antes de editar.
2. Aplicar los [controles comunes](QUALITY_GATES.md) y las pruebas de la ficha. Entregar un commit atómico por tarea directamente en `develop` mientras se mantenga la indicación del usuario, con resultados y limitaciones en el mensaje. Para revertir, usar `git revert` en orden inverso de dependencias y repetir la validación.
3. Al cerrar una tarea, quitar su fila del backlog, su ficha y las referencias de dependencia resueltas; actualizar los totales y el estado de este archivo, y retirar ciclos y etapas vacíos. Conservar solo decisiones vigentes, riesgos abiertos, hallazgos sin resolver y evidencias que aún se necesiten.
4. Revisar el conjunto en ambos temas y registrar las propuestas para KDS. No avanzar de ciclo ni de etapa sin autorización: la persona responsable revisa la etapa antes de abrir la siguiente.

## Riesgos abiertos

Probabilidad (P) e impacto (I) de 1 a 5. Exposición = P × I. Revisar al cerrar cada ciclo.

| ID | Riesgo | P | I | Exp. | Mitigación | Disparador | Responsable | Tareas |
|---|---|---:|---:|---:|---|---|---|---|
| R-01 | Cambios incompatibles en KDS durante la alfa | 4 | 4 | 16 | Mantener la versión exacta y ejecutar las pruebas de los adaptadores de `shared/ui/kds` antes de actualizar KDS | Nuevo release de KDS | Frontend | E09-C12 |
| R-02 | Regresiones visuales fuera de los recorridos cubiertos | 2 | 4 | 8 | Revisar los diffs por ruta y probar estados de error, vacío y paginación con [pruebas de interacción](../../../frontend/tests/browser/audit-pilot.spec.js) | Ruta nueva o cambio de referencias | QA | Transversal |
| R-03 | Conflictos de cascada entre el legado sin capa y `@layer kron` | 3 | 4 | 12 | Comprobar consumidores compartidos antes de retirar reglas, incluidas las tablas Markdown; activar la capa legado solo en E09 | Diferencias visuales inesperadas | Frontend | E09-C01 |
| R-04 | Pérdida de identidad KronDocs (citas, lectura editorial, visor) | 3 | 4 | 12 | Extensiones de dominio explícitas; no forzar componentes genéricos | Revisión de diseño | Diseño | E06 |
| R-05 | Contraste insuficiente con la marca `krondocs` de KDS | 3 | 4 | 12 | Validar con axe y contraste manual (D-02) en cada cambio de color | Fallo axe | Diseño | Transversal |
| R-06 | Regresión funcional en páginas monolíticas al migrar (Documentos, Admin, Perfil) | 4 | 3 | 12 | Extraer subcomponentes sin cambio visual antes de migrar | Fallo de pruebas de navegador | Frontend | E05-C01-T001, E07-C01 |
| R-07 | Romper flujos de seguridad (login, OIDC, CSRF, permisos) | 2 | 5 | 10 | Tareas visuales sin tocar lógica; pruebas existentes obligatorias | Cambio en `features/auth/api` | Frontend | E04-C13 |
| R-08 | Doble descarga de fuentes y crecimiento del CSS | 3 | 2 | 6 | Unificar `@font-face`; presupuesto CSS | Build supera el presupuesto | Frontend | Transversal |
| R-09 | KDS no incorpora las propuestas a tiempo y las extensiones locales crecen hasta un fork | 3 | 3 | 9 | Extensiones etiquetadas `FB-xx`; revisión por ciclo | Más de 5 extensiones sin propuesta | Arquitectura | E09-C02 |
| R-10 | Diferencias de captura entre sistemas operativos (fuentes y antialiasing) | 4 | 2 | 8 | Referencias generadas solo en Linux (CI o la imagen Docker fijada) | Falsos positivos | QA | Transversal |
| R-11 | Accesibilidad declarada sin prueba manual | 2 | 4 | 8 | Protocolo manual en E08; no declarar conformidad | Afirmaciones en la documentación | QA | E08-C01 a C05 |
| R-12 | Alcance excesivo por tarea (varias familias en un cambio) | 3 | 3 | 9 | Un commit atómico por tarea | Commit con más de una familia | Revisión | Todas |
| R-14 | La landing en GitHub Pages pierde recursos al cambiar rutas | 2 | 3 | 6 | Copia versionada de KDS en `docs/assets/kds` y comprobación de enlaces | Pages con 404 | Frontend | E03-C02 |
| R-15 | `latest` de npm apunta a una alfa y alguien instala sin versión | 3 | 2 | 6 | Fijado exacto y lint de `package.json` en revisión | `^` o `latest` en el diff | Revisión | Transversal |

Volver al [roadmap de KronDocs](../../ROADMAP.md).
