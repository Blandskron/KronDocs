import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

import { restoreAuthSession } from "../src/entities/auth/model/auth.session.ts";
import { createAuthorizedClient } from "../src/shared/api/httpClient.ts";
import { createSessionClient } from "../src/shared/api/session-client.ts";
import { streamAgentRunEvents } from "../src/features/agents/api/agents.stream.ts";

const SESSION_ID = "11111111-2222-3333-4444-555555555555";
const user = { id: 7, username: "demo", activeTenantId: "t1" };
const json = (status, body = { ok: true }) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function withGlobals(values, run) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, globalThis[key]]),
  );
  Object.assign(globalThis, values);
  return Promise.resolve()
    .then(run)
    .finally(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete globalThis[key];
        else globalThis[key] = value;
      }
    });
}

function recordingFetch(responses) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init, headers: new Headers(init.headers) });
    return responses.shift() ?? json(200);
  };
  return { calls, fetch };
}

test("restoreAuthSession keeps Bearer sessions and drops cookie ones outside cookie mode", () => {
  const bearer = {
    sessionId: SESSION_ID,
    access: "a.b.c",
    refresh: "r",
    username: "demo",
    user,
  };
  assert.equal(restoreAuthSession(bearer, "bearer").access, "a.b.c");
  // Una sesión Bearer existente sigue viva cuando la web pasa a modo cookie.
  assert.equal(restoreAuthSession(bearer, "cookie").access, "a.b.c");

  const cookie = {
    mode: "cookie",
    sessionId: SESSION_ID,
    username: "demo",
    user,
  };
  const restored = restoreAuthSession(cookie, "cookie");
  assert.equal(restored.mode, "cookie");
  assert.equal(restored.sessionId, SESSION_ID);
  assert.equal("access" in restored, false);
  assert.equal("refresh" in restored, false);
  assert.equal(restoreAuthSession(cookie, "bearer"), null);
  assert.equal(
    restoreAuthSession({ mode: "cookie", sessionId: SESSION_ID }, "cookie"),
    null,
  );
  assert.equal(restoreAuthSession(null, "cookie"), null);
});

test("cookie client sends no Authorization, uses credentials and X-CSRFToken only on writes", async () => {
  const { calls, fetch } = recordingFetch([]);
  await withGlobals(
    {
      fetch,
      document: {
        cookie: "theme=dark; csrftoken=Abc123Abc123Abc123Abc123Abc12345",
      },
    },
    async () => {
      const client = createAuthorizedClient({
        baseUrl: "/gateway/library",
        getAccessToken: () => undefined,
        isCookieSession: () => true,
      });
      await client("/api/v1/documents/");
      await client("/api/v1/documents/", { method: "POST", body: "{}" });
      await client("/api/v1/documents/1/", { method: "delete" });
    },
  );
  assert.equal(calls.length, 3);
  assert.equal(calls[0].url, "/gateway/library/api/v1/documents/");
  for (const call of calls) {
    assert.equal(call.headers.has("Authorization"), false);
    assert.equal(call.init.credentials, "same-origin");
  }
  assert.equal(calls[0].headers.has("X-CSRFToken"), false);
  assert.equal(
    calls[1].headers.get("X-CSRFToken"),
    "Abc123Abc123Abc123Abc123Abc12345",
  );
  assert.equal(
    calls[2].headers.get("X-CSRFToken"),
    "Abc123Abc123Abc123Abc123Abc12345",
  );
});

test("cookie client renews once on 401 and retries without a Bearer header", async () => {
  const { calls, fetch } = recordingFetch([json(401), json(200, { id: 1 })]);
  let refreshes = 0;
  const result = await withGlobals(
    {
      fetch,
      document: { cookie: "csrftoken=Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz" },
    },
    () =>
      createAuthorizedClient({
        baseUrl: "/gateway/conversation",
        getAccessToken: () => undefined,
        refreshAccessToken: async () => {
          refreshes++;
          return "cookie-session-refreshed";
        },
        isCookieSession: () => true,
      })("/api/v1/conversations/", { method: "PATCH", body: "{}" }),
  );
  assert.deepEqual(result, { id: 1 });
  assert.equal(refreshes, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].headers.has("Authorization"), false);
  assert.equal(
    calls[1].headers.get("X-CSRFToken"),
    "Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz9Zz",
  );
  assert.equal(calls[1].init.credentials, "same-origin");
});

