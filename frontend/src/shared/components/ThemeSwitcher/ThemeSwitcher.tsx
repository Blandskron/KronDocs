import { Monitor, Moon, Sun } from "lucide-react";

import type { ThemePreference } from "@/app/providers/ThemeProvider.tsx";
import { Icon } from "@/shared/ui/kds/Icon.tsx";
import { IconButton } from "@/shared/ui/kds/Button.tsx";
import {
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/ui/SegmentedControl.tsx";

const THEME_OPTIONS: ReadonlyArray<SegmentedOption<ThemePreference>> = [
  { value: "dark", label: "Oscuro", icon: Moon },
  { value: "light", label: "Claro", icon: Sun },
  { value: "system", label: "Sistema", icon: Monitor },
];

export function ThemeSwitcher({
  preference,
  resolvedTheme,
  collapsed = false,
  onChange,
  onToggle,
}: {
  preference: ThemePreference;
  resolvedTheme: "light" | "dark";
  collapsed?: boolean;
  onChange: (next: ThemePreference) => void;
  onToggle?: () => void;
}) {
  if (collapsed) {
    const label =
      resolvedTheme === "dark"
        ? "Cambiar a modo claro"
        : "Cambiar a modo oscuro";
    return (
      <IconButton
        variant="ghost"
        className="sidebar-theme-toggle"
        aria-label={label}
        title={label}
        onClick={onToggle}
      >
        <Icon icon={resolvedTheme === "dark" ? Sun : Moon} />
      </IconButton>
    );
  }

  return (
    <SegmentedControl
      label="Preferencia de tema"
      options={THEME_OPTIONS}
      value={preference}
      onChange={onChange}
    />
  );
}
