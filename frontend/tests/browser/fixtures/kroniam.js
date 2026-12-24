import { createSign, generateKeyPairSync } from "node:crypto";

const CLIENT_ID = "synthetic-web";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const issuerFrom = (url) => `${new URL(url).origin}/test-iam`;

function idToken(issuer, nonce) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: "RS256", kid: "synthetic" })}.${part({ iss: issuer, aud: CLIENT_ID, sub: "synthetic-person", organization: "synthetic-organization", nonce, iat: now, exp: now + 300 })}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
}

// Un KronIAM simulado en el mismo origen: descubrimiento, autorización, tokens y cierre.
// `issue(grant)` decide los tokens de cada canje; `null` los rechaza.
export async function mockKronIam(page, issue) {
  const requests = [];
  let nonce = "";
  await page.addInitScript((clientId) => {
    let config = window.__BLANDSKRON_CONFIG__ || {};
    Object.defineProperty(window, "__BLANDSKRON_CONFIG__", {
      configurable: true,
      get: () => ({ ...config, VITE_KRONIAM_ISSUER: `${location.origin}/test-iam`, VITE_KRONIAM_CLIENT_ID: clientId }),
      set: (value) => { config = value; },
    });
  }, CLIENT_ID);
  await page.route("**/test-iam/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const issuer = issuerFrom(request.url());
    const path = url.pathname.slice("/test-iam".length);
    requests.push(path);
    if (path === "/.well-known/openid-configuration")
      return route.fulfill({ json: {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        revocation_endpoint: `${issuer}/oauth/revoke`,
        end_session_endpoint: `${issuer}/oauth/logout`,
        jwks_uri: `${issuer}/jwks`,
      } });
    if (path === "/jwks")
      return route.fulfill({ json: { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "synthetic", alg: "RS256", use: "sig" }] } });
    if (path === "/oauth/authorize") {
      nonce = url.searchParams.get("nonce");
      const callback = new URL(url.searchParams.get("redirect_uri"));
      callback.search = new URLSearchParams({ code: "synthetic-code", state: url.searchParams.get("state"), iss: issuer });
      return route.fulfill({ status: 302, headers: { location: callback.href } });
    }
    if (path === "/oauth/token") {
      const grant = new URLSearchParams(request.postData()).get("grant_type");
      const tokens = await issue(grant);
      if (!tokens) return route.fulfill({ status: 400, json: { error: "invalid_grant" } });
      return route.fulfill({ json: {
        access_token: tokens.access,
        refresh_token: tokens.refresh || "next-refresh",
        id_token: grant === "authorization_code" ? idToken(issuer, nonce) : undefined,
      } });
    }
    if (path === "/oauth/logout")
      return route.fulfill({ status: 302, headers: { location: url.searchParams.get("post_logout_redirect_uri") } });
    return route.fulfill({ json: {} });
  });
  return requests;
}
