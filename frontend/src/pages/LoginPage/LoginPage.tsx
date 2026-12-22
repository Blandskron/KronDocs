import { env } from "@/app/config/env.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import {
  setupStatusRequest,
  type SetupStatusPayload,
} from "@/features/auth/api/auth.api.ts";
import {
  buildAuthorizationRedirect,
  consumePkceCallback,
  exchangeAuthorizationCode,
  fetchOidcDiscovery,
} from "@/features/auth/lib/kroniam-oidc.ts";
import { LoginForm } from "@/features/auth/ui/LoginForm.tsx";
import { GoogleLogin } from "@/features/auth/ui/GoogleLogin.tsx";
import { PasswordRecovery } from "@/features/auth/ui/PasswordRecovery.tsx";
import { Brand } from "@/shared/components/Brand/Brand.tsx";
import { Button } from "@/shared/components/Button/Button.tsx";
import { saveAuthSession } from "@/entities/auth/model/auth.storage.ts";
import { normalizeAuthUser } from "@/entities/auth/model/auth.user.ts";
import { FileText, Layers3, Search } from "lucide-react";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";

type AuthScreenMode = "login" | "register" | "reset";

export function LoginPage() {
  const { login, register, loginWithGoogle, loginError, isAuthenticating } =
    useAuthContext();
  const [resetLink, setResetLink] = useState(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    return params.has("uid") && params.has("token") ? params : null;
  });
  const [selection, setMode] = useState<AuthScreenMode | null>(
    resetLink ? "reset" : null,
  );
  useEffect(() => {
    if (resetLink)
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
    if (selection !== "reset") setResetLink(null);
  }, [resetLink, selection]);
  const [attempt, setAttempt] = useState(0);
  const [setupFailed, setSetupFailed] = useState(false);
  const [setupStatus, setSetupStatus] = useState<SetupStatusPayload | null>(
    null,
  );
  const mode = selection ?? (setupStatus?.needs_setup ? "register" : "login");
  const [regEmail, setRegEmail] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("Espacio principal");

  const isKronIam = env.authProvider === "kroniam";
  const [oidcBusy, setOidcBusy] = useState(false);
  const [oidcError, setOidcError] = useState<string | null>(null);

  useEffect(() => {
    if (isKronIam) return;
    let active = true;
    setupStatusRequest()
      .then((data) => {
        if (!active) return;
        setSetupStatus(data);
      })
      .catch(() => {
        if (active) setSetupFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt, isKronIam]);

  useEffect(() => {
    if (!isKronIam || window.location.pathname !== "/auth/callback") return;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    window.history.replaceState(window.history.state, "", "/login");
    setOidcBusy(true);
    setOidcError(null);

    (async () => {
      try {
        if (!env.kroniamIssuer || !env.kroniamClientId) {
          throw new Error(
            "Configura VITE_KRONIAM_ISSUER y VITE_KRONIAM_CLIENT_ID.",
          );
        }
        const { code, verifier } = consumePkceCallback(
          params,
          env.kroniamIssuer,
        );
        const discovery = await fetchOidcDiscovery(env.kroniamIssuer);
        const tokens = await exchangeAuthorizationCode(
          {
            issuer: env.kroniamIssuer,
            clientId: env.kroniamClientId,
            redirectUri: `${window.location.origin}/auth/callback`,
            postLogoutRedirectUri: `${window.location.origin}/login`,
            resource: window.location.origin,
          },
          discovery,
          code,
          verifier,
        );
        let userInfo: Record<string, unknown> = {};
        if (discovery.userinfo_endpoint) {
          const resp = await fetch(discovery.userinfo_endpoint, {
            headers: {
              Authorization: `Bearer ${tokens.access_token}`,
              Accept: "application/json",
            },
          });
          if (resp.ok) {
            userInfo = (await resp.json()) as Record<string, unknown>;
          }
        }
        const normalized = normalizeAuthUser({
          id: String(userInfo.sub || ""),
          email: String(userInfo.email || ""),
          username: String(
            userInfo.preferred_username || userInfo.email || userInfo.sub || "",
          ),
          display_name: String(userInfo.name || userInfo.email || ""),
        });
        saveAuthSession({
          access: tokens.access_token,
          refresh: tokens.refresh_token || "",
          username: normalized.username,
          user: normalized,
          sessionId: crypto.randomUUID(),
        });
        window.location.assign("/");
      } catch (caught) {
        if (active) {
          setOidcError(
            caught instanceof Error
              ? caught.message
              : "No se pudo completar el inicio de sesión con KronIAM.",
          );
          setOidcBusy(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [isKronIam]);

  async function handleKronIamLogin() {
    setOidcBusy(true);
    setOidcError(null);
    try {
      if (!env.kroniamIssuer || !env.kroniamClientId) {
        throw new Error(
          "Configura VITE_KRONIAM_ISSUER y VITE_KRONIAM_CLIENT_ID.",
        );
      }
      const discovery = await fetchOidcDiscovery(env.kroniamIssuer);
      const { url } = await buildAuthorizationRedirect(
        {
          issuer: env.kroniamIssuer,
          clientId: env.kroniamClientId,
          redirectUri: `${window.location.origin}/auth/callback`,
          postLogoutRedirectUri: `${window.location.origin}/login`,
          resource: window.location.origin,
        },
        discovery,
      );
      window.location.assign(url);
    } catch (caught) {
      setOidcError(
        caught instanceof Error
          ? caught.message
          : "No se pudo iniciar la redirección a KronIAM.",
      );
      setOidcBusy(false);
    }
  }

  async function handleRegisterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await register({
      email: regEmail.trim(),
      username: regUsername.trim() || undefined,
      password: regPassword,
      workspace_name: setupStatus?.needs_setup
        ? workspaceName.trim() || "Espacio principal"
        : undefined,
    });
  }

  return (
    <main className="login-shell" id="main-content">
      <div className="login-window">
        <div className="login-identity">
          <Brand className="login-brand" showDescriptor showSignature />
          <div className="login-art" aria-hidden="true">
            <div className="login-art-layer login-art-layer--rear">
              <Layers3 size={30} />
            </div>
            <div className="login-art-layer login-art-layer--front">
              <FileText size={48} strokeWidth={1.5} />
            </div>
            <div className="login-art-layer login-art-layer--detail">
              <Search size={26} />
            </div>
          </div>
          <div className="login-product">
            <p className="login-product-slogan">
              Turn Documents into Intelligence.
            </p>
            <p className="login-product-sub">
              Organiza conocimiento, consulta con RAG híbrido y verifica cada
              respuesta con citas trazables.
            </p>
            <p className="login-signature">Open Source</p>
          </div>
        </div>

        <div className="login-form-column" onChange={() => setMode(mode)}>
          {isKronIam ? (
            <div className="login-card" aria-busy={oidcBusy}>
              <div className="login-heading">
                <h1>Iniciar sesión</h1>
                <p>
                  Autenticación federada mediante KronIAM (OAuth 2.0 + PKCE
                  S256).
                </p>
              </div>
              {oidcError && (
                <div className="login-error" role="alert">
                  {oidcError}
                </div>
              )}
              <Button
                type="button"
                variant="primary"
                className="login-button"
                busy={oidcBusy}
                onClick={() => void handleKronIamLogin()}
              >
                {oidcBusy ? "Redirigiendo…" : "Continuar con KronIAM"}
              </Button>
            </div>
          ) : (
            <>
              {!setupStatus && (
                <div className="login-oidc-note">
                  <span role="status">
                    {setupFailed
                      ? "No se pudo comprobar la configuración."
                      : "Comprobando configuración…"}
                  </span>
                  {setupFailed && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setSetupFailed(false);
                        setAttempt((value) => value + 1);
                      }}
                    >
                      Reintentar
                    </Button>
                  )}
                </div>
              )}
              {mode === "login" && (
                <LoginForm
                  error={loginError}
                  isSubmitting={isAuthenticating}
                  onSubmit={login}
                />
              )}

              {mode === "register" && (
                <form
                  className="login-card"
                  aria-busy={isAuthenticating}
                  onSubmit={handleRegisterSubmit}
                >
                  <div className="login-heading">
                    <h1>
                      {setupStatus?.needs_setup
                        ? "Configuración inicial"
                        : "Crear cuenta"}
                    </h1>
                    <p>
                      {setupStatus?.needs_setup
                        ? "Crea la primera cuenta para administrar tu espacio documental."
                        : "Registra una cuenta estándar con correo y contraseña."}
                    </p>
                  </div>
                  <label>
                    Correo electrónico
                    <input
                      type="email"
                      required
                      value={regEmail}
                      maxLength={254}
                      onChange={(e) => setRegEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </label>
                  <label>
                    Usuario (opcional)
                    <input
                      type="text"
                      value={regUsername}
                      maxLength={150}
                      onChange={(e) => setRegUsername(e.target.value)}
                      autoComplete="username"
                    />
                  </label>
                  {setupStatus?.needs_setup && (
                    <label>
                      Nombre del espacio
                      <input
                        type="text"
                        value={workspaceName}
                        maxLength={120}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                      />
                    </label>
                  )}
                  <label>
                    Contraseña (entre 8 y 128 caracteres)
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                  </label>
                  {loginError && (
                    <div className="login-error" role="alert">
                      {loginError}
                    </div>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    className="login-button"
                    busy={isAuthenticating}
                  >
                    {setupStatus?.needs_setup
                      ? "Crear cuenta administradora"
                      : "Registrarme"}
                  </Button>
                </form>
              )}

              {mode === "reset" && (
                <PasswordRecovery
                  key={resetLink ? "confirm" : "request"}
                  link={resetLink}
                  available={setupStatus?.smtp_configured}
                  retry={() => setResetLink(null)}
                />
              )}

              <div className="login-mode-actions">
                {mode !== "login" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setMode("login")}
                  >
                    Ya tengo cuenta
                  </Button>
                )}
                {mode !== "register" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setMode("register")}
                  >
                    Crear cuenta
                  </Button>
                )}
                {mode !== "reset" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setMode("reset");
                    }}
                  >
                    ¿Olvidaste tu contraseña?
                  </Button>
                )}
              </div>

              {mode === "login" &&
                !isAuthenticating &&
                !setupStatus?.needs_setup &&
                setupStatus?.google_login_enabled &&
                setupStatus.google_client_id && (
                  <GoogleLogin
                    clientId={setupStatus.google_client_id}
                    onLogin={loginWithGoogle}
                  />
                )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
