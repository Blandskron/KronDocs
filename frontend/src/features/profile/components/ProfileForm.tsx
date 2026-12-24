import { useEffect, useRef, useState, type FormEvent } from "react";
import type { MaybeClient } from "@/shared/api/types.ts";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
import { Button } from "@/shared/ui/kds/Button.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";
import { Field } from "@/shared/ui/kds/Field.tsx";
import { FormSection } from "@/shared/ui/kds/FormSection.tsx";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { Textarea, TextInput } from "@/shared/ui/kds/TextInput.tsx";
import type { useProfile } from "../hooks/useProfile.ts";
import type { Profile } from "../model/types.ts";
import { ProfileAvatar } from "./ProfileAvatar.tsx";

const EMPTY_DRAFT = {
  fullName: "",
  email: "",
  phoneNumber: "",
  location: "",
  position: "",
  department: "",
  preferredLanguage: "es",
  bio: "",
};

type Draft = typeof EMPTY_DRAFT;

function draftFrom(profile: Profile, fallbackName: string): Draft {
  const extra = profile.additional_info || {};
  const text = (name: string, fallback = "") =>
    typeof extra[name] === "string" ? extra[name] : fallback;
  return {
    fullName: text("full_name", fallbackName),
    email: profile.email ?? "",
    phoneNumber: profile.phone_number || "",
    location: text("location"),
    position: text("position"),
    department: text("department"),
    preferredLanguage: text("preferred_language", "es"),
    bio: text("bio"),
  };
}

export type ProfileFormProps = {
  state: ReturnType<typeof useProfile>;
  client: MaybeClient;
  /** Nombre de la cuenta: rellena el campo y las iniciales si el perfil está vacío. */
  accountName: string;
  accountEmail?: string | null;
  onCancel: () => void;
};

/** Datos personales y foto. Subir la foto no descarta los cambios sin guardar. */
export function ProfileForm({
  state,
  client,
  accountName,
  accountEmail,
  onCancel,
}: ProfileFormProps) {
  const { profile, formProfile, isSaving, error, isConflict, clearSuccess } =
    state;
  const initialName = useRef(accountName);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  // Solo las cargas completas rellenan el formulario; la foto no lo toca.
  useEffect(() => {
    if (formProfile) setDraft(draftFrom(formProfile, initialName.current));
  }, [formProfile]);

  const bind = (name: keyof Draft) => ({
    value: draft[name],
    disabled: isSaving,
    onChange: (event: { target: { value: string } }) => {
      const { value } = event.target;
      setDraft((current) => ({ ...current, [name]: value }));
      clearSuccess();
    },
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearSuccess();
    await state.save({
      email: draft.email,
      phone_number: draft.phoneNumber,
      additional_info: {
        ...profile?.additional_info,
        full_name: draft.fullName,
        location: draft.location,
        position: draft.position,
        department: draft.department,
        preferred_language: draft.preferredLanguage,
        bio: draft.bio,
      },
    });
  }

  return (
    <Card aria-label="Información personal">
      {error && (
        <InlineAlert
          status="error"
          urgent
          action={
            isConflict && (
              <Button onClick={state.reload} disabled={isSaving}>
                Descartar cambios y recargar perfil
              </Button>
            )
          }
        >
          {error}
        </InlineAlert>
      )}
      {state.saveSuccess && (
        <InlineAlert status="success">
          Perfil actualizado correctamente.
        </InlineAlert>
      )}
      <form
        className="profile-form"
        onSubmit={handleSubmit}
        aria-busy={isSaving}
      >
        <ProfileAvatar
          client={client}
          path={profile?.profile_picture_url}
          name={draft.fullName || accountName}
          disabled={isSaving}
          onUpload={(file) => {
            clearSuccess();
            return state.uploadAvatar(file);
          }}
          onRemove={state.removeAvatar}
        />
        <FormSection
          title="Datos personales"
          description="La información visible y de contacto de tu perfil."
        >
          <Field label="Nombre Completo" required>
            <TextInput
              {...bind("fullName")}
              maxLength={120}
              autoComplete="name"
            />
          </Field>
          <Field
            label="Correo de contacto"
            hint={`No cambia tu usuario ni el correo de identidad: ${accountEmail || "sin correo de identidad"}.`}
          >
            <TextInput
              {...bind("email")}
              type="email"
              maxLength={254}
              autoComplete="email"
            />
          </Field>
          <div className="profile-form-row">
            <Field label="Número de Teléfono">
              <TextInput
                {...bind("phoneNumber")}
                type="tel"
                maxLength={32}
                autoComplete="tel"
                placeholder="Ej: +56 9 1234 5678"
              />
            </Field>
            <Field label="Ubicación / Oficina">
              <TextInput
                {...bind("location")}
                maxLength={120}
                placeholder="Ciudad, país o sucursal"
              />
            </Field>
            <Field label="Cargo / Puesto">
              <TextInput
                {...bind("position")}
                maxLength={120}
                autoComplete="organization-title"
                placeholder="Ej: Analista de negocios"
              />
            </Field>
            <Field label="Departamento / Área">
              <TextInput
                {...bind("department")}
                maxLength={120}
                placeholder="Ej: Legal, Operaciones"
              />
            </Field>
          </div>
          <Field label="Idioma Preferido">
            <Select {...bind("preferredLanguage")}>
              <option value="es">Español (ES)</option>
              <option value="en">English (EN)</option>
            </Select>
          </Field>
          <Field label="Biografía / Acerca de mí">
            <Textarea
              {...bind("bio")}
              maxLength={2000}
              placeholder="Tu especialidad, tu área o notas para tu equipo."
            />
          </Field>
        </FormSection>
        <div className="profile-form-actions">
          <Button onClick={onCancel} disabled={isSaving}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" busy={isSaving}>
            {isSaving ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
