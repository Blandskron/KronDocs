import type { DocumentItem } from "@/entities/document/model/types.ts";
import type { listTenantMemberships } from "@/features/tenant-admin/api/tenant-admin.api.ts";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Checkbox } from "@/shared/ui/kds/Checkbox.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import { useRef, useState, type FormEvent } from "react";

export interface AssignmentForm {
  userId: string;
  allowDownload: boolean;
  dueAt: string;
}

export function AssignDocumentModal({
  document,
  users,
  error,
  onClose,
  onAssign,
}: {
  document: DocumentItem;
  users: Awaited<ReturnType<typeof listTenantMemberships>>;
  error: string;
  onClose: () => void;
  /** `true` si se asignó: entonces el diálogo se cierra. */
  onAssign: (form: AssignmentForm) => Promise<boolean>;
}) {
  const [form, setForm] = useState<AssignmentForm>({
    userId: "",
    allowDownload: true,
    dueAt: "",
  });
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const target = useRef<HTMLSelectElement>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !form.userId) return;
    pending.current = true;
    setBusy(true);
    try {
      if (await onAssign(form)) onClose();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      size="medium"
      aria-labelledby="assign-document-title"
      onClose={onClose}
      initialFocusRef={target}
    >
      <DialogHeader
        titleId="assign-document-title"
        eyebrow="Asignar documento"
        title={document.filename}
        onClose={onClose}
      />
      <form onSubmit={submit} aria-busy={busy}>
        <DialogBody>
          {error && (
            <InlineAlert status="error" urgent>
              {error}
            </InlineAlert>
          )}
          <Field
            label="Usuario destino"
            hint={
              users.length
                ? undefined
                : "No hay personas activas disponibles en esta empresa."
            }
            required
          >
            <Select
              ref={target}
              value={form.userId}
              onChange={(event) =>
                setForm({ ...form, userId: event.target.value })
              }
            >
              <option value="">Selecciona usuario</option>
              {users.map((user) => (
                <option key={user.userId} value={user.userId}>
                  {[user.displayName, user.email].filter(Boolean).join(" - ")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vencimiento" hint="Opcional, en tu hora local.">
            <TextInput
              type="datetime-local"
              value={form.dueAt}
              onChange={(event) =>
                setForm({ ...form, dueAt: event.target.value })
              }
            />
          </Field>
          <Checkbox
            label="Permitir descarga"
            checked={form.allowDownload}
            onChange={(event) =>
              setForm({ ...form, allowDownload: event.target.checked })
            }
          />
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!form.userId}
          >
            {busy ? "Asignando…" : "Asignar"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
