// Omit progress: the server retains the last accepted stage, including concurrent advances.
// An existing personal journal can record failure after document access was revoked.
// The reason is bounded by code points: an unbounded message could exceed the
// 16384-byte metadata limit and lose the FAILED record, and slicing UTF-16 units
// could leave a lone surrogate that the server rejects as invalid Unicode.
export const FAILURE_REASON_MAX_CHARS = 500;

export function transferFailureUpdate(
  error: { name?: string; message?: string },
  metadata: Record<string, unknown> = {},
) {
  const reason = Array.from(
    error?.message || String(error ?? "Error desconocido"),
  );
  return {
    status: "FAILED",
    metadata: {
      ...metadata,
      error:
        reason.length > FAILURE_REASON_MAX_CHARS
          ? `${reason.slice(0, FAILURE_REASON_MAX_CHARS - 1).join("")}…`
          : reason.join(""),
    },
  };
}
