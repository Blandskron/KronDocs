import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAuthorizationRedirect,
  buildKronIamAccountUrl,
  buildRpInitiatedLogoutUrl,
  consumePkceCallback,
  derivePkceS256Challenge,
} from "../src/features/auth/lib/kroniam-oidc.ts";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() {
      return map.size;
    },
  };
}

test("PKCE S256 challenge matches RFC 7636 test vector", async () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const challenge = await derivePkceS256Challenge(verifier);
  assert.equal(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("buildAuthorizationRedirect and consumePkceCallback enforce state, iss, and single use", async () => {
  const storage = createMemoryStorage();
  const discovery = {
    issuer: "http://localhost:8085",
    authorization_endpoint: "http://localhost:8085/oauth/authorize",
    token_endpoint: "http://localhost:8085/oauth/token",
    end_session_endpoint: "http://localhost:8085/oauth/logout",
  };
  const config = {
    issuer: "http://localhost:8085",
    clientId: "krondocs-web-client",
    redirectUri: "http://localhost:3000/auth/callback",
    postLogoutRedirectUri: "http://localhost:3000/login",
    resource: "http://localhost:3000",
  };

  const { url, pkce } = await buildAuthorizationRedirect(
    config,
    discovery,
    storage,
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, "http://localhost:8085");
  assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
  assert.equal(parsed.searchParams.get("state"), pkce.state);
  assert.equal(parsed.searchParams.get("resource"), "http://localhost:3000");

  const callbackParams = new URLSearchParams({
    code: "auth-code-123",
    state: pkce.state,
    iss: "http://localhost:8085",
  });
  const consumed = consumePkceCallback(
    callbackParams,
    "http://localhost:8085",
    storage,
  );
  assert.equal(consumed.code, "auth-code-123");
  assert.equal(consumed.verifier, pkce.verifier);

  // Reusing callback must fail because PKCE state was consumed.
  assert.throws(() =>
    consumePkceCallback(callbackParams, "http://localhost:8085", storage),
  );
});

test("RP-Initiated Logout and KronIAM /account/ URL helpers format cleanly", () => {
  const logoutUrl = buildRpInitiatedLogoutUrl(
    {
      issuer: "http://localhost:8085",
      authorization_endpoint: "http://localhost:8085/oauth/authorize",
      token_endpoint: "http://localhost:8085/oauth/token",
      end_session_endpoint: "http://localhost:8085/oauth/logout",
    },
    "http://localhost:3000/login",
    "id-tok-hint",
  );
  assert.ok(logoutUrl);
  const parsed = new URL(logoutUrl);
  assert.equal(
    parsed.searchParams.get("post_logout_redirect_uri"),
    "http://localhost:3000/login",
  );
  assert.equal(parsed.searchParams.get("id_token_hint"), "id-tok-hint");
  assert.equal(
    buildKronIamAccountUrl("http://localhost:8085/"),
    "http://localhost:8085/account/",
  );
});
