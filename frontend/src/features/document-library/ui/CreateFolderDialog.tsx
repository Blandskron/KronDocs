import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import type { FolderVisibility } from "../library-controller.ts";

const visibilityHints: Record<FolderVisibility, string> = {
  private: "Solo tú verás la carpeta.",
  area: "Las personas de tu área verán la carpeta. El acceso a cada documento no cambia.",
  company:
    "Las personas de tu empresa verán la carpeta. El acceso a cada documento no cambia.",
};

export function CreateFolderDialog({
  canShareWithArea,
  onCreate,
  onClose,
  error,
}: {
  canShareWithArea: boolean;
  onCreate: (name: string, visibility: FolderVisibility) => Promise<boolean>;
  onClose: () => void;
  error: string;
}) {
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<FolderVisibility>("private");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !name.trim()) return;
    pending.current = true;
    setBusy(true);
    try {
      if (await onCreate(name.trim(), visibility)) onClose();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      size="medium"
      aria-labelledby="create-folder-title"
      onClose={onClose}
      initialFocusRef={input}
    >
      <DialogHeader
        titleId="create-folder-title"
        eyebrow="Organiza tu biblioteca"
        title="Nueva Carpeta"
        onClose={onClose}
      />
      <form onSubmit={submit} aria-busy={busy}>
        <DialogBody>
          {error && (
            <InlineAlert status="error" urgent>
              {error}
            </InlineAlert>
          )}
          <Field label="Nombre de carpeta" required>
            <TextInput
              ref={input}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={255}
              autoComplete="off"
            />
          </Field>
          <Field label="Visibilidad" hint={visibilityHints[visibility]}>
            <Select
              value={visibility}
              onChange={(event) =>
                setVisibility(event.target.value as FolderVisibility)
              }
            >
              <option value="private">Privada</option>
              {canShareWithArea && (
                <option value="area">Compartida por área</option>
              )}
              <option value="company">Compartida con la empresa</option>
            </Select>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!name.trim()}
          >
            {busy ? "Creando…" : "Crear"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
