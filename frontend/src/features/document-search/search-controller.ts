import type {
  DocumentItem,
  SearchFilters,
} from "@/entities/document/model/types.ts";
import type { MaybeClient } from "@/shared/api/types.ts";
import { toError } from "@/shared/lib/errors.ts";
import { searchDocuments } from "./api/document-search.api.ts";

export function createSearchController(apiClient: MaybeClient) {
  let active = true,
    version = 0;
  let pending: AbortController | undefined;
  let submitted: SearchFilters = {};
  let state: {
    documents: DocumentItem[];
    total: number;
    offset: number;
    limit: number;
    error: string;
    isLoading: boolean;
  } = {
    offset: 0,
    limit: 20,
    documents: [],
    total: 0,
    error: "",
    isLoading: false,
  };
  const listeners = new Set<() => void>();
  function emit(patch: Partial<typeof state>) {
    if (!active) return;
    state = { ...state, ...patch };
    listeners.forEach((notify: () => void) => notify());
  }
  async function runSearch(filters: SearchFilters = {}, keepTotal = false) {
    if (!active || !apiClient) return;
    const request = ++version;
    submitted = { ...filters };
    pending?.abort();
    pending = new AbortController();
    emit({
      documents: [],
      offset: filters.offset ?? 0,
      // Al cambiar de página el total sigue vigente y la paginación no desaparece.
      total: keepTotal ? state.total : 0,
      error: "",
      isLoading: true,
    });
    try {
      const response = await searchDocuments(
        apiClient,
        filters,
        pending.signal,
      );
      if (active && request === version)
        emit({
          documents: response.items,
          total: response.total,
          offset: response.offset,
          limit: response.limit,
          isLoading: false,
        });
    } catch (caughtError) {
      const error = toError(caughtError);
      if (active && request === version)
        emit({ error: error.message, isLoading: false });
    }
  }
  return {
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    getSnapshot: () => state,
    runSearch,
    goToOffset: (offset: number) => runSearch({ ...submitted, offset }, true),
    start: () => {
      active = true;
      return runSearch({ status: "PROCESSED" });
    },
    dispose: () => {
      active = false;
      version += 1;
      pending?.abort();
    },
  };
}
