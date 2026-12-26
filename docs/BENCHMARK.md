# Benchmark de KronDocs

Referencia única de medición para [operación](operations.md), [frontend](../frontend/docs/DEVELOPMENT.md) y [entrega](release/README.md). Los objetivos de trabajo se mantienen en el [roadmap](ROADMAP.md).

## Latencia HTTP local

Con el entorno sintético activo, ejecuta desde la raíz `python scripts/eval/benchmark_local_budget.py`. El [script](../scripts/eval/benchmark_local_budget.py) escribe `.release-reports/PERFORMANCE_BUDGET.json`. Archiva cada ejecución antes de repetirla porque el archivo se sobrescribe.

- Revisa cada entrada de `measurements`, incluido su estado HTTP, latencia en milisegundos o error. La sonda consulta el frontend, el descubrimiento OIDC y los controles de base de datos de WorkspaceControl, chat, ingesta, búsqueda, acceso y biblioteca.
- `stack_running` indica que respondió **al menos un destino**. Un servicio inaccesible debe figurar como tal en el informe.
- Cada ejecución toma una muestra por destino con un timeout de tres segundos. Para medir p95 o p99 de operaciones autenticadas hace falta una prueba de carga separada. No extrapoles los tiempos de salud a consultas RAG ni a descargas.

## Presupuesto de interfaz

Ejecuta `npm run build` desde `frontend/` y compara los archivos iniciales con la misma configuración de producción. La referencia intermedia proviene de la migración KDS y no es una medición del último commit.

| Indicador | Base en `45a52ec` | Referencia intermedia | Objetivo de I7 |
| --- | --- | --- | --- |
| CSS inicial | 60,8 kB · 11,4 kB gzip | 68,5 kB · 13,3 kB gzip | Por debajo de la base |
| JS inicial | 233,9 kB · 73,9 kB gzip | 256,6 kB · 81,0 kB gzip | Por debajo de la base |
| Lighthouse móvil | 86 en landing y 77 en aplicación | Sin medición comparable | Mantener o superar ambos valores |
| Accesibilidad Lighthouse | 100 | Sin medición comparable | Mantener 100 y completar revisión manual |

Durante la convivencia de estilos se admite hasta 4 kB gzip adicionales de CSS inicial. Los 85,9 kB históricos de CSS con rutas incluyen cargas diferidas y no son comparables con el archivo inicial.

Ejecuta `npm run test:browser` para verificar ambos temas, axe y vistas de 390, 768 y 1280 px. Actualiza las capturas de referencia únicamente en Linux con la versión de Playwright fijada en [CI](../.github/workflows/ci-fast.yml). Comprueba las rutas sin orígenes externos con [offline.spec.js](../frontend/tests/browser/offline.spec.js).

## Comparación de CI

Los tiempos previos al cambio de estrategia corresponden a los runs `44140675146`, `44143081824` y `44856352253`. Los tiempos con caché eran estimaciones de planificación. Para evaluar una regresión compara ejecuciones reales con el mismo conjunto de trabajos y separa duración de cola y ejecución.

| Escenario | Antes (medido) | Después (estimado con caché) | Mejora |
| --- | ---: | ---: | ---: |
| PR de documentación (`docs/`, `*.md`) → `develop` | 12.8–15.7 min (~28 min Actions) | **~20–35 s** (~0.5 min Actions) | **~96%** |
| PR de Knowledge Studio / eval (`backend/KnowledgeStudio/`, `scripts/eval/`) → `develop` | N/A | **~15–25 s** (`studio-eval-fast`) | Gate dedicado |
| PR de 1–2 servicios backend → `develop` | 12.8–15.7 min (~28 min Actions) | **~1.5–2.5 min** (~2–4 min Actions) | **~84%** |
| PR de frontend → `develop` | 12.8–15.7 min (~28 min Actions) | **~1.8–2.6 min** (~2.5 min Actions) | **~83%** |
| PR de BD → `develop` | 12.8–15.7 min (~28 min Actions) | **~2.0–3.0 min** (~3–4 min Actions) | **~80%** |
| PR de integración `develop → main` | 12.8–15.7 min (~28–30 min Actions) | **~5–7 min** (~12–16 min Actions) | **~50–55%** |
| Publicación de release (tag `v*`) | No existía | **~6–8 min** (solo en tags) | CD controlado |

## Registro de resultados

Anota fecha, revisión o digest, recursos, corpus sintético, concurrencia y estado de caché. Guarda los informes en `.release-reports/` o como artefactos de CI y enlázalos desde el PR. Si una medición falta, déjala como pendiente.
