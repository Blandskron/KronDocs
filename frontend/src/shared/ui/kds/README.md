# Adaptadores React de Kron Design System

## Integración y cascada

Fija la versión exacta de `@blandskron/design-system`. Usa los colores de contraste de KronDocs y recursos locales, sin CDN. Inter se usa en la interfaz, Sora en la marca, Source Serif 4 en lectura y JetBrains Mono en código.

Comprueba el [orden de estilos](../../styles/index.css) y las tablas Markdown antes de cambiar la prioridad de las capas. Consulta los [controles visuales y presupuestos](../../../../../docs/BENCHMARK.md) y el [roadmap](../../../../../docs/ROADMAP.md) para las tareas pendientes.

La plantilla ejecutable es [KdsButton](index.ts). Para añadir un control, parte del elemento HTML que aporta su semántica y conserva sus atributos, eventos y referencia DOM con `ComponentPropsWithoutRef` y `forwardRef`. Los controles nativos se exportan desde el índice. Los adaptadores JSX se importan desde su módulo.

```tsx
import { KdsButton } from "@/shared/ui/kds";

<KdsButton variant="secondary" ref={cancelRef} onClick={onCancel}>
  Cancelar
</KdsButton>;
```

El botón usa `type="button"` y la variante primaria por defecto. Solicita `submit` explícitamente para enviar formularios. Las variantes secundaria y discreta usan `secondary` y `quiet`. La clase adicional sirve para composición local. El adaptador controla la clase base y traduce la variante a `data-variant`.

- Mantén las clases de KDS aquí. Evita copiar selectores, colores o reglas de negocio a los adaptadores.
- Conserva la etiqueta visible. Para un botón de solo icono aporta un nombre accesible con `aria-label`. Evita roles redundantes y controles interactivos anidados.
- Usa `disabled` cuando corresponda. `aria-disabled` por sí solo permite activar el control.
- Amplía [las pruebas de HTML](../../../../tests/kds-adapters.test.js) para cada variante. El render de servidor comprueba atributos. Al integrar un consumidor, verifica foco, teclado y eventos en navegador.

La matriz de compatibilidad documenta las reglas globales que aún tienen prioridad.

## Button e IconButton

[Button](Button.tsx) es el botón de la aplicación sobre `KdsButton`. Conserva la API anterior: la variante por defecto es `secondary`, `ghost` se traduce a `quiet` de KDS y `busy` desactiva el control y añade `aria-busy`. Importa desde `@/shared/components/Button/Button.tsx` o desde el módulo del adaptador.

```tsx
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";

<Button variant="primary" type="submit" busy={saving}>Guardar</Button>
<IconButton aria-label="Abrir navegación" onClick={open}>
  <Icon icon={Menu} />
</IconButton>
```

- `danger` y la forma cuadrada (`data-shape="square"`) son extensiones de KronDocs (FB-02) en [button.css](../../styles/extensions/button.css). Se retiran cuando KDS las incorpore.
- `IconButton` exige `aria-label` o `aria-labelledby` por tipos y mide `--kron-size` (44 px por defecto) en ambos lados.
- Hover (D-06): los botones de texto mantienen el subrayado de KDS. El botón cuadrado no tiene texto que subrayar, así que cambia fondo y borde. FB-03 sigue abierta para otros casos.
- Las reglas legadas sin capa de un contenedor siguen teniendo prioridad sobre `.k-button` hasta I7. `.ui-button--sm` es una clase de consumidor que se retira al migrar AgentRunPanel.

`ButtonLink` es un enlace con aspecto de botón primario. Úsalo para ir a otra página o sitio; para una acción, usa `Button`.

## Field, TextInput y Textarea

[Field](Field.tsx) etiqueta un único control y lo vincula con su ayuda y su error. [TextInput y Textarea](TextInput.tsx) aplican `.k-input` y conservan la referencia DOM.

```tsx
import { Field } from "@/shared/ui/kds/Field.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";

<Field
  label="Correo"
  hint="El de tu espacio de trabajo."
  error={errors.email}
  required
>
  <TextInput type="email" name="email" autoComplete="email" />
</Field>;
```

