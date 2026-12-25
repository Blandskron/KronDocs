/** Versión negra para el tema claro y blanca para el oscuro. */
const THEMES = [
  { theme: "light", tone: "black" },
  { theme: "dark", tone: "white" },
] as const;

type Asset = "krondocs-logo" | "krondocs-symbol" | "blandskron-logo";

const SIZES: Record<Asset, { width: number; height: number }> = {
  "krondocs-logo": { width: 2000, height: 500 },
  "krondocs-symbol": { width: 256, height: 256 },
  "blandskron-logo": { width: 2000, height: 414 },
};

/** Logotipo original en sus dos versiones; cada tema muestra la que contrasta. */
function BrandImage({
  asset,
  alt,
  className,
}: {
  asset: Asset;
  alt: string;
  className?: string;
}) {
  return THEMES.map(({ theme, tone }) => (
    <img
      key={theme}
      src={`/brand/${asset}-${tone}.webp`}
      alt={alt}
      {...SIZES[asset]}
      decoding="async"
      data-brand-theme={theme}
      className={className}
    />
  ));
}

/** Símbolo de KronDocs, decorativo salvo que reciba `alt`. */
export function BrandSymbol({ alt = "" }: { alt?: string }) {
  return (
    <BrandImage asset="krondocs-symbol" alt={alt} className="brand-symbol" />
  );
}

/**
 * Marca «KronDocs by Blandskron»: KronDocs es un producto de Blandskron y la
 * firma acompaña siempre al logotipo. Solo el símbolo aislado va sin ella.
 */
export function Brand({
  className = "",
  variant = "logo",
  showDescriptor = false,
}: {
  className?: string;
  variant?: "logo" | "symbol";
  showDescriptor?: boolean;
}) {
  if (variant === "symbol")
    return (
      <div className={`brand ${className}`.trim()}>
        <BrandSymbol alt="KronDocs" />
      </div>
    );
  return (
    <div className={`brand ${className}`.trim()}>
      <BrandImage asset="krondocs-logo" alt="KronDocs" className="brand-logo" />
      <span className="brand-signature">
        <span>by</span>
        <BrandImage
          asset="blandskron-logo"
          alt="Blandskron"
          className="brand-signature-logo"
        />
      </span>
      {showDescriptor && (
        <span className="brand-descriptor">Document Intelligence</span>
      )}
    </div>
  );
}
