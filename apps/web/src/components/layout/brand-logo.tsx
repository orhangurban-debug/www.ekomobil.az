import Link from "next/link";
import Image from "next/image";

const DEFAULT_LIGHT_LOGO = "/brand/ekomobil-logo.png";
const DEFAULT_DARK_LOGO = "/brand/ekomobil-logo-dark.png";

export function BrandLogo({
  href = "/",
  logoUrl,
  size = "header",
  tone = "dark"
}: {
  href?: string;
  logoUrl: string;
  size?: "header" | "footer";
  /** Fonun rəngi: "dark" = tünd səhnə (Telemetriya başlığı/footer-i). */
  tone?: "dark" | "light";
}) {
  // Admin Brand Kit-də xüsusi loqo qoyubsa, onu saxlayırıq; defolt loqo isə tünd fonda ağ variantla əvəz olunur.
  const src = tone === "dark" && logoUrl === DEFAULT_LIGHT_LOGO ? DEFAULT_DARK_LOGO : logoUrl;
  return (
    <Link href={href} className="group flex shrink-0 items-center gap-2" aria-label="EkoMobil ana səhifə">
      <Image
        src={src}
        alt="EkoMobil"
        width={828}
        height={167}
        unoptimized
        priority={size === "header"}
        className={size === "footer" ? "h-8 w-auto object-contain" : "h-7 w-auto object-contain sm:h-8"}
      />
    </Link>
  );
}