- Field genera el id si el control no lo trae y une `htmlFor`, `aria-describedby` (ayuda y error, sin borrar referencias propias) y `aria-invalid`. Un error vacío no marca el campo.
- El error es texto visible y borde de 2 px: no depende solo del color. Muéstralo tras validar y mueve el foco al primer campo inválido al enviar.
- `TextInput` acepta tipos de una línea (`text`, `email`, `password`, `search`, `tel`, `url`). También `datetime-local`, para fecha y hora. Casillas y selectores tienen su propio adaptador.
- La altura sigue la densidad de KDS (`--kron-size`, `data-density` en un contenedor `.kron`). Textarea parte del doble y se redimensiona en vertical.
- `.k-input` queda fuera de la regla legada de `global.css`, por lo que usa borde, fondo y relleno de KDS. El tamaño de letra sigue heredado hasta E09-C01.

### autocomplete

Indica siempre el propósito del dato (WCAG 1.3.5) para que el navegador y los gestores de contraseñas rellenen el campo:

| Dato                        | Atributos                                                   |
| --------------------------- | ----------------------------------------------------------- |
| Usuario o correo de acceso  | `autoComplete="username"`                                   |
| Contraseña actual           | `type="password" autoComplete="current-password"`           |
| Contraseña nueva o repetida | `type="password" autoComplete="new-password"`               |
| Nombre completo             | `autoComplete="name"`                                       |
| Correo de contacto          | `type="email" autoComplete="email"`                         |
| Teléfono                    | `type="tel" autoComplete="tel"`                             |
| Organización                | `autoComplete="organization"`                               |
| Búsqueda o filtro           | `type="search" autoComplete="off"`                          |
| Claves de API o tokens      | `type="password" autoComplete="off"` y `spellCheck={false}` |

No uses `autoComplete="off"` en datos personales: impide el autocompletado accesible.

## Select, Checkbox, Radio y Switch

[Select](Select.tsx) es un `<select>` nativo con `.k-input`: comparte borde, densidad y tema con TextInput y usa la flecha del sistema según `color-scheme`. Colócalo dentro de un `Field` para darle etiqueta, ayuda y error.

[Checkbox, Switch, Radio y RadioGroup](Checkbox.tsx) son inputs nativos con `.k-check` dentro de una etiqueta clicable (`.k-choice`).

```tsx
import { Checkbox, RadioGroup, Switch } from "@/shared/ui/kds/Checkbox.tsx";

<Checkbox label="Marcar como favorito" checked={favorite} onChange={toggle} />
<Switch label="Avisos por correo" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
<RadioGroup
  legend="Proveedor"
  value={provider}
  onChange={setProvider}
  options={[{ value: "groq", label: "Groq" }, { value: "ollama", label: "Ollama" }]}
/>;
```

- RadioGroup usa `fieldset` y `legend` y comparte un `name`. El navegador aporta las flechas, salta las opciones deshabilitadas y Tab entra solo en la opción marcada. No añadas `tabIndex` ni manejadores de flechas propios.
- Switch es una casilla con `role="switch"`: se anuncia como activado o desactivado y cambia con Espacio. Úsalo para ajustes con efecto inmediato; en formularios que se envían usa Checkbox.
- KDS no define el switch. [choice.css](../../styles/extensions/choice.css) dibuja pista y pulgar con tokens (contraste ≥ 3:1 en ambos temas) y usa colores del sistema en contraste forzado.
- Casillas y radios toman el acento de la marca (`accent-color`), con contraste ≥ 3:1 sobre el fondo.

## Card e Inset

[Card](Card.tsx) es la única tarjeta: `.k-card` con borde, radio de 12 px, relleno de 24 px y sin sombra, y apila su contenido. Renderiza `section` (usa `as="article"` para contenido autónomo) y se nombra con `aria-labelledby` apuntando a su encabezado.

```tsx
import { Card, Inset } from "@/shared/ui/kds/Card.tsx";

<Card aria-labelledby="quiz-heading">
  <h2 id="quiz-heading">Quiz interactivo</h2>
  <Inset>Contenido destacado</Inset>
  <Inset layout="row">Fila que se envuelve</Inset>
</Card>;
```

