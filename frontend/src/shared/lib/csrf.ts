const CSRF_COOKIE = "csrftoken=";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS", "TRACE"]);

// Lee la cookie csrftoken (no es HttpOnly). El gateway compara este valor exacto
// con la cabecera X-CSRFToken; el csrf_token enmascarado del login no sirve ahí.
export function readCsrfToken(
  cookieSource: string = typeof document !== "undefined" ? document.cookie : "",
): string | null {
  const match = cookieSource
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(CSRF_COOKIE));
  if (!match) return null;
  try {
    return decodeURIComponent(match.slice(CSRF_COOKIE.length));
  } catch {
    return null;
  }
}

export function isUnsafeMethod(method: string | undefined) {
  return !SAFE_METHODS.has((method || "GET").toUpperCase());
}
