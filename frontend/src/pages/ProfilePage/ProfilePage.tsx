import type { PageProps } from "@/app/router/useAppRouter.ts";
import { toError } from "@/shared/lib/errors.ts";
import {
  AlertCircle,
  Briefcase,
  Building,
  CheckCircle2,
  Globe,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Palette,
  Phone,
  Save,
  Shield,
  UploadCloud,
  User,
} from "lucide-react";
import type { ChangeEvent, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { env } from "@/app/config/env.ts";
import { useAuthContext } from "@/app/providers/AuthProvider.tsx";
import { appRoutes } from "@/app/router/routes.ts";
import { buildKronIamAccountUrl } from "@/features/auth/lib/kroniam-oidc.ts";
import { AppearanceSettings } from "./AppearanceSettings.tsx";
import { ProfilePermissions } from "@/features/profile/components/ProfilePermissions.tsx";
import { usePrivateAvatar } from "@/features/profile/hooks/usePrivateAvatar.ts";
import { useProfile } from "@/features/profile/hooks/useProfile.ts";
import { PageHeader } from "@/shared/components/PageHeader/PageHeader.tsx";
import "./ProfilePage.css";

export function ProfilePage(props: PageProps) {
  const { profileSessionKey } = useAuthContext();
  return <ProfileEditor key={profileSessionKey || "signed-out"} {...props} />;
}

function ProfileEditor({ onNavigate }: PageProps) {
  const {
    currentUser,
    profileClient,
    setProfile: setGlobalProfile,
  } = useAuthContext();
  const identityDisplayName = useRef(currentUser?.displayName || "");
  const avatarInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [activeTab, setActiveTab] = useState(() => {
    const requestedTab = sessionStorage.getItem("blandskron:profile-tab");
    sessionStorage.removeItem("blandskron:profile-tab");
    return ["personal", "security", "appearance", "permissions"].includes(
      requestedTab || "",
    )
      ? requestedTab
      : "personal";
  }); // "personal" | "security" | "appearance" | "permissions"

  // Personal Info Form local state
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [location, setLocation] = useState("");
  const [position, setPosition] = useState("");
  const [department, setDepartment] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState("es");
  const [bio, setBio] = useState("");

  // Hook to connect with Profile microservice
  const {
    profile,
    formProfile,
    uploadAvatar,
    removeAvatar,
    isLoading,
    error,
    isSaving,
    saveSuccess,
    save,
    clearSuccess,
    isConflict,
    reload,
  } = useProfile(profileClient, (updatedData) => {
    // Callback: update the global auth context profile state
    setGlobalProfile(updatedData);
  });

  const avatar = usePrivateAvatar(profileClient, profile?.profile_picture_url);
  // Avatar updates retain unsaved contact edits; only form snapshots repopulate fields.
  useEffect(() => {
    if (formProfile) {
      const profile = formProfile;
      setEmail(profile.email ?? "");
      setPhoneNumber(profile.phone_number || "");

      const extra = profile.additional_info || {};
      const textField = (name: string, fallback = "") =>
        typeof extra[name] === "string" ? extra[name] : fallback;
      setFullName(textField("full_name", identityDisplayName.current));
      setLocation(textField("location"));
      setPosition(textField("position"));
      setDepartment(textField("department"));
      setPreferredLanguage(textField("preferred_language", "es"));
      setBio(textField("bio"));
    }
  }, [formProfile]);

  // Compute initials for avatar preview fallback
  const initials = (
    fullName ||
    currentUser?.displayName ||
    currentUser?.username ||
    "U"
  )
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  // Local state for file upload
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Por favor selecciona un archivo de imagen válido.");
      return;
    }

    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      setUploadError("La imagen supera el límite de 5MB.");
      return;
    }

    try {
      setUploadingFile(true);
      setUploadError("");
      clearSuccess();

      await uploadAvatar(file);
    } catch (caughtError) {
      const err = toError(caughtError);
      if (mounted.current)
        setUploadError(err.message || "Error al subir la imagen.");
    } finally {
      if (mounted.current) setUploadingFile(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clearSuccess();

    const payload = {
      email,
      phone_number: phoneNumber,
      additional_info: {
        ...profile?.additional_info,
        full_name: fullName,
        location,
        position,
        department,
        preferred_language: preferredLanguage,
        bio,
      },
    };

    await save(payload);
  }

  function handleCancel() {
    onNavigate?.(appRoutes.chat);
  }

  return (
    <main id="main-content" tabIndex={-1} className="profile-screen">
      <div className="profile-container">
        <PageHeader
          eyebrow="KronDocs · Cuenta"
          title="Mi perfil"
          description="Configura tu cuenta y revisa tus accesos asignados."
          icon={<User size={20} />}
        />
        <div className="profile-layout-wrapper">
          {/* Tabs Navigation Bar */}
          <div
            className="profile-tabs-nav"
            role="group"
            aria-label="Secciones del perfil"
          >
            <button
              type="button"
              className={`profile-tab-link ${activeTab === "personal" ? "active" : ""}`}
              aria-pressed={activeTab === "personal"}
              onClick={() => {
                setActiveTab("personal");
                clearSuccess();
              }}
            >
              <User size={16} />
              Información Personal
            </button>
            <button
              type="button"
              className={`profile-tab-link ${activeTab === "security" ? "active" : ""}`}
              aria-pressed={activeTab === "security"}
              onClick={() => {
                setActiveTab("security");
              }}
            >
              <Lock size={16} />
              Seguridad
            </button>
            <button
              type="button"
              className={`profile-tab-link ${activeTab === "appearance" ? "active" : ""}`}
              aria-pressed={activeTab === "appearance"}
              onClick={() => setActiveTab("appearance")}
            >
              <Palette size={16} />
              Apariencia
            </button>
            <button
              type="button"
              className={`profile-tab-link ${activeTab === "permissions" ? "active" : ""}`}
              aria-pressed={activeTab === "permissions"}
              onClick={() => setActiveTab("permissions")}
            >
              <Shield size={16} />
              Permisos y Accesos
            </button>
          </div>

          {activeTab === "appearance" ? (
            <AppearanceSettings />
          ) : isLoading || !profile ? (
            <div className="profile-loader-box">
              {isLoading && <Loader2 className="animate-spin" size={32} />}
              <p role={error ? "alert" : "status"}>
                {error || "Cargando información del perfil..."}
              </p>
              {error && (
                <button
                  type="button"
                  onClick={reload}
                  disabled={!profileClient}
                >
                  Volver a cargar perfil
                </button>
              )}
            </div>
          ) : (
            <div className="profile-tab-content">
              {/* TAB 1: INFORMACION PERSONAL */}
              {activeTab === "personal" && (
                <div className="profile-tab-pane">
                  <div className="profile-card">
                    <div className="profile-card-header">
                      <h3>Datos Personales</h3>
                      <p>
                        Actualiza la información visible y de contacto de tu
                        perfil
                      </p>
                    </div>

                    {error && (
                      <div className="alert-message alert-error" role="alert">
                        <AlertCircle size={18} />
                        <span>{error}</span>
                        {isConflict && (
                          <button
                            type="button"
                            onClick={reload}
                            disabled={isSaving}
                          >
                            Descartar cambios y recargar perfil
                          </button>
                        )}
                      </div>
                    )}

                    {saveSuccess && (
                      <div
                        className="alert-message alert-success"
                        role="status"
                      >
                        <CheckCircle2 size={18} />
                        <span>¡Perfil actualizado correctamente!</span>
                      </div>
                    )}

                    <form
                      onSubmit={handleSubmit}
                      className="profile-form"
                      aria-busy={isSaving}
                    >
                      <div className="avatar-upload-block">
                        <div className="avatar-preview-outer">
                          {avatar.src ? (
                            <img
                              src={avatar.src}
                              alt="Foto de perfil"
                              className="avatar-preview-img"
                              onError={avatar.onError}
                            />
                          ) : (
                            <span className="avatar-fallback-initials">
                              {initials}
                            </span>
                          )}
                        </div>
                        <div className="avatar-upload-actions">
                          <h4>Foto de Perfil</h4>
                          <p>
                            JPG, PNG o WebP sin animación; hasta 5 MiB. La foto
                            se guarda al subirla y solo se muestra en tu sesión.
                          </p>
                          <div className="avatar-upload-buttons">
                            <button
                              type="button"
                              className="btn-file-upload"
                              disabled={uploadingFile || isSaving}
                              onClick={() => avatarInput.current?.click()}
                            >
                              {uploadingFile ? (
                                <>
                                  <Loader2 className="animate-spin" size={14} />
                                  Subiendo...
                                </>
                              ) : (
                                <>
                                  <UploadCloud size={14} />
                                  Subir nueva imagen
                                </>
                              )}
                            </button>
                            <input
                              ref={avatarInput}
                              aria-label="Seleccionar foto de perfil"
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              style={{ display: "none" }}
                              disabled={uploadingFile || isSaving}
                              onChange={handleFileUpload}
                            />
                            <button
                              type="button"
                              className="btn-flat-secondary"
                              onClick={removeAvatar}
                              disabled={
                                isSaving ||
                                uploadingFile ||
                                !profile?.profile_picture_url
                              }
                            >
                              Quitar foto
                            </button>
                            {(uploadError || avatar.error) && (
                              <span role="alert" className="upload-error-msg">
                                {uploadError || avatar.error}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="profile-form-grid">
                        <div className="profile-form-group">
                          <label htmlFor="fullName">Nombre Completo</label>
                          <div className="input-with-icon">
                            <User size={16} className="input-icon" />
                            <input
                              id="fullName"
                              maxLength={120}
                              type="text"
                              className="profile-input"
                              value={fullName}
                              onChange={(e) => {
                                setFullName(e.target.value);
                                clearSuccess();
                              }}
                              placeholder="Ingresa tu nombre completo"
                              disabled={isSaving}
                              required
                            />
                          </div>
                        </div>

                        <div className="profile-form-group">
                          <label htmlFor="email">Correo de contacto</label>
                          <div className="input-with-icon">
                            <Mail size={16} className="input-icon" />
                            <input
                              id="email"
                              maxLength={254}
                              type="email"
                              className="profile-input"
                              value={email}
                              onChange={(e) => {
                                setEmail(e.target.value);
                                clearSuccess();
                              }}
                              disabled={isSaving}
                              aria-describedby="contact-email-help"
                            />
                          </div>
                          <p id="contact-email-help">
                            No cambia tu usuario ni el correo de identidad:{" "}
                            {currentUser?.email || "sin correo de identidad"}.
                          </p>
                        </div>

                        <div className="profile-form-grid-2col">
                          <div className="profile-form-group">
                            <label htmlFor="phone">Número de Teléfono</label>
                            <div className="input-with-icon">
                              <Phone size={16} className="input-icon" />
                              <input
                                id="phone"
                                maxLength={32}
                                type="text"
                                className="profile-input"
                                value={phoneNumber}
                                onChange={(e) => {
                                  setPhoneNumber(e.target.value);
                                  clearSuccess();
                                }}
                                placeholder="Ej: +56 9 1234 5678"
                                disabled={isSaving}
                              />
                            </div>
                          </div>

                          <div className="profile-form-group">
                            <label htmlFor="location">
                              Ubicación / Oficina
                            </label>
                            <div className="input-with-icon">
                              <MapPin size={16} className="input-icon" />
                              <input
                                id="location"
                                maxLength={120}
                                type="text"
                                className="profile-input"
                                value={location}
                                onChange={(e) => {
                                  setLocation(e.target.value);
                                  clearSuccess();
                                }}
                                placeholder="Ciudad, País o Sucursal"
                                disabled={isSaving}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="profile-form-grid-2col">
                          <div className="profile-form-group">
                            <label htmlFor="position">Cargo / Puesto</label>
                            <div className="input-with-icon">
                              <Briefcase size={16} className="input-icon" />
                              <input
                                id="position"
                                maxLength={120}
                                type="text"
                                className="profile-input"
                                value={position}
                                onChange={(e) => {
                                  setPosition(e.target.value);
                                  clearSuccess();
                                }}
                                placeholder="Ej: Analista de Negocios"
                                disabled={isSaving}
                              />
                            </div>
                          </div>

                          <div className="profile-form-group">
                            <label htmlFor="department">
                              Departamento / Área
                            </label>
                            <div className="input-with-icon">
                              <Building size={16} className="input-icon" />
                              <input
                                id="department"
                                maxLength={120}
                                type="text"
                                className="profile-input"
                                value={department}
                                onChange={(e) => {
                                  setDepartment(e.target.value);
                                  clearSuccess();
                                }}
                                placeholder="Ej: Legal, Operaciones"
                                disabled={isSaving}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="profile-form-group">
                          <label htmlFor="language">Idioma Preferido</label>
                          <div className="input-with-icon">
                            <Globe size={16} className="input-icon" />
                            <select
                              id="language"
                              className="profile-input"
                              value={preferredLanguage}
                              onChange={(e) => {
                                setPreferredLanguage(e.target.value);
                                clearSuccess();
                              }}
                              disabled={isSaving}
                              style={{ paddingRight: "24px" }}
                            >
                              <option value="es">Español (ES)</option>
                              <option value="en">English (EN)</option>
                            </select>
                          </div>
                        </div>

                        <div className="profile-form-group">
                          <label htmlFor="bio">Biografía / Acerca de mí</label>
                          <textarea
                            id="bio"
                            maxLength={2000}
                            className="profile-textarea"
                            value={bio}
                            onChange={(e) => {
                              setBio(e.target.value);
                              clearSuccess();
                            }}
                            placeholder="Escribe algo sobre ti, tu área de especialización o notas del perfil..."
                            disabled={isSaving}
                          />
                        </div>
                      </div>

                      <div className="profile-form-actions">
                        <button
                          type="button"
                          className="btn-flat-secondary"
                          onClick={handleCancel}
                          disabled={isSaving}
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="btn-flat-primary"
                          disabled={isSaving}
                        >
                          {isSaving ? (
                            <>
                              <Loader2 className="animate-spin" size={15} />
                              Guardando...
                            </>
                          ) : (
                            <>
                              <Save size={15} />
                              Guardar cambios
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* TAB 2: SEGURIDAD */}
              {activeTab === "security" && (
                <div className="profile-tab-pane">
                  <div className="profile-card">
                    <div className="profile-card-header">
                      <h3>Contraseña y sesiones</h3>
                      <p>
                        Tu contraseña, tus sesiones abiertas y la verificación
                        en dos pasos se gestionan en tu cuenta de KronIAM.
                      </p>
                    </div>
                    <div className="profile-form-actions">
                      <a
                        href={buildKronIamAccountUrl(env.kroniamIssuer)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-flat-primary"
                      >
                        Abrir mi cuenta de KronIAM
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: PERMISOS Y ACCESOS */}
              {activeTab === "permissions" && currentUser && (
                <div className="profile-tab-pane permissions-tab-pane">
                  <ProfilePermissions user={currentUser} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