- No anides tarjetas: dentro de una Card, la zona destacada es `Inset` (fondo de superficie, sin borde).
- Card no es interactiva. No la envuelvas en un enlace ni pongas enlaces que contengan otros controles: coloca el enlace en el título y las acciones como botones.
- Las tarjetas de dominio (documento, KPI, perfil, flashcard) migran en sus etapas y se apoyan en Card.

## Avatar

[Avatar](Avatar.tsx) muestra una imagen o, si falta, hasta dos iniciales sobre `.k-avatar`. `size="large"` mide 5,5rem. Las iniciales son decorativas; con imagen, `alt` queda vacío si el nombre ya se lee al lado.

## Badge

[Badge](Badge.tsx) es una etiqueta de estado sobre `.k-badge`. `shared/components/Badge` lo reexporta con la misma API.

```tsx
import { Badge } from "@/shared/ui/kds/Badge.tsx";

<Badge variant="danger">Fallido</Badge>
<Badge variant="ai" icon={<Sparkles size={11} />}>Generado por IA</Badge>
```

| `variant`                   | `data-status` | Origen                                                         |
| --------------------------- | ------------- | -------------------------------------------------------------- |
| `neutral` (por defecto)     | —             | KDS, tono secundario                                           |
| `success`, `warning`        | igual         | KDS                                                            |
| `danger`                    | `error`       | KDS                                                            |
| `info`, `accent`            | igual         | Extensión                                                      |
| `ai`, `verified`, `pending` | igual         | Extensión FB-04 ([tokens](../../styles/extensions/tokens.css)) |

- El texto nombra el estado; el color y el icono solo lo refuerzan. No uses un badge vacío ni solo un icono.
- El icono es decorativo y se oculta con `aria-hidden`.
- [badge.css](../../styles/extensions/badge.css) alinea icono y texto en fila y da a cada tono texto, fondo tenue y borde con contraste ≥ 4,5:1 en ambos temas.

## InlineAlert

[InlineAlert](Alert.tsx) es un mensaje en línea sobre `.k-alert` con `status` `info` (por defecto), `success`, `warning` o `error`, un `title` opcional y una `action` opcional al final.

```tsx
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";

<InlineAlert status="error">No se pudo sincronizar el historial.</InlineAlert>
<InlineAlert status="error" urgent title="Sesión caducada">
  Vuelve a iniciar sesión para guardar los cambios.
</InlineAlert>
```

**Regla de rol.** Por defecto usa `role="status"`: el lector de pantalla lo anuncia sin interrumpir. Usa `urgent` (`role="alert"`) solo cuando el error bloquea lo que la persona intenta hacer ahora y necesita actuar de inmediato: un formulario que no se envió, una sesión caducada o un permiso denegado. El resultado de una acción en segundo plano, una exportación o un aviso informativo es `status`, aunque sea un error.

- El rol lo decide `urgent`; un `role` pasado por props se ignora.
- Monta la alerta cuando aparece el mensaje (renderizado condicional). Un contenedor vacío que cambia de texto también se anuncia, pero no lo dejes visible sin contenido.
- [alert.css](../../styles/extensions/alert.css) deja el tono en el borde, el fondo y el título, y el mensaje en el color de texto (≥ 4,5:1 en ambos temas).
- Los fallos de página completa usan [ErrorState](../ErrorState.tsx) (también integrado en `PageState` y `ErrorBoundary`).

## ActionMenu

[ActionMenu](../ActionMenu.tsx) es el menú de acciones (⋮) de tarjetas, filas y cuenta. Es una extensión FB-13 porque KDS aún no publica `k-menu`; la lógica vive en el hook headless [useMenuButton](../../hooks/useMenuButton.ts).

```tsx
import { ActionMenu } from "@/shared/ui/ActionMenu.tsx";

<ActionMenu
  label={`Acciones de ${document.title}`}
  items={[
    { id: "open", label: "Abrir", icon: FolderOpen, onSelect: open },
    {
      id: "move",
      label: "Mover",
      icon: FolderInput,
      onSelect: move,
      disabled: !canMove,
    },
    {
      id: "delete",
      label: "Eliminar",
      icon: Trash2,
      onSelect: askDelete,
      danger: true,
    },
  ]}
/>;
```

