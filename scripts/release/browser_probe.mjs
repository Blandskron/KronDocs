// Real Chromium, built frontend, KronIAM and services: no mocks and no ports published on the host.
// The host starts a Playwright container inside the synthetic network. There, localhost ports forward
// to the services, so the browser uses the same addresses (and CORS rules) as a local installation.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ADMIN = "synthetic-release-admin@example.com";
const services = { 3000: "blandskron-frontend:8080", 8085: "kroniam:8000", 8002: "rag-document-chat-service:8000",
  8003: "rag-document-embedding-service:8000", 8004: "document-search-service:8000", 8005: "document-access-service:8000",
  8006: "document-library-service:8000", 8007: "document-transfer-service:8000", 8008: "conversation-service:8000",
  8015: "profile-service:8000", 8016: "document-export-service:8000", 8017: "google-drive-import-service:8000",
  8020: "workspace-control-service:8000" };

function startContainer() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  if (!process.env.VERIFICATION_ENV_FILE) throw Error("Use a private synthetic verification environment");
  process.loadEnvFile(process.env.VERIFICATION_ENV_FILE);
  if (process.env.INITIAL_ADMIN_EMAIL !== ADMIN) throw Error("Synthetic administrator required");
  // The same browser image and library version as the frontend job.
  const image = fs.readFileSync(path.join(root, ".github/workflows/ci-fast.yml"), "utf8").match(/mcr\.microsoft\.com\/playwright:\S+/)[0];
  const lock = JSON.parse(fs.readFileSync(path.join(root, "frontend/package-lock.json"), "utf8"));
  const version = lock.packages["node_modules/@playwright/test"].version;
  const result = spawnSync("docker", ["run", "--rm", "--init", "--ipc=host", "--network", "bd-final-check_default",
    "--volume", `${path.join(root, "scripts/release")}:/probe:ro`, "--workdir", "/tmp",
    "-e", "INITIAL_ADMIN_PASSWORD", "-e", "BROWSER_PROBE=bd-final-check", image, "sh", "-c",
    `npm install --silent --no-audit --no-fund @playwright/test@${version} && node /probe/browser_probe.mjs`],
  { stdio: "inherit", shell: false });
  process.exitCode = result.status ?? 1;
}

async function drive() {
  for (const [port, target] of Object.entries(services)) {
    const [host, remote] = target.split(":");
    net.createServer(socket => {
      const upstream = net.connect(Number(remote), host);
      socket.pipe(upstream).pipe(socket);
      for (const side of [socket, upstream]) side.on("error", () => { socket.destroy(); upstream.destroy(); });
    }).listen(Number(port), "127.0.0.1").unref();
  }
  const { chromium } = createRequire("/tmp/probe.js")("@playwright/test");
  const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP localhost 127.0.0.1"] });
  const problems = [];
  try {
    const page = await browser.newPage({ locale: "es-CL" });
    page.on("console", message => { if (message.type() === "error") problems.push(message.text()); });
    page.on("pageerror", error => problems.push(String(error)));
    const signIn = async () => {
      await page.getByRole("button", { name: "Continuar con KronIAM" }).click();
      await page.waitForURL(url => url.port === "8085");
      await page.locator('input[name="email"]').fill(ADMIN);
      await page.locator('input[name="password"]').fill(process.env.INITIAL_ADMIN_PASSWORD);
      await page.locator('input[name="password"]').press("Enter");
      const allow = page.locator('button[name="decision"][value="allow"]');
      const account = page.locator(".sidebar-account");
      await allow.or(account).first().waitFor({ timeout: 60000 });
      if (await allow.isVisible()) await allow.click();
      await account.waitFor({ timeout: 60000 });
    };
    await page.goto("http://localhost:3000", { timeout: 60000 });
    await signIn();
    if (new URL(page.url()).search.includes("code=")) throw Error("The authorization code stayed in the address");
    console.log("Passed: sign-in through KronIAM with the first administrator");

    // An expired access token: the web renews it with KronIAM and keeps the session.
    const before = await page.evaluate(() => {
      const session = JSON.parse(localStorage.getItem("blandskron.auth"));
      localStorage.setItem("blandskron.auth", JSON.stringify({ ...session, access: "expired-synthetic-token" }));
      return session.access;
    });
    problems.length = 0;
    await page.goto("http://localhost:3000/admin");
    await page.getByRole("heading", { name: "Miembros" }).waitFor({ timeout: 60000 });
    await page.locator(".admin-members li").filter({ hasText: ADMIN }).waitFor({ timeout: 60000 });
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem("blandskron.auth")).access);
    if (after === before || after === "expired-synthetic-token") throw Error("The access token was not renewed");
    console.log("Passed: token renewal and administration with real members");

    await page.locator(".sidebar-account").click();
    await page.getByRole("menuitem", { name: "Cerrar sesión" }).click();
    await page.waitForURL("http://localhost:3000/login", { timeout: 60000 });
    if (await page.evaluate(() => localStorage.getItem("blandskron.auth"))) throw Error("The session survived sign-out");
    const cors = problems.filter(text => /CORS|Content Security Policy/i.test(text));
    if (cors.length) throw Error(`The browser blocked requests: ${cors.join(" | ")}`);
    console.log("Passed: sign-out in KronDocs and KronIAM");
  } catch (error) {
    console.error(problems.join("\n"));
    throw error;
  } finally {
    await browser.close();
  }
}

if (process.env.BROWSER_PROBE === "bd-final-check") await drive();
else startContainer();
