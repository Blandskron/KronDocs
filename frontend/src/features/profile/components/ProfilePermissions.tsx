import type { AuthUser } from "@/entities/auth/model/types.ts";
import { Badge } from "@/shared/ui/kds/Badge.tsx";
import { Card } from "@/shared/ui/kds/Card.tsx";

export function ProfilePermissions({ user }: { user: AuthUser }) {
  const membership = user?.tenantMemberships?.find(
    (item) => String(item.tenant_id) === String(user.activeTenantId),
  );
  const permissions = [
    ...new Set(
      (user?.permissions || []).filter((item) => typeof item === "string"),
    ),
  ].sort();
  return (
    <Card
      className="profile-permissions"
      aria-labelledby="profile-permissions-title"
    >
      <h2 id="profile-permissions-title">Permisos efectivos de la sesión</h2>
      <p>
        Quien administra tu empresa decide estos permisos en KronDocs. Cada
        servicio los comprueba en cada operación.
      </p>
      <dl>
        <dt>Empresa activa</dt>
        <dd>
          {membership?.tenant_name ||
            user?.activeTenantId ||
            "Sin empresa activa"}
        </dd>
        <dt>Rol</dt>
        <dd>{user?.activeTenantRole || "Sin rol asignado"}</dd>
        <dt>Grupos</dt>
        <dd>{membership?.groups?.join(", ") || "Sin grupos asignados"}</dd>
      </dl>
      {user?.isSuperuser && (
        <p>Administras la plataforma: tienes acceso a todas las empresas.</p>
      )}
      {permissions.length ? (
        <ul aria-label="Permisos efectivos">
          {permissions.map((permission) => (
            <li key={permission}>
              <Badge>
                {permission === "*" ? "Todos los permisos" : permission}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p>No hay permisos efectivos asignados en esta sesión.</p>
      )}
      <p>Los cambios se aplican al renovar la sesión.</p>
    </Card>
  );
}
