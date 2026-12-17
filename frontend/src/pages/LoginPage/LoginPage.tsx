import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import {
  setupStatusRequest,
  type SetupStatusPayload,
} from "@/features/auth/api/auth.api.ts";
import { LoginForm } from "@/features/auth/ui/LoginForm.tsx";
import { GoogleLogin } from "@/features/auth/ui/GoogleLogin.tsx";
import { PasswordRecovery } from "@/features/auth/ui/PasswordRecovery.tsx";
import { Brand } from "@/shared/components/Brand/Brand.tsx";
import { Button } from "@/shared/components/Button/Button.tsx";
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

  useEffect(() => {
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
  }, [attempt]);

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
        </div>
      </div>
    </main>
  );
}
