/**
 * Standard OIDC / OAuth 2.0 Authorization Code + PKCE (S256) client for KronIAM >= 0.3.0.dev1.
 * Keeps code_verifier, state, and nonce strictly in per-tab sessionStorage (never localStorage).
 */

export interface KronIamOidcConfig {
  issuer: string;
  clientId: string;
  redirectUri: string;
  postLogoutRedirectUri: string;
  scope?: string;
  resource?: string;
}

export interface KronIamDiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri?: string;
  userinfo_endpoint?: string;
  end_session_endpoint?: string;
  revocation_endpoint?: string;
}

export interface KronIamPkceState {
  verifier: string;
  state: string;
  nonce: string;
  createdAt: number;
}

export interface KronIamTokenResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
}

const PKCE_STORAGE_KEY = "krondocs.kroniam.pkce";
const PKCE_MAX_AGE_MS = 10 * 60 * 1000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function generateRandomUrlSafe(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export async function derivePkceS256Challenge(
  verifier: string,
): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return toBase64Url(new Uint8Array(digest));
}

export async function fetchOidcDiscovery(
  issuer: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KronIamDiscoveryDocument> {
  const base = issuer.replace(/\/+$/, "");
  const response = await fetchImpl(`${base}/.well-known/openid-configuration`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(
      `No se pudo obtener la configuración OIDC de KronIAM (HTTP ${response.status}).`,
    );
  }
  const doc = (await response.json()) as KronIamDiscoveryDocument;
  if (
    !doc.issuer ||
    !doc.authorization_endpoint ||
    !doc.token_endpoint ||
    doc.issuer !== base ||
    !doc.jwks_uri
  ) {
    throw new Error("Documento de descubrimiento OIDC de KronIAM no válido.");
  }
  return doc;
}

export async function buildAuthorizationRedirect(
  config: KronIamOidcConfig,
  discovery: KronIamDiscoveryDocument,
  storage: Storage = sessionStorage,
): Promise<{ url: string; pkce: KronIamPkceState }> {
  const verifier = generateRandomUrlSafe(48);
  const state = generateRandomUrlSafe(24);
  const nonce = generateRandomUrlSafe(24);
  const challenge = await derivePkceS256Challenge(verifier);

  const pkce: KronIamPkceState = {
    verifier,
    state,
    nonce,
    createdAt: Date.now(),
  };
  storage.setItem(PKCE_STORAGE_KEY, JSON.stringify(pkce));

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scope || "openid profile email",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  if (config.resource) {
    params.set("resource", config.resource);
  }

  return {
    url: `${discovery.authorization_endpoint}?${params.toString()}`,
    pkce,
  };
}

export function consumePkceCallback(
  searchParams: URLSearchParams,
  expectedIssuer: string,
  storage: Storage = sessionStorage,
): { code: string; verifier: string; nonce: string } {
  const raw = storage.getItem(PKCE_STORAGE_KEY);
  storage.removeItem(PKCE_STORAGE_KEY);

  const error = searchParams.get("error");
  const code = (searchParams.get("code") || "").trim();
  const state = (searchParams.get("state") || "").trim();
  const iss = searchParams.get("iss");

  if ((!code && !error) || !state) {
    throw new Error("Respuesta OAuth incompleta: falta code o state.");
  }
  if (
    !iss ||
    iss !== expectedIssuer ||
    searchParams.getAll("iss").length !== 1
  ) {
    throw new Error("El emisor (iss) del callback OAuth no coincide.");
  }
  if (!raw) {
    throw new Error("No existe un intento de inicio de sesión PKCE activo.");
  }

  const pkce = JSON.parse(raw) as KronIamPkceState;
  if (
    !pkce.verifier ||
    !pkce.state ||
    pkce.state !== state ||
    Date.now() - pkce.createdAt > PKCE_MAX_AGE_MS
  ) {
    throw new Error(
      "Estado PKCE inválido o expirado. Vuelve a iniciar sesión.",
    );
  }

  if (error) {
    const desc = searchParams.get("error_description") || error;
    throw new Error(`Autenticación rechazada por KronIAM: ${desc}`);
  }

  return { code, verifier: pkce.verifier, nonce: pkce.nonce };
}

export async function exchangeAuthorizationCode(
  config: KronIamOidcConfig,
  discovery: KronIamDiscoveryDocument,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KronIamTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    code,
    code_verifier: codeVerifier,
  });
  if (config.resource) {
    body.set("resource", config.resource);
  }

  const response = await fetchImpl(discovery.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: body.toString(),
  });
  if (!response.ok) {
    throw new Error(
      `No se pudo canjear el código de autorización (HTTP ${response.status}).`,
    );
  }
  const tokens = (await response.json()) as KronIamTokenResponse;
  if (!tokens.access_token) {
    throw new Error("KronIAM no devolvió un access_token válido.");
  }
  return tokens;
}

