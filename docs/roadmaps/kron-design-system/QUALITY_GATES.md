# Validación de cambios

## Presupuestos y referencias

Línea base de 45a52ec. La columna «Actual» se midió en e733551 con `npm run build`; actualizarla al cerrar cada ciclo. Revisar los presupuestos tras E00-C07.

| Indicador | Línea base | Actual | Presupuesto para la migración |
|---|---|---|---|
| CSS de producción | 60,8 kB, 11,4 kB gzip | 71,0 kB, 13,5 kB gzip (+2,1) | ≤ +4 kB gzip durante la convivencia (hasta E08). Por debajo de la línea base al cerrar E09 |
| JS inicial (`index-*.js`) | 233,9 kB, 73,9 kB gzip | 233,6 kB, 73,8 kB gzip | ≤ +3 kB gzip por adaptadores |
| JS total | 495,6 kB, 161,1 kB gzip | 498,1 kB, 163,1 kB gzip (+1,2 %) | ≤ +5 % |
| Lighthouse landing (registro previo) | Rendimiento 86 / 77 móvil, Accesibilidad 100 | Sin medir | No bajar. Se vuelve a medir en E00-C07-T002 |
| Lighthouse app | Login 97/100/96/91 (registro previo) | Sin medir | Igual o mejor. La app autenticada se mide en E00-C07-T002 |

## Controles comunes

Antes de cerrar una tarea de frontend ejecutar desde `frontend` el formato, ambos linters, la auditoría de dependencias, tipos, comprobación de formato, pruebas unitarias, build y navegador según [la guía de desarrollo](../../../frontend/docs/DEVELOPMENT.md). Corregir las regresiones y distinguirlas de los [hallazgos previos](baseline/README.md). Para documentación, comprobar cifras y enlaces con `python scripts/ci/check_docs_links.py` desde la raíz.

Validar los flujos, los contratos de API y la consola. Probar Tab, Mayús + Tab, flechas, Escape y foco visible. Ejecutar axe en ambos temas y revisar capturas a 390, 768 y 1280 px. No introducir orígenes externos ni secretos. Ensayar la reversión si cambian dependencias u orden de hojas. Al cerrar la etapa, ejecutar la suite completa y obtener revisión humana. En E08 y E09 documentar además NVDA o VoiceOver, zoom al 400 %, contraste forzado y movimiento reducido. Para E05, E06 y E07 usar también la [verificación de entrega](../../release/README.md) con bd-final-check y .env.example.

## Pruebas visuales y de red

- Las capturas de comparación se generan en **Linux en CI** (imagen oficial de Playwright ya usada en `ci-fast.yml`) para evitar diferencias de fuentes entre sistemas operativos. Las capturas locales de Windows sirven solo como evidencia de revisión.
- Una diferencia visual esperada se aprueba actualizando el snapshot **en la misma tarea** y describiendo el cambio en la entrega.
- No se borran pruebas existentes. Si un selector de prueba depende de una clase legada, se sustituye por un selector de rol o texto en la misma tarea, sin cambiar lo que se verifica.
- Los datos de prueba son siempre sintéticos (dominio `.invalid` e identidades ficticias).

### Reproducir la comprobación visual

Desde frontend, con las dependencias instaladas y el build actualizado, ejecutar
`npx playwright test visual.spec.js --repeat-each=3` en la imagen Linux de
Playwright fijada en ci-fast.yml. El comando habitual `npm run test:browser`
también ejecuta las 72 comparaciones una vez. En Windows y macOS se comprueban
los recorridos y se guardan capturas locales en test-results para revisión.

Desde Windows o macOS, la comparación Linux se ejecuta con Docker desde la
raíz sobre una copia del árbol (el volumen del repositorio se monta en solo
lectura y `node_modules` se instala dentro del contenedor):

```sh
docker run --rm --init -v "$PWD:/src:ro" -v "$PWD/.release-reports/visual:/out" \
  mcr.microsoft.com/playwright:v1.65.0-noble bash -c '
  mkdir /work && cd /src && tar --exclude="*/node_modules" --exclude=./.git -cf - ./frontend ./scripts | tar -xf - -C /work
  cd /work/frontend && npm ci && npm run build
  npx playwright test visual.spec.js --update-snapshots=changed
  npx playwright test visual.spec.js --repeat-each=3
  cp -r tests/browser/visual.spec.js-snapshots /out/'
```

