import { Button } from "@/shared/ui/kds/Button.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import { Search } from "lucide-react";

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
  return (
    <form
      role="search"
      aria-busy={isLoading}
      className="library-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSearch();
      }}
    >
      <div className="library-search-field">
        <Icon icon={Search} size="compact" />
        <TextInput
          aria-label="Buscar documentos"
          type="search"
          autoComplete="off"
          maxLength={256}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Buscar por nombre o contenido indexado"
        />
      </div>
      <Button type="submit" busy={isLoading}>
        {isLoading ? "Buscando…" : "Buscar"}
      </Button>
    </form>
  );
}