export function buildRpInitiatedLogoutUrl(
  discovery: KronIamDiscoveryDocument,
  postLogoutRedirectUri: string,
  clientId: string,
  idTokenHint?: string,
): string | null {
  if (!discovery.end_session_endpoint || !clientId.trim()) {
    return null;
  }
  const params = new URLSearchParams({
    client_id: clientId,
    post_logout_redirect_uri: postLogoutRedirectUri,
  });
  if (idTokenHint) {
    params.set("id_token_hint", idTokenHint);
  }
  return `${discovery.end_session_endpoint}?${params.toString()}`;
}

export function buildKronIamAccountUrl(issuer: string): string {
  return `${issuer.replace(/\/+$/, "")}/account/`;
}

export async function verifyIdToken(
  discovery: KronIamDiscoveryDocument,
  clientId: string,
  nonce: string,
  token?: string,
) {
  if (!token || !discovery.jwks_uri || !nonce)
    throw new Error("Respuesta OIDC incompleta.");
  const { jwtVerify, createRemoteJWKSet } = await import("jose");
  const { payload } = await jwtVerify(
    token,
    createRemoteJWKSet(new URL(discovery.jwks_uri)),
    {
      algorithms: ["RS256"],
      issuer: discovery.issuer,
      audience: clientId,
      requiredClaims: ["exp", "sub", "nonce", "organization"],
    },
  );
  if (
    payload.nonce !== nonce ||
    !payload.sub?.trim() ||
    typeof payload.organization !== "string" ||
    !payload.organization.trim() ||
    ((payload.azp !== undefined ||
      (Array.isArray(payload.aud) && payload.aud.length > 1)) &&
      payload.azp !== clientId)
  )
    throw new Error("Identidad OIDC inválida.");
  return payload;
}

export async function renewKronIam(
  issuer: string,
  clientId: string,
  refresh: string,
) {
  const doc = await fetchOidcDiscovery(issuer);
  const response = await fetch(doc.token_endpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: refresh,
    }),
  });
  if (!response.ok) throw new Error("Tu sesión caducó.");
  const tokens: KronIamTokenResponse = await response.json();
  if (!tokens.access_token || !tokens.refresh_token)
    throw new Error("Renovación incompleta.");
  return {
    access: tokens.access_token,
    refresh: tokens.refresh_token,
  };
}

/** Retira los tokens (si KronIAM responde) y devuelve la página que cierra su sesión. */
export async function endKronIamSession(
  issuer: string,
  clientId: string,
  postLogoutRedirectUri: string,
  refresh?: string,
): Promise<string | null> {
  const discovery = await fetchOidcDiscovery(issuer);
  if (refresh && discovery.revocation_endpoint) {
    await fetch(discovery.revocation_endpoint, {
      method: "POST",
      body: new URLSearchParams({
        client_id: clientId,
        token: refresh,
        token_type_hint: "refresh_token",
      }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }
  return buildRpInitiatedLogoutUrl(discovery, postLogoutRedirectUri, clientId);
}
