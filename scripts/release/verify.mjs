// Cross-platform synthetic PostgreSQL/service checks. Never use with a personal project.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const verificationEnvFile = process.env.VERIFICATION_ENV_FILE || ".env.example";
process.loadEnvFile(verificationEnvFile);

const prefix = ["compose", "--env-file", verificationEnvFile, "-p", "bd-final-check", "-f", "docker/docker-compose.yml", "-f", "docker/compose/verification.yml"];
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bd-verification-"));
const destination = ".release-reports/VERIFICATION.json";
const demoOnly = process.argv.includes("--demo-only");
const relationsOnly = process.argv.includes("--relations-only");
const skipRelations = process.argv.includes("--skip-relations");
const report = demoOnly || relationsOnly ? JSON.parse(fs.readFileSync(destination, "utf8")) : { cards: ["PLAT-001", "DEMO-001"], started_utc: new Date().toISOString(),
  source_commit: spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim(), steps: [] };
if (demoOnly) {
  const start = report.steps.findIndex(step => step.label === "end-to-end synthetic demo");
  const baseline = start < 0 ? report.steps : report.steps.slice(0, start);
  if (baseline.some(step => step.exit_code !== 0)) throw Error("Resolve earlier checks first");
  report.previous_demo_attempts = [...(report.previous_demo_attempts || []), ...(start < 0 ? [] : report.steps.slice(start))];
  report.steps = baseline;
}
async function check(label, args, compose = true, program = "docker") {
  const start = Date.now(), log = path.join(folder, `${report.steps.length}.log`);
  const output = fs.openSync(log, "w");
  console.log(`Checking ${label}`);
  const child = spawn(program, [...(compose ? prefix : []), ...args], { stdio: ["ignore", output, output], shell: false });
  const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
  fs.closeSync(output);
  report.steps.push({ label, exit_code: code, seconds: Math.round((Date.now()-start)/1000) });
  if (label === "end-to-end synthetic demo" && code === 0) {
    for (const line of fs.readFileSync(log, "utf8").split(/\r?\n/)) {
      if (!line.startsWith("{")) continue;
      try { const data = JSON.parse(line); if (data.card === "DEMO-001") report.steps.at(-1).details = data; } catch { /* progress only */ }
    }
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, JSON.stringify(report, null, 2) + "\n");
  if (code !== 0) throw Error(`${label} failed; private log ${log}\n${fs.readFileSync(log, "utf8").slice(-6000)}`);
  console.log(`Passed ${label} (${report.steps.at(-1).seconds}s)`);
}
const sql = (db, script) => ["run", "--rm", "--no-deps", "database-schema", "psql", "-h", "postgres", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-f", `/schema/${script}`];
if (!demoOnly && !relationsOnly) {
await check("Compose", ["config", "--quiet"]);
await check("storage initializes empty directory and preserves inaccessible existing files", ["run", "--rm", "--network", "none",
  "--label", "blandskron.synthetic=bd-final-check", "--entrypoint", "sh", "-e", "DOCUMENT_UID=10004", "-e", "DOCUMENT_GID=10004",
  "--volume", `${path.resolve("docker/scripts/prepare_documents.sh")}:/prepare_documents.sh:ro`, "bd-final-check-postgres", "-c",
  'mkdir /documents && if DOCUMENT_UID=00 sh /prepare_documents.sh; then exit 1; fi && sh /prepare_documents.sh && test "$(stat -c %u /documents)" = 10004 && chown 0:0 /documents && chmod 700 /documents && printf synthetic >/documents/sentinel && if sh /prepare_documents.sh; then exit 1; fi && test "$(stat -c %u /documents)" = 0 && test "$(cat /documents/sentinel)" = synthetic'], false);
for (const service of ["rag-document-embedding-service", "rag-document-chat-service"]) {
  await check(`${service} executes the bundled E5 model offline`, ["run", "--rm", "--network", "none",
    "--entrypoint", "python", `bd-final-check-${service}`, "-c",
    "import math; from app.infrastructure.ai.embedding_provider_local import LocalEmbeddingProvider; vector = LocalEmbeddingProvider().embed_text('documento sintético'); assert len(vector) == 384 and math.isclose(math.hypot(*vector), 1, abs_tol=1e-5)"], false);
}
await check("tenant preflight with active constraints", sql("documents_db", "tests/tenant_preflight.sql"));
await check("tenant integrations permissions and isolation", sql("documents_db", "tests/tenant_integrations_permissions.sql"));
await check("HNSW, FTS content_tsv and filename trigram indexes", sql("documents_db", "tests/hnsw_and_fts_indexes.sql"));
await check("Knowledge Studio schema integrity and STALE trigger", sql("documents_db", "tests/studio_schema_integrity.sql"));
await check("KronIAM people and tenant links", sql("documents_db", "tests/workspace_principals.sql"));
await check("tenant memberships linked to KronIAM people", sql("documents_db", "tests/tenant_principal_links.sql"));
for (const script of ["workspace-control/verify_role.sql", "conversation/verify_role.sql", "rag-chat/verify_role.sql", "embedding/verify_role.sql",
  "search/verify_role.sql", "access/verify_role.sql", "library/verify_role.sql", "transfer/verify_role.sql", "profile/verify_role.sql", "export/verify_role.sql", "drive/verify_role.sql"]) {
  await check(script, sql("documents_db", script));
}
for (const service of ["workspace-control-tests", "conversation-tests", "rag-chat-tests", "embedding-tests", "search-tests", "access-tests", "library-tests", "transfer-tests", "profile-tests", "export-tests", "drive-tests"]) {
  await check(service, ["run", "--build", "--rm", "--no-deps", service]);
  await check(`${service} Ruff`, ["run", "--rm", "--no-deps", service, "ruff", "check", "--no-cache", "app", "tests"]);
}
}
if (!demoOnly && !skipRelations) {
for (const [kind, script] of [["assignments", "test_tenant_assignments.py"], ["relations", "test_tenant_area_relations.py"], ["hierarchy", "test_tenant_hierarchy.py"]]) {
  const db = `plat_${kind}_release`;
  const admin = (query) => ["exec", "-T", "postgres", "psql", "-U", "postgres", "-d", "documents_db", "-v", "ON_ERROR_STOP=1", "-c", query];
  await check(`create ${db}`, admin(`CREATE DATABASE ${db}`));
  try {
    await check(`${db} bootstrap`, sql(db, "run_all.sql"));
    await check(`${db} regressions`, ["run", "--rm", "--no-deps", "-e", `PLAT_TEST_DATABASE=${db}`, "-e", `PLAT_TEST_ADMIN_PASSWORD=${process.env.POSTGRES_PASSWORD}`, "workspace-control-tests", "python", `/database-scripts/tests/${script}`]);
    if (kind === "relations") {
      await check(`${db} embedding role`, ["run", "--rm", "--no-deps", "-e", "EMBEDDING_DB_PASSWORD=blandskron-local-embedding", "database-schema", "psql", "-h", "postgres", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-f", "/schema/embedding/provision_role.sql"]);
      await check(`${db} embedding races`, ["run", "--rm", "--no-deps", "--volume", `${process.cwd()}/scripts/database/tests:/relation-checks:ro`, "-e", "PYTHONPATH=/app", "-e", `PLAT_TEST_DATABASE=${db}`, "-e", `PLAT_TEST_ADMIN_PASSWORD=${process.env.POSTGRES_PASSWORD}`, "-e", "PLAT_TEST_CONTROL_PASSWORD=blandskron-local-workspace-control", "embedding-tests", "python", "/relation-checks/test_embedding_area_relations.py"]);
    }
  } finally { await check(`drop ${db}`, admin(`DROP DATABASE ${db} WITH (FORCE)`)); }
}
}
if (!relationsOnly) {
  await check("synthetic people in KronIAM", ["exec", "-T", "-e", "RELEASE_VERIFICATION=bd-final-check", "kroniam", "sh", "-c", "kroniam shell < /verification/kroniam_people.py"]);
  await check("end-to-end synthetic demo", ["run", "--rm", "--no-deps", "export-tests", "python", "/verification/demo_flow.py"]);
  await check("lost upload response cleanup", ["run", "--rm", "--no-deps", "-e", "DEMO_LOST_UPLOAD_RESPONSE=1", "export-tests", "python", "/verification/demo_flow.py"]);
  const probe = `bd-final-check-persistence-${Date.now()}`;
  await check("start private persistence probe", ["run", "-d", "--no-deps", "--name", probe, "export-tests", "sleep", "1800"]);
  try {
    await check("administrator sign-in and upload", ["exec", probe, "python", "/verification/persistence_probe.py", "prepare"], false);
    await check("stop dedicated stack preserving volumes", ["stop"]);
    await check("restart with bootstrap and existing volumes", ["up", "-d", "--wait", "blandskron-frontend"]);
    await check("administrator, client and document preserved after restart", ["exec", probe, "python", "/verification/persistence_probe.py", "verify"], false);
    await check("second idempotent startup", ["up", "-d", "--wait", "blandskron-frontend"]);
    await check("no duplicated people, tenants or documents", ["exec", probe, "python", "/verification/persistence_probe.py", "verify"], false);
  } finally {
    // Recover only fixtures in this probe, even if a restart/check failed.
    try { await check("remove persistence fixtures", ["exec", probe, "python", "/verification/persistence_probe.py", "cleanup"], false); }
    finally { await check("remove private probe container", ["rm", "-f", probe], false); }
  }
  await check("real browser with KronIAM", ["scripts/release/browser_probe.mjs"], false, process.execPath);
  await check("synthetic postflight: zero fixtures", sql("documents_db", "tests/release_cleanup.sql"));
}
report.finished_utc = new Date().toISOString();
fs.writeFileSync(destination, JSON.stringify(report, null, 2) + "\n");
console.log(`Completed ${report.steps.length} checks. Evidence: ${destination}`);
