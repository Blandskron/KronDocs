import type { AuthSession } from "./types.ts";

const SESSION_ID = /^[a-f0-9-]{36}$/;

// Una sesión sin renovación o sin perfil es de una versión anterior: se vuelve a entrar.
export function restoreAuthSession(
  saved: Partial<AuthSession> | null | undefined,
): AuthSession | null {
  if (!saved || typeof saved !== "object") return null;
  if (!saved.access || !saved.user?.id) return null;
  return {
    sessionId:
      typeof saved.sessionId === "string" && SESSION_ID.test(saved.sessionId)
        ? saved.sessionId
        : crypto.randomUUID(),
    access: saved.access,
    refresh: saved.refresh || "",
    user: saved.user,
  };
}
