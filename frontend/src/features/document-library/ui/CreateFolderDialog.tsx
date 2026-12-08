import { Button } from "@/shared/components/Button/Button.tsx";
import { ModalDialog } from "@/shared/components/ModalDialog.tsx";
import { X } from "lucide-react";
import type { FormEvent } from "react";
import { useRef, useState } from "react";

export function CreateFolderDialog({
  onCreate,
  onClose,
  error,
}: {
  onCreate: (
    name: string,
    options?: {
      visibility?: "private" | "area" | "company";
      areaId?: string | null;
    },
  ) => Promise<boolean>;
  onClose: () => void;
  error: string;
}) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<"private" | "area" | "company">(
    "private",
  );
  const [areaId, setAreaId] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !name.trim()) return;
    if (visibility === "area" && !areaId.trim()) return;
    pending.current = true;
    setBusy(true);
    try {
      if (
        await onCreate(name.trim(), {
          visibility,
          areaId: visibility === "area" ? areaId.trim() : null,
        })
      )
        onClose();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <ModalDialog
      className="move-document-modal"
      aria-labelledby="create-folder-title"
      onClose={onClose}
      initialFocusRef={input}
    >
      <header>
        <div>
          <p>Organiza tu biblioteca</p>
          <h2 id="create-folder-title">Nueva Carpeta</h2>
        </div>
        <Button variant="ghost" onClick={onClose} aria-label="Cerrar">
          <X size={18} />
        </Button>
      </header>
      <form onSubmit={submit} className="assign-document-form" aria-busy={busy}>
        {error && <p role="alert">{error}</p>}
        <label>
          Nombre de carpeta
          <input
            ref={input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={255}
            required
          />
        </label>
        <label>
          Visibilidad
          <select
            value={visibility}
            onChange={(event) =>
              setVisibility(
                event.target.value as "private" | "area" | "company",
              )
            }
          >
            <option value="private">Privada</option>
            <option value="area">Compartida por área</option>
            <option value="company">Compartida por empresa</option>
          </select>
        </label>
        {visibility === "area" && (
          <label>
            ID de área
            <input
              value={areaId}
              onChange={(event) => setAreaId(event.target.value)}
              maxLength={128}
              required
            />
          </label>
        )}
        <footer>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!name.trim() || (visibility === "area" && !areaId.trim())}
          >
            {busy ? "Creando…" : "Crear"}
          </Button>
        </footer>
      </form>
    </ModalDialog>
  );
}
