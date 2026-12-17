# Plan de adopción de Kron Design System

E02 en curso y sin tareas P0 pendientes. La siguiente tarea disponible es [KDS-E02-C05-T001](stages/E02.md#kds-e02-c05-t001) (P1). [KDS-E04-C01-T001](stages/E04.md#kds-e04-c01-t001) ya no tiene dependencias, pero abrir E04 requiere la revisión de E02.

## Alcance pendiente

| Etapa | Tareas | Puntos |
|---|---:|---:|
| [E00 · Investigación y diagnóstico](stages/E00.md) | 4 | 9 |
| [E02 · Componentes fundamentales](stages/E02.md) | 14 | 34 |
| [E03 · Landing pública e identidad comercial](stages/E03.md) | 15 | 25 |
| [E04 · Layout y navegación de la aplicación](stages/E04.md) | 17 | 47 |
| [E05 · Migración de módulos documentales](stages/E05.md) | 13 | 37 |
| [E06 · Inteligencia artificial y experiencias especializadas](stages/E06.md) | 16 | 46 |
| [E07 · Administración y gestión empresarial](stages/E07.md) | 13 | 35 |
| [E08 · Calidad, accesibilidad y rendimiento](stages/E08.md) | 14 | 34 |
| [E09 · Consolidación y Production Readiness](stages/E09.md) | 16 | 39 |
| **Total pendiente** | **125** | **315** |

El [backlog](BACKLOG.md) es el índice de trabajo abierto. Las estimaciones usan 1, 2, 3 o 5 puntos por tarea. Recalibrar con más pantallas antes de fijar fechas.

## Decisiones que siguen vigentes

- **D-01 a D-03.** Superficies opacas y neutras, blancos en claro y grises o negros en oscuro. Botón principal monocromo. La marca krondocs aporta acentos con contraste verificado.
- **D-04 y D-05.** Inter para interfaz, Sora para marca y landing, Source Serif 4 para lectura y JetBrains Mono para código. Tema inicial según el sistema y fuentes locales.
- **D-06.** La variante de botón con icono sin subrayado sigue como propuesta FB-03. Evitar excepciones globales.
- Usar la [guía de adaptadores](../../../frontend/src/shared/ui/kds/README.md). Fijar la versión exacta de KDS y revisar dependencias, licencias, compatibilidad y tamaño antes de actualizar. No incorporar CDN.
- Respetar el [orden de importación](../../../frontend/src/shared/styles/index.css). El legado sin capa conserva prioridad. Antes de retirar un selector, comprobar consumidores en todas las rutas y en Markdown. Las extensiones usan tokens y se limitan a su consumidor.
- El alcance es frontend. Conservar los contratos HTTP, permisos, aislamiento de sesión y tenant, navegación y accesibilidad.

## Cómo mantener este plan

1. Trabajar en una tarea por vez dentro del alcance autorizado. Comprobar dependencias, priorizar P0, leer la ficha y [las instrucciones de frontend](../../../frontend/AGENTS.md). Confirmar el código real y tomar referencias antes de editar.
2. Aplicar los [controles comunes](QUALITY_GATES.md) y las pruebas específicas de la ficha. Adjuntar resultados y limitaciones al cambio. Entregar un commit atómico por tarea directamente en `develop` mientras se mantenga la indicación del usuario. Para revertir, usar `git revert` en orden inverso de dependencias y repetir la validación.
3. Al cerrar una tarea con evidencia, quitar su fila, su ficha y las referencias de dependencia resueltas. Actualizar los totales. Retirar ciclos y etapas vacíos. Conservar solo decisiones vigentes, riesgos abiertos y evidencias que aún se necesiten.
4. Revisar el conjunto en ambos temas y registrar las propuestas para KDS. No avanzar de ciclo ni de etapa sin autorización. La persona responsable revisa la etapa antes de abrir la siguiente.