- Sigue el [patrón APG Menu Button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/): Enter, Espacio o ↓ abren en el primer ítem y ↑ en el último; ↑/↓ con ciclo, Inicio/Fin y búsqueda por letra; Escape cierra y devuelve el foco al botón; Tab cierra y deja avanzar el foco; elegir devuelve el foco al botón.
- `label` nombra el botón y el menú: incluye el objeto («Acciones de Contrato.pdf») para distinguir menús repetidos.
- Un ítem `disabled` sigue enfocable para que se anuncie, pero no actúa. `danger` solo cambia el tono: confirma con `ConfirmModal` lo que no se puede deshacer.
- `trigger` sustituye a `label` e `icon` cuando el botón es propio, como la tarjeta de cuenta de `Sidebar`. Debe tener nombre accesible y recibir todas las propiedades.
- El menú se abre hacia arriba o se alinea al inicio del botón si no cabe en el viewport.
- [menu.css](../../styles/extensions/menu.css) usa la superficie elevada y la elevación `--kd-shadow-overlay` (FB-06, en [tokens.css](../../styles/extensions/tokens.css)); en oscuro se apoya en borde y superficie.
- No pongas enlaces ni controles de formulario dentro: cada ítem es una acción.

## Dialog

[Dialog](Dialog.tsx) es el único diálogo modal. `ModalDialog` lo reexporta con la misma API y `ConfirmModal` lo compone con `Button`.

```tsx
import { Dialog } from "@/shared/ui/kds/Dialog.tsx";

{
  open && (
    <Dialog
      className="move-document-modal"
      aria-labelledby={titleId}
      onClose={close}
      initialFocusRef={input}
    >
      …
    </Dialog>
  );
}
```

- Se monta abierto con `showModal()` y se desmonta para cerrarlo. El top layer nativo vuelve inerte el fondo. El adaptador cicla Tab y Mayús + Tab, cierra con Escape o clic en el fondo y devuelve el foco al control que lo abrió si sigue en la página.
- Dale nombre con `aria-labelledby` o `aria-label`. El foco inicial va a `initialFocusRef`, al control con `autoFocus` o al primero enfocable. En confirmaciones destructivas enfoca la acción segura.
- Se puede abrir un Dialog dentro de otro (por ejemplo, el historial dentro de la importación de Google Drive): Escape y el ciclo de Tab solo afectan al diálogo superior.
- Todos los `<dialog>` de la app usan Dialog; no crees `<dialog>` propios.
- `size` fija el ancho: `medium` (560 px), `wide` (850 px) o `full` (1100 px y toda la altura, para visores). Sin `size`, lo fija la clase del consumidor. Los estilos están en [dialog.css](../../styles/extensions/dialog.css).
- Con `size`, compón `DialogHeader` (título, antetítulo, acciones y botón de cierre), `DialogBody` (la parte que se desplaza) y `DialogFooter` (acciones, con la principal al final).
- Muestra el fallo de una acción dentro del diálogo con `InlineAlert` y conserva lo escrito para reintentar. Fuera quedaría inerte.
- Las filas de archivos o procesos usan `record-list` y `record`, compartidas por transferencias, PDF e historial de Drive.

## Patrón validado en Auditoría

- `KdsTextInput` conserva las propiedades de un campo de texto y la referencia a HTMLInputElement. Encierra el control en un label visible o vincúlalo con htmlFor. El filtro y sus efectos pertenecen a la página.
- Las tablas de datos usan `DataTable` (sección siguiente). `KdsTable` queda para marcado nativo excepcional; las tablas Markdown del chat siguen en `SafeMarkdown`.
- Mantén las extensiones específicas bajo selectores del consumidor. Antes de eliminar CSS compartido, busca usos en otras rutas y en contenido generado, como las tablas Markdown del chat.
- Prueba los estados de carga, datos, vacío y error. Evita exportar filas anteriores cuando la consulta actual haya fallado. Verifica la descarga con datos sintéticos.

