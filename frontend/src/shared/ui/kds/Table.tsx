import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { KdsTable } from "./index";

export { KdsTable as Table, type KdsTableProps as TableProps } from "./index";

export type DataTableColumn<Row> = {
  id: string;
  /** Texto del encabezado. También rotula la celda cuando la tabla se apila. */
  header: string;
  cell: (row: Row) => ReactNode;
  /** Clase de la celda y su encabezado, para anchos o alineación del consumidor. */
  className?: string;
  /** Orden vigente de las filas. Solo lo indica: el control lo aporta la página. */
  sort?: "ascending" | "descending";
};

export type DataTableProps<Row> = {
  /** Nombre de la tabla. Es el `caption` y, si hay desplazamiento, el de la región. */
  caption: string;
  /** Oculta el caption visualmente cuando la página ya muestra un título. */
  hideCaption?: boolean;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /**
   * `scroll` conserva la tabla y desplaza en horizontal. `stack` convierte cada
   * fila en una ficha con todas sus columnas cuando el contenedor mide menos de 40rem.
   */
  layout?: "scroll" | "stack";
  className?: string;
};

/** Indica si el elemento desborda en horizontal y se mantiene al cambiar de tamaño. */
function useHorizontalOverflow<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [overflowing, setOverflowing] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () =>
      setOverflowing(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return [ref, overflowing] as const;
}

/**
 * Tabla de datos sobre `.k-table` con caption, encabezados de columna y modo
 * responsive (FB-14). Solo es una parada de tabulación cuando hay que desplazarla.
 */
export function DataTable<Row>({
  caption,
  hideCaption = false,
  columns,
  rows,
  rowKey,
  layout = "scroll",
  className,
}: DataTableProps<Row>) {
  const captionId = useId();
  const [regionRef, overflowing] = useHorizontalOverflow<HTMLDivElement>();
  // Con `display` distinto de tabla algunos navegadores pierden la semántica:
  // en modo apilado se declara explícitamente.
  const role = (value: string) => (layout === "stack" ? value : undefined);

  return (
    <div
      ref={regionRef}
      className={["k-data-table", className].filter(Boolean).join(" ")}
      data-layout={layout}
      role={overflowing ? "region" : undefined}
      aria-labelledby={overflowing ? captionId : undefined}
      tabIndex={overflowing ? 0 : undefined}
    >
      <KdsTable role={role("table")}>
        <caption id={captionId} data-hidden={hideCaption ? "" : undefined}>
          {caption}
        </caption>
        <thead role={role("rowgroup")}>
          <tr role={role("row")}>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                role={role("columnheader")}
                className={column.className}
                aria-sort={column.sort}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={role("rowgroup")}>
          {rows.map((row) => (
            <tr key={rowKey(row)} role={role("row")}>
              {columns.map((column) => (
                <td
                  key={column.id}
                  role={role("cell")}
                  className={column.className}
                  data-label={column.header}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </KdsTable>
    </div>
  );
}
