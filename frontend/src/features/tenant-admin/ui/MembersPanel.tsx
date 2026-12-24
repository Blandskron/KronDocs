import type {
  DirectoryPerson,
  listTenantAreas,
  listTenantMemberships,
} from "@/features/tenant-admin/api/tenant-admin.api.ts";
import { AdminPanel } from "@/features/tenant-admin/ui/AdminPanel.tsx";
import { Button } from "@/shared/components/Button/Button.tsx";
import { Select } from "@/shared/ui/kds/Select.tsx";
import { UserPlus, UsersRound } from "lucide-react";
import { useState, type FormEvent } from "react";

type Area = Awaited<ReturnType<typeof listTenantAreas>>[number];
type Member = Awaited<ReturnType<typeof listTenantMemberships>>[number];
export type MemberChanges = Pick<Member, "role" | "status" | "areaId">;

const ROLE_OPTIONS = [
  { value: "TENANT_ADMIN", label: "Admin empresa" },
  { value: "LEADER", label: "Líder" },
  { value: "USER", label: "Usuario" },
];

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Con acceso",
  PENDING: "Pendiente de aprobar",
  DISABLED: "Sin acceso",
};

function RoleSelect({
  value,
  label,
  disabled,
  onChange,
}: {
  value: string;
  label?: string;
  disabled: boolean;
  onChange: (role: string) => void;
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      {ROLE_OPTIONS.map((role) => (
        <option key={role.value} value={role.value}>
          {role.label}
        </option>
      ))}
    </Select>
  );
}

function AreaSelect({
  value,
  label,
  areas,
  disabled,
  onChange,
}: {
  value: string;
  label?: string;
  areas: Area[];
  disabled: boolean;
  onChange: (areaId: string) => void;
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Sin área</option>
      {areas.map((area) => (
        <option key={area.areaId} value={area.areaId}>
          {area.name}
        </option>
      ))}
    </Select>
  );
}

export function MembersPanel({
  members,
  areas,
  disabled,
  onUpdate,
}: {
  members: Member[];
  areas: Area[];
  disabled: boolean;
  onUpdate: (member: Member, changes: MemberChanges) => void;
}) {
  // Quien espera aprobación va primero.
  const ordered = [...members].sort(
    (left, right) =>
      Number(right.status === "PENDING") - Number(left.status === "PENDING"),
  );
  return (
    <AdminPanel
      icon={UsersRound}
      title="Miembros"
      subtitle="Aprueba el acceso y define rol y área. Las cuentas se crean en KronIAM."
      featured
    >
      {!ordered.length && <p className="admin-empty">Sin miembros.</p>}
      <ul className="admin-members">
        {ordered.map((member) => {
          const name = member.displayName || "Persona sin nombre";
          const update = (changes: Partial<MemberChanges>) =>
            onUpdate(member, {
              role: member.role,
              status: member.status,
              areaId: member.areaId,
              ...changes,
            });
          return (
            <li key={member.membershipId}>
              <div>
                <strong>{name}</strong>
                <span>
                  {[
                    member.email !== name && member.email,
                    STATUS_LABELS[member.status] || member.status,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <RoleSelect
                label={`Rol de ${name}`}
                value={member.role}
                disabled={disabled}
                onChange={(role) => update({ role })}
              />
              <AreaSelect
                label={`Área de ${name}`}
                value={member.areaId}
                areas={areas}
                disabled={disabled}
                onChange={(areaId) => update({ areaId })}
              />
              <Button
                type="button"
                variant={member.status === "PENDING" ? "primary" : "secondary"}
                aria-label={`${member.status === "ACTIVE" ? "Quitar acceso a" : "Dar acceso a"} ${name}`}
                disabled={disabled}
                onClick={() =>
                  update({
                    status: member.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
                  })
                }
              >
                {member.status === "ACTIVE" ? "Quitar acceso" : "Dar acceso"}
              </Button>
            </li>
          );
        })}
      </ul>
    </AdminPanel>
  );
}

const EMPTY_FORM = { externalSub: "", role: "USER", areaId: "" };

export function AddMemberPanel({
  people,
  directoryError,
  areas,
  disabled,
  onAdd,
}: {
  people: DirectoryPerson[];
  directoryError: string;
  areas: Area[];
  disabled: boolean;
  onAdd: (form: typeof EMPTY_FORM, onDone: () => void) => void;
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const candidates = people.filter((person) => !person.membershipId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onAdd(form, () => setForm(EMPTY_FORM));
  }

  return (
    <AdminPanel
      icon={UserPlus}
      title="Añadir desde KronIAM"
      subtitle="Da acceso a alguien de la organización antes de su primera entrada."
    >
      {directoryError ? (
        <p className="admin-empty" role="note">
          {directoryError} Mientras tanto, quien entre con KronIAM aparecerá en
          Miembros para que lo apruebes.
        </p>
      ) : (
        <form className="admin-form" onSubmit={submit}>
          <label>
            Persona
            <Select
              value={form.externalSub}
              onChange={(event) =>
                setForm({ ...form, externalSub: event.target.value })
              }
              required
            >
              <option value="">
                {candidates.length
                  ? "Selecciona una persona"
                  : "Todas las personas ya tienen acceso"}
              </option>
              {candidates.map((person) => (
                <option key={person.externalSub} value={person.externalSub}>
                  {[person.displayName, person.email]
                    .filter(Boolean)
                    .join(" - ")}
                </option>
              ))}
            </Select>
          </label>
          <div className="admin-two-cols">
            <label>
              Rol
              <RoleSelect
                value={form.role}
                disabled={disabled}
                onChange={(role) => setForm({ ...form, role })}
              />
            </label>
            <label>
              Área
              <AreaSelect
                value={form.areaId}
                areas={areas}
                disabled={disabled}
                onChange={(areaId) => setForm({ ...form, areaId })}
              />
            </label>
          </div>
          <div className="admin-form-actions">
            <button
              className="action-button-primary"
              type="submit"
              disabled={disabled || !form.externalSub}
            >
              <UserPlus size={15} /> Dar acceso
            </button>
          </div>
        </form>
      )}
    </AdminPanel>
  );
}
