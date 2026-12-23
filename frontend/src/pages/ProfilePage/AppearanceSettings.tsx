import { type Density, useTheme } from "@/app/providers/ThemeProvider.tsx";
import { ThemeSwitcher } from "@/shared/components/ThemeSwitcher/ThemeSwitcher.tsx";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/ui/SegmentedControl.tsx";

const DENSITY_OPTIONS: ReadonlyArray<SegmentedOption<Density>> = [
  { value: "compact", label: "Compacta" },
  { value: "default", label: "Normal" },
  { value: "comfortable", label: "Cómoda" },
];

/** Preferencias de este navegador: se aplican al instante y no pasan por la API. */
export function AppearanceSettings() {
  const { density, setDensity, preference, setPreference, theme } = useTheme();
  return (
    <section
      className="profile-card appearance-settings"
      aria-labelledby="appearance-title"
    >
      <div className="profile-card-header">
        <h3 id="appearance-title">Apariencia</h3>
        <p>Los cambios se aplican al instante y se guardan en este navegador</p>
      </div>
      <div className="appearance-option">
        <strong>Tema</strong>
        <ThemeSwitcher
          preference={preference}
          resolvedTheme={theme}
          onChange={setPreference}
        />
      </div>
      <div className="appearance-option">
        <strong>Densidad</strong>
        <SegmentedControl
          label="Densidad de la interfaz"
          options={DENSITY_OPTIONS}
          value={density}
          onChange={setDensity}
        />
        <small>Cambia la altura de botones y campos.</small>
      </div>
    </section>
  );
}
