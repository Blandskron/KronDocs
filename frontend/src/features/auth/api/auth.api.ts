import { env } from "@/app/config/env.ts";
import type { AuthUserPayload } from "@/entities/auth/model/types.ts";
import {
  buildAuthorizationRedirect,
  consumePkceCallback,
  endKronIamSession,
  exchangeAuthorizationCode,
  fetchOidcDiscovery,
  renewKronIam,
  verifyIdToken,
} from "@/features/auth/lib/kroniam-oidc.ts";
import { httpRequest } from "@/shared/api/httpClient.ts";

function oidcConfig() {
  if (!env.kroniamIssuer || !env.kroniamClientId) {
    throw new Error(
      "Falta la configuración de KronIAM. Avisa a quien administra KronDocs.",
    );
  }
  return {
    issuer: env.kroniamIssuer,
    clientId: env.kroniamClientId,
    redirectUri: `${window.location.origin}/auth/callback`,
    postLogoutRedirectUri: `${window.location.origin}/login`,
    resource: env.kroniamAudience,
  };
}

// WorkspaceControl decide el espacio, el rol y los permisos; KronIAM solo dice quién es.
export function currentUserRequest(accessToken: string) {
  return httpRequest<AuthUserPayload>(
    env.workspaceControlBaseUrl,
    "/api/workspace/me/",
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
}

export async function authorizationUrl() {
  const config = oidcConfig();
  const discovery = await fetchOidcDiscovery(config.issuer);
  return (await buildAuthorizationRedirect(config, discovery)).url;
}

export async function completeAuthorization(params: URLSearchParams) {
  const config = oidcConfig();
  const { code, verifier, nonce } = consumePkceCallback(params, config.issuer);
  const discovery = await fetchOidcDiscovery(config.issuer);
  const tokens = await exchangeAuthorizationCode(
    config,
    discovery,
    code,
    verifier,
  );
  await verifyIdToken(discovery, config.clientId, nonce, tokens.id_token);
  return { access: tokens.access_token, refresh: tokens.refresh_token || "" };
}

export function renewTokens(refresh: string) {
  const { issuer, clientId } = oidcConfig();
  return renewKronIam(issuer, clientId, refresh);
}

export function endSession(refresh?: string) {
  const { issuer, clientId, postLogoutRedirectUri } = oidcConfig();
  return endKronIamSession(issuer, clientId, postLogoutRedirectUri, refresh);
}
