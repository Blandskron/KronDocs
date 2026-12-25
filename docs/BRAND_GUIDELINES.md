# Guía de Marca y Design System — KronDocs: Document Intelligence

> **Marca:** KronDocs by Blandskron. **KronDocs es un producto de Blandskron.**  
> **Descriptor:** Document Intelligence  
> **Eslogan:** *Turn Documents into Intelligence.*  
> **Licencia:** open source (MIT), © 2026 Blandskron  
> **Repositorio oficial:** `https://github.com/Blandskron/KronDocs`

---

## 1. Propósito e Identidad Visual (Kron Design System)

**KronDocs** adopta **Kron Design System (`@blandskron/design-system`)** con superficies neutras monocromas, botones primarios de alto contraste monocromo y acentos azules de marca verificados bajo **WCAG 2.2 AA** (`@axe-core/playwright`).

- **Superficies y tema:**
  - **Modo Oscuro:** lienzo `#0d0d0d`, superficies elevadas `#141414` / `#1b1b1b`, texto `#f5f5f5`, bordes `#2a2a2a`, acción primaria `#f5f5f5` sobre `#0d0d0d`, acento KronDocs `#60a5fa`.
  - **Modo Claro:** lienzo `#ffffff` / `#f6f6f5`, texto `#111111`, bordes `#e4e4e2`, acción primaria `#111111` sobre `#ffffff`, acento KronDocs `#2563eb`.
- **Tipografía local-first (SIL OFL 1.1, sin CDN):**
  - **Inter** para interfaz y encabezados.
  - **Sora** para el eslogan del acceso. El nombre KronDocs nunca se compone con una tipografía: se usa el logotipo.
  - **Source Serif 4** para el modo de lectura editorial en chat documental.
  - **JetBrains Mono** para código, etiquetas técnicas y citas `[Fuente N]`.

## 2. Recursos Oficiales de Marca

Los logotipos son los archivos originales, sin redibujar, en `frontend/public/brand/`. Los comparten la aplicación, la landing [index.html](../index.html) y el README.

| Recurso | Tema claro | Tema oscuro |
| --- | --- | --- |
| Logotipo KronDocs | `krondocs-logo-black.webp` | `krondocs-logo-white.webp` |
| Símbolo (recorte del logotipo) | `krondocs-symbol-black.webp` | `krondocs-symbol-white.webp` |
| Logotipo Blandskron | `blandskron-logo-black.webp` | `blandskron-logo-white.webp` |

El icono de pestaña es `frontend/public/favicon.png`: el símbolo negro con el trazo blanco opaco, legible en ambos temas.

**Reglas de uso**

- El logotipo de KronDocs va siempre con la firma «by» y el logotipo de Blandskron. En el README la firma va en el título. En React usa `Brand` de [Brand.tsx](../frontend/src/shared/components/Brand/Brand.tsx), que elige la versión de cada tema.
- Usa el símbolo solo donde no cabe el logotipo: barra lateral plegada, avatar del asistente, bienvenida del chat y pestaña.
- En texto corrido escribe «KronDocs, un producto de Blandskron» o «KronDocs by Blandskron». No uses el nombre anterior «Blandskron Documental».
- No recolorees, deformes ni redibujes los logotipos.

## 3. Guía Técnica de Componentes y Adaptadores KDS

- **Orden de capas CSS:** [frontend/src/shared/styles/index.css](../frontend/src/shared/styles/index.css) + puente de tokens [kds-bridge.css](../frontend/src/shared/styles/kds-bridge.css).
- **Adaptadores React (`KdsButton`, `KdsField`, `KdsSelect`, `KdsCard`, `KdsDialog`, `DataTable`):** ver [frontend/src/shared/ui/kds/README.md](../frontend/src/shared/ui/kds/README.md).
- **Desarrollo frontend y validación visual (Playwright + axe):** ver [frontend/docs/DEVELOPMENT.md](../frontend/docs/DEVELOPMENT.md).
