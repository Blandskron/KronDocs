import { normalizeAuthUser, userFromAccessToken } from "./auth.user.ts";
import type { AuthSession, AuthUser, CookieAuthSession } from "./types.ts";

export type AuthSessionMode = "bearer" | "cookie";

const SESSION_ID = /^[a-f0-9-]{36}$/;

function sessionIdOf(value: unknown) {
  return typeof value === "string" && SESSION_ID.test(value)
    ? value
    : crypto.randomUUID();
}

export function isCookieSession(
  auth: AuthSession | null | undefined,
): auth is CookieAuthSession {
  return auth?.mode === "cookie";
}

// Recupera la sesión guardada. Una sesión Bearer existente sigue valiendo en
// cualquier modo hasta cerrarla o que venza; una sesión cookie solo vale si la
// web sigue en modo cookie, porque sin el gateway sus cookies no llegan.
export function restoreAuthSession(
  saved: Partial<AuthSession> | null | undefined,
  mode: AuthSessionMode,
): AuthSession | null {
  if (!saved || typeof saved !== "object") return null;
  if (saved.mode === "cookie") {
    if (mode !== "cookie" || !saved.user) return null;
    return {
      mode: "cookie",
      sessionId: sessionIdOf(saved.sessionId),
      username: saved.username || saved.user.username || "",
      user: saved.user,
    };
  }
  if (!saved.access) return null;
  return {
    sessionId: sessionIdOf(saved.sessionId),
    access: saved.access,
    refresh: saved.refresh || "",
    username: saved.username || "",
    user: saved.user || userFromAccessToken(saved.access, saved.username),
  };
}

export function createCookieSession(
  payload: Parameters<typeof normalizeAuthUser>[0],
  fallbackUsername: string,
): CookieAuthSession {
  const user: AuthUser = normalizeAuthUser(payload, fallbackUsername);
  return {
    mode: "cookie",
    sessionId: crypto.randomUUID(),
    username: user.username,
    user,
  };
}
