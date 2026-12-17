export const brandSymbolUrl = "/brand/krondocs-isotipo.svg";

/** Logotipo oficial de Blandskron en sus dos versiones monocromas. */
export const blandskronLogoUrls = {
  light: "/brand/blandskron-logo-black.webp",
  dark: "/brand/blandskron-logo-white.webp",
} as const;

/** Firma «by Blandskron». Cada tema muestra solo la versión que contrasta. */
export function BrandSignature({ className = "" }: { className?: string }) {
  return (
    <span className={`brand-signature ${className}`.trim()}>
      <span className="brand-signature-by">by</span>
      {(["light", "dark"] as const).map((theme) => (
        <img
          key={theme}
          src={blandskronLogoUrls[theme]}
          alt="Blandskron"
          width="2000"
          height="414"
          decoding="async"
          className={`brand-signature-logo brand-signature-logo--${theme}`}
        />
      ))}
    </span>
  );
}

export interface BrandProps {
  className?: string;
  variant?: "wordmark" | "compact" | "isotipo";
  showDescriptor?: boolean;
  showSignature?: boolean;
}

export function Brand({
  className = "",
  variant = "wordmark",
  showDescriptor = false,
  showSignature = false,
}: BrandProps) {
  if (variant === "isotipo") {
    return (
      <div className={`brand brand--isotipo ${className}`.trim()}>
        <img
          src={brandSymbolUrl}
          alt="KronDocs"
          width="36"
          height="36"
          className="brand-symbol-img"
        />
      </div>
    );
  }

  return (
    <div className={`brand brand--${variant} ${className}`.trim()}>
      <img
        src={brandSymbolUrl}
        alt=""
        aria-hidden="true"
        width={variant === "compact" ? "28" : "36"}
        height={variant === "compact" ? "28" : "36"}
        className="brand-symbol-img"
      />
      <div className="brand-wordmark-group">
        <span className="brand-wordmark">
          Kron<span className="brand-wordmark-accent">Docs</span>
        </span>
        {showDescriptor && (
          <span className="brand-descriptor">Document Intelligence</span>
        )}
        {showSignature && <BrandSignature />}
      </div>
    </div>
  );
}
