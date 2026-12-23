// Fixture de prueba: no forma parte del build. La sirve kds-action-menu.spec.js con Vite.
import { Download, FolderInput, FolderOpen, Trash2 } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ActionMenu } from "@/shared/ui/ActionMenu.tsx";
import "@/shared/styles/index.css";

const theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.theme = theme;

function Fixture() {
  const [last, setLast] = useState("ninguna");
  const items = (prefix: string) => [
    {
      id: "open",
      label: "Abrir",
      icon: FolderOpen,
      onSelect: () => setLast(`${prefix}: Abrir`),
    },
    {
      id: "download",
      label: "Descargar",
      icon: Download,
      onSelect: () => setLast(`${prefix}: Descargar`),
    },
    {
      id: "move",
      label: "Mover",
      icon: FolderInput,
      disabled: true,
      onSelect: () => setLast(`${prefix}: Mover`),
    },
    {
      id: "delete",
      label: "Eliminar",
      icon: Trash2,
      danger: true,
      onSelect: () => setLast(`${prefix}: Eliminar`),
    },
  ];
  return (
    <main
      style={{
        padding: 24,
        minHeight: "100vh",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button type="button">Antes</button>
        <ActionMenu
          label="Acciones de Contrato.pdf"
          items={items("Contrato")}
        />
        <button type="button">Después</button>
        <output aria-label="Última acción">{last}</output>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <ActionMenu label="Acciones de Anexo.pdf" items={items("Anexo")} />
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