## DataTable

[DataTable](Table.tsx) es la tabla de datos sobre `.k-table` (extensión FB-14 en [table.css](../../styles/extensions/table.css)). Recibe columnas declarativas y genera `caption`, `th scope="col"` y la etiqueta de cada celda.

```tsx
import { DataTable, type DataTableColumn } from "@/shared/ui/kds/Table.tsx";

const columns: DataTableColumn<Evento>[] = [
  {
    id: "fecha",
    header: "Fecha",
    cell: (e) => <time dateTime={e.at}>{e.at}</time>,
  },
  {
    id: "detalle",
    header: "Detalle",
    className: "audit-detail",
    cell: (e) => e.detail,
  },
];

<DataTable
  caption="Eventos de auditoría"
  hideCaption
  layout="stack"
  columns={columns}
  rows={items}
  rowKey={(e) => e.id}
/>;
```

- `caption` nombra la tabla. Usa `hideCaption` solo si la página ya muestra un título equivalente.
- `layout="scroll"` (por defecto) desplaza en horizontal. Solo cuando el contenido desborda, el contenedor pasa a ser una región con el nombre del caption y entra en el orden de tabulación: las flechas desplazan y Tab o Mayús + Tab salen.
- `layout="stack"` convierte cada fila en una ficha con todas sus columnas cuando el contenedor mide menos de 40rem (consulta de contenedor, no de viewport). Declara los roles de tabla para que los lectores de pantalla sigan anunciando filas y encabezados, y la etiqueta visual no se lee dos veces.
- Anchos, alineación y tipografía de una columna van en su `className`, bajo un selector del consumidor.
- `sort` (`"ascending"` o `"descending"`) publica `aria-sort` en el encabezado de la columna que manda el orden. Solo lo indica: la página aporta el control y pide los datos ya ordenados al servidor, porque ordenar una página suelta mentiría. En Auditoría es un `Select` «Orden».

## Stat

[StatGroup y Stat](../Stat.tsx) muestran cifras en una sola superficie separada por líneas (extensión FB-15 en [stat.css](../../styles/extensions/stat.css)). El grupo necesita `label`; cada cifra, `label`, `value` y un `hint` breve opcional. No pongas cada cifra en su propia tarjeta.

## Tipografía

La [escala común](../../styles/extensions/typography.css) usa Inter para la interfaz y JetBrains Mono para código. Con raíz de 16 px, el cuerpo mide 16 px y el texto pequeño 14 px. Los títulos h1 se adaptan entre 24 y 32 px. Los niveles h2, h3 y h4 usan 22, 18 y 16 px. Usa el nivel semántico que corresponda sin repetir tamaños en cada pantalla.

La bienvenida de chat conserva un título destacado. La lectura editorial mantiene Source Serif 4 a 15,5 px con interlineado 1,78. Al cambiar la escala, revisa los 12 recorridos en ambos temas a 390, 768 y 1280 px y comprueba las métricas en [las pruebas de cascada](../../../../tests/browser/kds-cascade.spec.js).

## Iconos de Lucide

Usa [Icon](Icon.tsx) para los SVG compartidos. Hereda el color del texto y evita el filtro de inversión de las imágenes externas. Los tamaños compact, default y large equivalen a 0,7, 1 y 1,4 veces el token --kron-icon. El tamaño del icono es independiente del área interactiva del control.

```tsx
import { Download, CircleCheck } from "lucide-react";
import { Icon } from "@/shared/ui/kds/Icon.tsx";

<Icon icon={Download} size="compact" />
<Icon icon={CircleCheck} label="Completado" />
```

Omite label cuando el texto adyacente ya expresa el significado. Si el icono identifica por sí solo un estado, indica un nombre y se expondrá como imagen. En un botón de solo icono, asigna el nombre al botón y deja el SVG decorativo.

## EmptyState

[EmptyState](../EmptyState.tsx) es el estado vacío reutilizable (extensión FB-01 en [empty-state.css](../../styles/extensions/empty-state.css)). También lo consume `PageState` cuando se activa `empty`.

