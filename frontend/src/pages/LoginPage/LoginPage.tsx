import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { Brand } from "@/shared/components/Brand/Brand.tsx";
import { Button } from "@/shared/components/Button/Button.tsx";
import { FileText, Layers3, Search } from "lucide-react";

export function LoginPage() {
  const { login, logout, loginError, accessDenied, isAuthenticating } =
    useAuthContext();

  return (
    <main className="login-shell" id="main-content">
      <div className="login-window">
        <div className="login-identity">
          <Brand showDescriptor />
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
            <p className="login-signature">
              Un producto de Blandskron · Open Source
            </p>
          </div>
        </div>

        <div className="login-form-column">
          <div className="login-card" aria-busy={isAuthenticating}>
            <div className="login-heading">
              <h1>{accessDenied ? "Acceso pendiente" : "Iniciar sesión"}</h1>
              <p>
                {accessDenied
                  ? "Tu cuenta es válida, pero todavía no tiene acceso a un espacio de KronDocs. Pide a quien lo administra que lo apruebe."
                  : "Entra con tu cuenta de KronIAM. Allí también puedes recuperar tu contraseña."}
              </p>
            </div>
            {loginError && (
              <div className="login-error" role="alert">
                {loginError}
              </div>
            )}
            <Button
              type="button"
              variant="primary"
              className="login-button"
              busy={isAuthenticating}
              onClick={() => void login()}
            >
              {accessDenied ? "Volver a intentar" : "Continuar con KronIAM"}
            </Button>
            {accessDenied && (
              <Button type="button" variant="ghost" onClick={logout}>
                Usar otra cuenta
              </Button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