test("Bearer client behaviour does not change", async () => {
  const { calls, fetch } = recordingFetch([json(401), json(200)]);
  await withGlobals(
    {
      fetch,
      document: { cookie: "csrftoken=Abc123Abc123Abc123Abc123Abc12345" },
    },
    () =>
      createAuthorizedClient({
        baseUrl: "http://localhost:8006",
        getAccessToken: () => "old-access",
        refreshAccessToken: async () => "new-access",
      })("/api/v1/documents/", { method: "POST", body: "{}" }),
  );
  assert.equal(calls[0].headers.get("Authorization"), "Bearer old-access");
  assert.equal(calls[1].headers.get("Authorization"), "Bearer new-access");
  assert.equal(calls[0].headers.has("X-CSRFToken"), false);
  assert.equal(calls[0].init.credentials, undefined);
});

test("session client picks cookie mode from the session snapshot", async () => {
  const { calls, fetch } = recordingFetch([]);
  const session = {
    key: "k1",
    auth: { mode: "cookie" },
    refreshAccessToken: async () => null,
    logout: () => {},
  };
  await withGlobals({ fetch, document: { cookie: "" } }, () =>
    createSessionClient(
      "/gateway/profile",
      "k1",
      () => session,
    )("/api/v1/profile/me/"),
  );
  assert.equal(calls[0].headers.has("Authorization"), false);
  assert.equal(calls[0].init.credentials, "same-origin");
});

test("agent stream without token goes through the session cookie", async () => {
  const { calls, fetch } = recordingFetch([new Response("", { status: 200 })]);
  await streamAgentRunEvents({
    baseUrl: "/gateway/agents",
    runId: "run-1",
    fetchImpl: fetch,
    onEvent: () => {},
  });
  assert.equal(calls[0].url, "/gateway/agents/api/v1/agents/runs/run-1/stream");
  assert.equal(calls[0].headers.has("Authorization"), false);
  assert.equal(calls[0].init.credentials, "same-origin");
});

async function loadEnv(config) {
  const origWindow = globalThis.window;
  globalThis.window = { __BLANDSKRON_CONFIG__: config };
  const server = await createServer({
    configFile: false,
    resolve: { alias: { "@": new URL("../src", import.meta.url).pathname } },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
  try {
    return (await server.ssrLoadModule("/src/app/config/env.ts")).env;
  } finally {
    await server.close();
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;
  }
}

test("cookie mode routes every service through the same-origin gateway", async () => {
  const direct = {
    VITE_AUTH_BASE_URL: "http://localhost:8001",
    VITE_DOCUMENT_LIBRARY_BASE_URL: "http://localhost:8006",
  };
  const cookieEnv = await loadEnv({
    ...direct,
    VITE_AUTH_SESSION_MODE: "Cookie",
  });
  assert.equal(cookieEnv.authSessionMode, "cookie");
  assert.equal(cookieEnv.authBaseUrl, "/gateway/auth");
  assert.equal(cookieEnv.ragChatBaseUrl, "/gateway/rag-chat");
  assert.equal(cookieEnv.ragDocumentBaseUrl, "/gateway/rag-documents");
  assert.equal(cookieEnv.documentSearchBaseUrl, "/gateway/search");
  assert.equal(cookieEnv.documentAccessBaseUrl, "/gateway/access");
  assert.equal(cookieEnv.documentLibraryBaseUrl, "/gateway/library");
  assert.equal(cookieEnv.documentTransferBaseUrl, "/gateway/transfer");
  assert.equal(cookieEnv.documentExportBaseUrl, "/gateway/export");
  assert.equal(cookieEnv.googleDriveImportBaseUrl, "/gateway/drive-import");
  assert.equal(cookieEnv.conversationBaseUrl, "/gateway/conversation");
  assert.equal(cookieEnv.profileBaseUrl, "/gateway/profile");
  assert.equal(cookieEnv.knowledgeStudioBaseUrl, "/gateway/studio");
  assert.equal(cookieEnv.agentOrchestratorBaseUrl, "/gateway/agents");

  const bearerEnv = await loadEnv(direct);
  assert.equal(bearerEnv.authSessionMode, "bearer");
  assert.equal(bearerEnv.authBaseUrl, "http://localhost:8001");
  assert.equal(bearerEnv.documentLibraryBaseUrl, "http://localhost:8006");
});
