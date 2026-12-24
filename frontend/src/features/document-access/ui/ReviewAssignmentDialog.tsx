import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/shared/ui/kds/Dialog.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { Textarea, TextInput } from "@/shared/ui/kds/TextInput.tsx";
import { useRef, useState, type FormEvent } from "react";

export type ReviewAction = "reject" | "sign";

/** Pide el motivo del rechazo o el nombre de la firma antes de enviarlos. */
export function ReviewAssignmentDialog({
  action,
  onClose,
  onConfirm,
}: {
  action: ReviewAction;
  onClose: () => void;
  onConfirm: (detail: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const rejecting = action === "reject";
  const reason = useRef<HTMLTextAreaElement>(null);
  const signature = useRef<HTMLInputElement>(null);
  const close = () => {
    if (!saving) onClose();
  };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !value.trim()) return;
    setSaving(true);
    try {
      if (await onConfirm(value.trim())) onClose();
      else setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog
      size="medium"
      aria-labelledby="review-title"
      onClose={close}
      initialFocusRef={rejecting ? reason : signature}
    >
      <DialogHeader
        titleId="review-title"
        title={rejecting ? "Rechazar asignación" : "Registrar firma simple"}
        busy={saving}
        onClose={close}
      />
      <form onSubmit={submit} aria-busy={saving}>
        <DialogBody>
          {failed && (
            <InlineAlert status="error" urgent>
              No se pudo guardar. Revisa el estado de la asignación antes de
              volver a intentarlo.
            </InlineAlert>
          )}
          {rejecting ? (
            <Field label="Motivo del rechazo" required>
              <Textarea
                ref={reason}
                rows={3}
                maxLength={2000}
                value={value}
                disabled={saving}
                onChange={(event) => setValue(event.target.value)}
              />
            </Field>
          ) : (
            <Field label="Nombre para la firma simple" required>
              <TextInput
                ref={signature}
                autoComplete="name"
                maxLength={4096}
                value={value}
                disabled={saving}
                onChange={(event) => setValue(event.target.value)}
              />
            </Field>
          )}
        </DialogBody>
        <DialogFooter>
          <Button disabled={saving} onClick={close}>
            Volver
          </Button>
          <Button
            type="submit"
            variant={rejecting ? "danger" : "primary"}
            busy={saving}
            disabled={!value.trim()}
          >
            {saving ? "Guardando…" : "Confirmar"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