```tsx
import { FileText } from "lucide-react";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";

<EmptyState
  icon={FileText}
  title="Aún no hay documentos"
  description="Sube un PDF, DOCX o Markdown para empezar a consultar tu espacio."
  action={
    <Button variant="primary" onClick={openUpload}>
      Subir documento
    </Button>
  }
/>;
```

**Guía de copy.**

- **Título:** indica el estado actual en 3–6 palabras sin jerga técnica («Aún no hay documentos», «Sin resultados para esta búsqueda»).
- **Descripción:** una frase breve que explique qué aparecerá aquí o cómo desbloquear la vista; omítela si el título basta.
- **Acción principal:** un único verbo en infinitivo y concreto («Subir documento», «Limpiar filtros»). Usa `secondaryAction` solo cuando exista una alternativa real y nunca más de dos botones.
- **Jerarquía:** ajusta `headingLevel` (`h1`, `h2` o `h3`) al nivel semántico de la pantalla; el icono es siempre decorativo (`aria-hidden="true"`).

## ErrorState

[ErrorState](../ErrorState.tsx) presenta errores bloqueantes de página o sección sobre tokens KDS ([error-state.css](../../styles/extensions/error-state.css)) con `role="alert"`, sin exponer trazas técnicas y con acción de recuperación (`onRetry` o `action`). Lo consumen `ErrorBoundary` y `PageState`.

```tsx
import { ErrorState } from "@/shared/ui/ErrorState.tsx";

<ErrorState
  title="No pudimos mostrar esta página"
  description="Vuelve a cargar para recuperar la aplicación."
  onRetry={() => window.location.reload()}
/>;
```

## Spinner y Skeleton

[Spinner y Skeleton](Loading.tsx) usan `.k-spinner` y `.k-skeleton` con [loading.css](../../styles/extensions/loading.css). Se detienen con `prefers-reduced-motion`.

```tsx
import { Skeleton, Spinner } from "@/shared/ui/kds/Loading.tsx";

<p role="status">
  <Spinner size="compact" /> Cargando historial…
</p>
<div aria-busy="true"><Skeleton lines={3} /></div>
```

- El texto anuncia la espera y el Spinner queda decorativo. Usa `label` solo si no hay texto visible.
- Skeleton siempre es decorativo. Úsalo cuando conozcas la forma del contenido que va a llegar.
- `PageState` con `loading` ya incluye el Spinner y el texto en `role="status"`.

## Progress

[Progress](Progress.tsx) es un `<progress>` nativo (extensión FB-16 en [progress.css](../../styles/extensions/progress.css)).

```tsx
import { Progress } from "@/shared/ui/kds/Progress.tsx";

<Progress label={`Progreso de ${file.name}`} value={percent} />
<Progress label="Preparando la descarga" />
```

- `label` es obligatorio e incluye el objeto. Sin un `value` numérico la barra es indeterminada: no inventes un porcentaje.
- Es para tareas que avanzan. Las métricas y los gráficos de Studio no son progreso.

## FileDropzone

[FileDropzone](../FileDropzone.tsx) elige archivos con clic, teclado o arrastre (extensión FB-17 en [dropzone.css](../../styles/extensions/dropzone.css)).

```tsx
import { FileDropzone } from "@/shared/ui/FileDropzone.tsx";

<FileDropzone
  label="Seleccionar documento"
  title="Arrastra un archivo o haz clic para elegirlo"
  hint="PDF o Word, hasta 20 MiB."
  accept=".pdf,.docx"
  files={files}
  onFiles={setFiles}
/>;
```

- El `<input type="file">` nativo ocupa toda la zona: el navegador aporta el arrastre, el foco y el teclado.
- `accept` no limita lo que se arrastra. Valida en `onFiles`, marca `invalid` y explica el motivo con `InlineAlert`.

## SegmentedControl

[SegmentedControl](../SegmentedControl.tsx) elige una entre pocas opciones visibles y se aplica al instante (extensión FB-09 en [segmented.css](../../styles/extensions/segmented.css)).

```tsx
import { SegmentedControl } from "@/shared/ui/SegmentedControl.tsx";

<SegmentedControl
  label="Densidad de la interfaz"
  options={DENSITY_OPTIONS}
  value={density}
  onChange={setDensity}
/>;
```

