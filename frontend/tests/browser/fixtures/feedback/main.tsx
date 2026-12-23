// Fixture de prueba: no forma parte del build. La sirve kds-feedback.spec.js con Vite.
import { Download } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ToastProvider, useToast } from "@/shared/ui/Toast.tsx";
import { Tooltip } from "@/shared/ui/Tooltip.tsx";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { Dialog } from "@/shared/ui/kds/Dialog.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { FormSection } from "@/shared/ui/kds/FormSection.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { Skeleton, Spinner } from "@/shared/ui/kds/Loading.tsx";
import { Pagination } from "@/shared/ui/kds/Pagination.tsx";
import { Progress } from "@/shared/ui/kds/Progress.tsx";
import { TextInput } from "@/shared/ui/kds/TextInput.tsx";
import "@/shared/styles/index.css";

const theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.theme = theme;

function Fixture() {
  const notify = useToast();
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(false);
  return (
    <main style={{ padding: 80, display: "grid", gap: 24 }}>
      <h1>Feedback</h1>
      <div style={{ display: "flex", gap: 12 }}>
        <Button
          onClick={() =>
            notify({ message: "Cambios guardados.", status: "success" })
          }
        >
          Guardar
        </Button>
        <Button
          onClick={() =>
            notify({ message: "No se pudo sincronizar.", status: "error" })
          }
        >
          Fallar
        </Button>
        <Tooltip content="Descarga una copia en PDF">
          <IconButton aria-label="Descargar">
            <Icon icon={Download} />
          </IconButton>
        </Tooltip>
        <Button onClick={() => setDialog(true)}>Abrir diálogo</Button>
      </div>
      <Spinner label="Cargando" />
      <Skeleton lines={3} />
      <Progress label="Progreso conocido" value={40} />
      <Progress label="Progreso desconocido" />
      <Pagination
        label="Paginación de prueba"
        status={`Página ${page} de 2`}
        hasPrevious={page > 1}
        hasNext={page < 2}
        onPrevious={() => setPage(1)}
        onNext={() => setPage(2)}
      />
      <form>
        <FormSection
          title="Contacto"
          description="Usamos estos datos para avisarte."
          actions={<Button type="submit">Enviar</Button>}
        >
          <Field label="Correo">
            <TextInput type="email" autoComplete="email" />
          </Field>
        </FormSection>
      </form>
      {dialog && (
        <Dialog aria-label="Prueba" onClose={() => setDialog(false)}>
          <Tooltip content="Ayuda del diálogo">
            <Button>Con ayuda</Button>
          </Tooltip>
        </Dialog>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <ToastProvider>
    <Fixture />
  </ToastProvider>,
);