Usar la misma etiqueta y digest de imagen que ci-fast.yml. Revisar cada PNG
cambiado antes de copiarlo a `frontend/tests/browser/visual.spec.js-snapshots/`;
copiar solo los recorridos que la tarea debía cambiar.

Los 12 recorridos usan los contratos sintéticos de capture_showcase_local.mjs
en claro y oscuro a 390 × 844, 768 × 1024 y 1280 × 800. Se fijan reloj, zona
UTC, idioma es-CL y escala 1. Se espera a las fuentes, se desactivan las
animaciones y se oculta el cursor de texto. No se enmascaran regiones porque
el reloj y los datos fijos estabilizan el contenido. El umbral por píxel es
0,1 y se tolera hasta el 0,05 % de píxeles distintos por captura.

Ante diferencias, revisar esperado, actual y diff en test-results. Solo para
un cambio aprobado, regenerar el caso en el mismo entorno con
`npx playwright test visual.spec.js -g "light 390 login" --update-snapshots`
y repetir la comprobación sin actualizar. Ajustar el filtro al caso revisado.

### Diagnosticar diferencias en GitHub Actions

El job de frontend de [CI Rápido](../../../.github/workflows/ci-fast.yml)
ejecuta el arnés dentro de `npm run test:browser`. Si falla una comparación
con diff, abre el resumen de la ejecución y descarga el artefacto
`kds-visual-diff-<id>-<intento>` antes de 14 días. Cada carpeta identifica
el tema, el ancho y el recorrido. Compara la referencia (`-expected.png`)
con la captura (`-actual.png`) y localiza los cambios en `-diff.png`.
Solo se suben esos PNG de las pruebas visuales sintéticas. Una ejecución
normal sin diferencias no genera artefacto. Si el fallo ocurre antes de
crear un diff, consulta el registro de Playwright.

La subida no corrige ni oculta el fallo. Para aprobar una referencia nueva,
revisa el cambio de diseño, regenera solo el caso afectado en Linux según
el procedimiento anterior y versiona el PNG revisado en
`frontend/tests/browser/visual.spec.js-snapshots/` junto al cambio y su
justificación. No uses las imágenes de diagnóstico como referencia directa.

Para verificar la entrega sin cambiar archivos versionados en el remoto,
ejecuta `gh workflow run ci-fast.yml --ref develop -f verify_visual_diff=true`.
El disparo manual activa todos los ámbitos de CI. Tras pasar la suite real,
el job sustituye temporalmente la referencia clara del login a 390 px por
la oscura en el runner. Exige que falle esa comparación y que los tres PNG
existan y tengan contenido. Al salir restaura la referencia. Solo este
ensayo manual trata esa diferencia concreta como un resultado esperado.

### Carga sin acceso a Internet

Desde `frontend`, ejecutar `npm run build` y
`npm run test:browser -- offline.spec.js`. La suite de CI también incluye
[estas pruebas](../../../frontend/tests/browser/offline.spec.js).
Cada caso abre un contexto limpio de Chromium, bloquea los service workers,
permite solo el origen local del servidor y controla las conexiones WebSocket.
La ruta se comprueba mediante la URL y un elemento visible. Se fuerzan
Inter, JetBrains Mono, Sora y Source Serif 4 con texto en español. El registro
JSON por ruta informa del número de peticiones, los archivos tipográficos
recibidos y los orígenes bloqueados, sin cabeceras ni parámetros de consulta.
Una solicitud externa hace fallar el caso aunque la pantalla siga funcionando.

Para repetirlo contra la imagen Docker, ejecutar Chromium
y Nginx en el mismo espacio de red de Docker y asignar a cada variable
`VITE_*_BASE_URL` de la imagen el valor `http://127.0.0.1:8080/test-api`.
Usar una configuración temporal de Playwright con `testDir: "./tests/browser"`,
`use: { baseURL: "http://127.0.0.1:8080" }` y sin `webServer` para apuntar
a Nginx. Las API se simulan con los contratos de las capturas.

La prueba requiere un servidor local. No acredita navegación con el servidor
apagado ni sincronización sin conexión. No activa Google OIDC ni Picker.

### Construcción de la imagen

Desde la raíz, con Docker y el archivo de ejemplo, ejecutar los dos comandos.
La compilación necesita acceso a los registros de paquetes. La comprobación
sin red externa se aplica al navegador durante la ejecución.

```sh
docker compose -p bd-final-check --env-file .env.example -f docker/docker-compose.yml config --quiet
docker compose -p bd-final-check --env-file .env.example -f docker/docker-compose.yml build blandskron-frontend
```
