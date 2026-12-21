import { Button } from "@/shared/ui/kds/Button.tsx";
import { Search } from "lucide-react";
import type { FormEvent } from "react";

export function DocumentSearchBar({
  isLoading,
  query,
  onQueryChange,
  onSearch,
}: {
  isLoading: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onSearch: () => void;
}) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch();
  }

  return (
    <form
      role="search"
      aria-busy={isLoading}
      className="document-search-bar"
      onSubmit={handleSubmit}
    >
      <div className="document-search-input">
        <Search aria-hidden="true" size={18} />
        <input
          aria-label="Buscar documentos"
          type="search"
          maxLength={256}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Buscar por nombre o contenido indexado"
        />
      </div>
      <Button type="submit" busy={isLoading}>
        {isLoading ? "Buscando..." : "Buscar"}
      </Button>
    </form>
  );
}
