/** Internal Code Mode coordinator. Each transformation runs in a fresh child. */
const PORT = 8090;
const configured = Number(Deno.env.get("CODE_SANDBOX_TIMEOUT_MS") ?? 5000);
const DEFAULT_TIMEOUT_MS = Number.isInteger(configured)
  ? Math.min(10000, Math.max(500, configured)) : 5000;
const MAX_BODY_BYTES = 262144;
const MAX_CODE_BYTES = 8192;
const MAX_OUTPUT_BYTES = 65536;
const SANDBOX_INTERNAL_TOKEN = (Deno.env.get("SANDBOX_INTERNAL_TOKEN") ?? "").trim();
// Leave room for the coordinator under the 256 MiB container limit.
const MAX_CONCURRENT = 1;
let activeExecutions = 0;

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

const FORBIDDEN_PATTERNS: RegExp[] = [
  /\bDeno\.(env|readFile|writeFile|run|Command|open|listen|connect)\b/,
  /\b(fetch|WebSocket|XMLHttpRequest)\s*\(/,
  /\bimport\s+.*from\s+['"]https?:\/\//,
  /\brequire\s*\(\s*['"](fs|child_process|net|http|https|vm)['"]\s*\)/,
  /\bprocess\.env\b/,
];

function reply(body: Record<string, unknown>, status = 200) {
  const headers = new Headers({"cache-control": "no-store"});
  if (status === 429) headers.set("retry-after", "1");
  return Response.json(body, {status, headers});
}

function failure(status: number, error_code: string, error: string, duration_ms = 0) {
  return reply({ok: false, error_code, error, duration_ms}, status);
}

class SizeLimit extends Error {}

async function readBounded(stream: ReadableStream<Uint8Array>, limit: number, signal?: AbortSignal) {
  const reader = stream.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, {once: true});
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return bytes.subarray(0, size);
      if (size + value.length > limit) {
        cancel();
        throw new SizeLimit();
      }
      bytes.set(value, size);
      size += value.length;
    }
  } finally {
    signal?.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

const childArgs = [
  "run",
  "--deny-read", "--deny-write", "--deny-net", "--deny-env",
  "--deny-run", "--deny-ffi", "--deny-sys",
  "--no-remote", "--no-npm", "--no-prompt", "--no-config", "--no-lock",
  "--no-code-cache", "--v8-flags=--max-old-space-size=128", "-",
];

async function runIsolatedScript(code: string, data: unknown, timeoutMs: number, signal: AbortSignal) {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const marker = "__CM_RESULT__";
  // No temporary files. Evidence is decoded as JSON inside the child.
  const harness = code + "\nconst __result__ = await transform(JSON.parse(" +
    JSON.stringify(JSON.stringify(data)) + "));\n" +
    'console.log("__CM_RESULT__" + JSON.stringify(__result__));\n';
  const child = new Deno.Command("/bin/deno", {
    args: childArgs, clearEnv: true, env: {DENO_DIR: "/tmp/child"}, stdin: "piped", stdout: "piped", stderr: "null",
  }).spawn();
  let timedOut = false;
  function stop() {
    try { child.kill("SIGKILL"); } catch { /* Already exited. */ }
  }
  const timer = setTimeout(() => { timedOut = true; stop(); }, timeoutMs);
  signal.addEventListener("abort", stop, {once: true});
  if (signal.aborted) stop();
  try {
    const [status, bytes] = await Promise.all([
      child.status, readBounded(child.stdout, MAX_OUTPUT_BYTES),
      new Blob([harness]).stream().pipeTo(child.stdin),
    ]);
    if (timedOut) return failure(422, "TIMEOUT", "Tiempo de ejecución agotado.", elapsed());
    if (!status.success) return failure(422, "SCRIPT_FAILED", "La transformación no se completó.", elapsed());
    const lines = new TextDecoder("utf-8", {fatal: true}).decode(bytes).trimEnd().split("\n");
    const result = lines.pop() ?? "";
    if (!result.startsWith(marker) || lines.some(line => line.startsWith(marker))) {
      return failure(422, "INVALID_RESULT", "Se esperaba un único resultado JSON.", elapsed());
    }
    const output = JSON.parse(result.slice(marker.length));
    return reply({ok: true, output, stdout: lines.join("\n").trim(), duration_ms: elapsed()});
  } catch (error) {
    if (timedOut) return failure(422, "TIMEOUT", "Tiempo de ejecución agotado.", elapsed());
    if (error instanceof SizeLimit) return failure(422, "OUTPUT_LIMIT", "La salida supera 64 KiB.", elapsed());
    return failure(422, "INVALID_RESULT", "La transformación no devolvió JSON válido.", elapsed());
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    stop();
    await child.status;
  }
}

async function execute(req: Request) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return failure(415, "CONTENT_TYPE", "Se requiere application/json.");
  }
  if (!req.body) return failure(400, "INVALID_INPUT", "Falta el cuerpo JSON.");
  if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) {
    return failure(413, "INPUT_LIMIT", "La solicitud supera 256 KiB.");
  }
  const timeout = AbortSignal.timeout(5000);
  let payload;
  try {
    const bytes = await readBounded(req.body, MAX_BODY_BYTES, timeout);
    if (timeout.aborted) return failure(408, "INPUT_TIMEOUT", "Tiempo de lectura agotado.");
    payload = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
  } catch (error) {
    if (error instanceof SizeLimit) return failure(413, "INPUT_LIMIT", "La solicitud supera 256 KiB.");
    return failure(400, "INVALID_INPUT", "JSON inválido.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
      Object.keys(payload).some(key => !["code", "data", "timeout_ms"].includes(key))) {
    return failure(400, "INVALID_INPUT", "Solicitud inválida.");
  }
  const {code, data = {}, timeout_ms = DEFAULT_TIMEOUT_MS} = payload;
  if (typeof code !== "string" || !code.trim() || new TextEncoder().encode(code).length > MAX_CODE_BYTES ||
      !data || typeof data !== "object" || Array.isArray(data) ||
      !Number.isInteger(timeout_ms) || timeout_ms < 500 || timeout_ms > 10000) {
    return failure(400, "INVALID_INPUT", "Código, datos o tiempo inválidos.");
  }
  if (FORBIDDEN_PATTERNS.some(pattern => pattern.test(code))) {
    return failure(403, "POLICY", "API bloqueada por política del sandbox.");
  }
  return await runIsolatedScript(code, data, Math.min(timeout_ms, DEFAULT_TIMEOUT_MS), req.signal);
}

// Never advertise readiness if the runtime or permission flags are incompatible.
const probe = await runIsolatedScript(
  "async function transform(){for(const name of ['read','write','net','env','run','ffi','sys']){if((await Deno.permissions.query({name})).state!=='denied')return false;}return true;}",
  {}, 5000, new AbortController().signal,
);
if (!probe.ok || (await probe.json()).output !== true) {
  throw new Error("No se pudo verificar el aislamiento de Code Mode.");
}

Deno.serve({ hostname: "0.0.0.0", port: PORT }, async (req: Request) => {
  const path = new URL(req.url).pathname;
  if (req.method === "GET" && path === "/health") {
    return reply({status: "ok", runtime: "deno-deny-all", busy: activeExecutions > 0});
  }
  if (req.method !== "POST" || path !== "/execute") return failure(404, "NOT_FOUND", "Ruta no encontrada.");
  if (SANDBOX_INTERNAL_TOKEN && !timingSafeEqual((req.headers.get("x-sandbox-token") ?? "").trim(), SANDBOX_INTERNAL_TOKEN)) {
    return failure(401, "UNAUTHORIZED", "Token interno inválido.");
  }
  if (activeExecutions >= MAX_CONCURRENT) return failure(429, "BUSY", "Sandbox ocupado.");
  activeExecutions++;
  try {
    return await execute(req);
  } catch {
    return failure(503, "UNAVAILABLE", "Sandbox no disponible.");
  } finally {
    activeExecutions--;
  }
});
