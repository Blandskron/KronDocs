import assert from "node:assert/strict";
import test from "node:test";

import {
  buildAuthorizationRedirect,
  buildKronIamAccountUrl,
  buildRpInitiatedLogoutUrl,
  consumePkceCallback,
  derivePkceS256Challenge,
  verifyIdToken,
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
    "web",
    "id-tok-hint",
  );
  assert.ok(logoutUrl);
  assert.equal(new URL(logoutUrl).searchParams.get("client_id"), "web");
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

test("callbacks require issuer even on denial", () => {
  for (const result of [{ error: "access_denied" }, { code: "code" }]) {
    const storage = { getItem: () => null, removeItem: () => {} };
    assert.throws(
      () =>
        consumePkceCallback(
          new URLSearchParams({ ...result, state: "s" }),
          "https://iam.example.test",
          storage,
        ),
      /iss/,
    );
  }
});

test("ID Token requires a trusted RS256 signature, issuer, audience, expiry and nonce", async (t) => {
  const { generateKeyPair, exportJWK, SignJWT } = await import("jose");
  const { createServer } = await import("node:http");
  const key = await generateKeyPair("RS256");
  const jwk = await exportJWK(key.publicKey);
  const server = createServer((_, response) => {
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({ keys: [{ ...jwk, kid: "test", alg: "RS256" }] }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const doc = {
    issuer: "https://iam.example.test",
    jwks_uri: "http://127.0.0.1:" + server.address().port + "/keys",
  };
  const valid = {
    iss: doc.issuer,
    aud: "web",
    exp: Math.floor(Date.now() / 1000) + 60,
    nonce: "expected",
    organization: "A",
    sub: "person",
  };
  const token = (claims, signer = key.privateKey) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .sign(signer);
  const verify = async (value) =>
    verifyIdToken(doc, "web", "expected", await value);
  assert.equal((await verify(token(valid))).sub, "person");
  for (const override of [
    { iss: "other" },
    { aud: "other" },
    { exp: 1 },
    { exp: undefined },
    { nonce: "other" },
    { organization: undefined },
  ]) {
    await assert.rejects(verify(token({ ...valid, ...override })));
  }
  await assert.rejects(
    verify(token(valid, (await generateKeyPair("RS256")).privateKey)),
  );
});
