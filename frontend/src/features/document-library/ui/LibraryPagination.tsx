import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";

/** Lista acumulativa: añade el siguiente tramo sin sustituir lo ya cargado. */
export function LibraryPagination({
  page,
  onLoadMore,
  label = "documentos cargados",
}: {
  page: { items: unknown[]; hasMore: boolean; loading: boolean; error: string };
  onLoadMore: () => void;
  /** Texto tras el número, con su concordancia: «carpetas cargadas». */
  label?: string;
}) {
  return (
    <div className="kd-pagination">
      <span role="status">
        {page.loading ? "Cargando…" : `${page.items.length} ${label}`}
      </span>
      {(page.hasMore || page.error) && (
        <Button
          aria-disabled={page.loading}
          onClick={page.loading ? undefined : onLoadMore}
        >
          {page.error && !page.loading ? "Reintentar" : "Cargar más"}
        </Button>
      )}
      {page.error && (
        <InlineAlert status="error" urgent>
          {page.error}
        </InlineAlert>
      )}
    </div>
  );
}