- Es un grupo de botones con `aria-pressed`. En un formulario que se envía usa `RadioGroup`; con más de cuatro opciones, `Select`.
- Con `iconOnly` solo se ve el icono; `label` queda como nombre accesible y título.

## PageHeader

[PageHeader](../../components/PageHeader/PageHeader.tsx) es la cabecera de todas las páginas de gestión (extensión FB-07 en [page-header.css](../../styles/extensions/page-header.css)). Aporta el único `h1`; el chat conserva su barra de conversación.

## Pagination

[Pagination](Pagination.tsx) recorre páginas dentro de un `nav` con `.k-nav`. Para listas acumulativas usa [LibraryPagination](../../../features/document-library/ui/LibraryPagination.tsx), que añade el siguiente tramo con «Cargar más» y ofrece reintentar. Comparten [pagination.css](../../styles/extensions/pagination.css).

```tsx
import { Pagination } from "@/shared/ui/kds/Pagination.tsx";

<Pagination
  label="Paginación de auditoría"
  status={`${offset + 1}–${offset + items.length} de ${total}`}
  busy={loading}
  hasPrevious={offset > 0}
  hasNext={offset + limit < total}
  onPrevious={() => goTo(offset - limit)}
  onNext={() => goTo(offset + limit)}
/>;
```

- `status` se anuncia al cambiar. Con una sola página solo se muestra el resumen.
- Los botones no disponibles usan `aria-disabled` y no ejecutan la acción, así el foco no se pierde. Mantén montado el componente y conserva el total mientras llega la página.

## Toast

[ToastProvider y useToast](../Toast.tsx) muestran avisos globales (extensión FB-01 en [toast.css](../../styles/extensions/toast.css)). El proveedor está en `app/main.tsx`.

```tsx
import { useToast } from "@/shared/ui/Toast.tsx";

const notify = useToast();
notify({ message: "Parámetros actualizados.", status: "success" });
```

- La región `role="status"` está siempre montada y nunca toma el foco. Un mensaje repetido se renueva y se ven tres como máximo.
- `info` y `success` se cierran a los 6 segundos y esperan mientras tengan el puntero o el foco. `warning` y `error` permanecen hasta cerrarlos.
- Confirma acciones terminadas. Un error que bloquea una tarea va junto a ella con `InlineAlert` o `Field`.
- Un `Dialog` abierto vuelve inerte el resto de la página: dentro de él usa `InlineAlert`.

## FormSection

[FormSection](FormSection.tsx) agrupa campos relacionados con título, ayuda y acciones ([form-section.css](../../styles/extensions/form-section.css)).

```tsx
import { FormSection } from "@/shared/ui/kds/FormSection.tsx";

<form onSubmit={save}>
  <FormSection
    title="Contacto"
    description="Usamos estos datos para avisarte."
    actions={<Button type="submit">Guardar</Button>}
  >
    <Field label="Correo">
      <TextInput type="email" autoComplete="email" />
    </Field>
  </FormSection>
</form>;
```

- No crea un `form`. Ajusta `headingLevel` a la jerarquía de la página. Para opciones excluyentes usa `RadioGroup`, que aporta `fieldset` y `legend`.

## Tooltip

[Tooltip](../Tooltip.tsx) añade una descripción breve a un control (extensión FB-12 en [tooltip.css](../../styles/extensions/tooltip.css)) sin cargar `interactions.js`.

```tsx
import { Tooltip } from "@/shared/ui/Tooltip.tsx";

<Tooltip content="Descarga una copia en PDF">
  <IconButton aria-label="Descargar">
    <Icon icon={Download} />
  </IconButton>
</Tooltip>;
```

- Aparece con el puntero o el foco de teclado y Escape lo cierra sin cerrar el diálogo que lo contiene (WCAG 1.4.13).
- Complementa el nombre accesible, no lo sustituye. En pantallas táctiles no aparece: no pongas ahí información imprescindible.
- No lo combines con `title`. Un control con `disabled` no recibe foco y no puede mostrarlo.
