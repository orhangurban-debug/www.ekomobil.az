import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Geologica, JetBrains_Mono, Unbounded } from "next/font/google";
import { type CSSProperties, ReactNode } from "react";
import { AiChatPanel } from "@/components/ai/ai-chat-panel";
import { CompareBar } from "@/components/compare/compare-bar";
import { CompareProvider } from "@/components/compare/compare-context";
import { ConfirmDialogProvider } from "@/components/ui/confirm-dialog-provider";
import { ToastProvider } from "@/components/ui/toast-provider";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { getServerSessionUser } from "@/lib/auth";
import { getBrandSettings } from "@/server/system-settings-store";
import { hasActiveBusinessSubscription } from "@/server/business-plan-store";

/* Telemetriya şriftləri — hər üçü Azərbaycan hərflərini (ə, Ə, ğ, ş, ı, ç) tam dəstəkləyir (yoxlanılıb). */
const geologica = Geologica({
  subsets: ["latin", "latin-ext"],
  variable: "--font-geologica",
  display: "swap"
});
const unbounded = Unbounded({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "700", "800"],
  variable: "--font-unbounded",
  display: "swap"
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
  display: "swap"
});

/** Köhnə defolt rəng (#0057FF) DB-də qalıbsa, yeni Telemetriya rənginə keçirilir. */
const LEGACY_PRIMARY = new Set(["#0057FF", "#0046CC", "#0B5E87", "#08415E"]);

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://ekomobil.az";
const GOOGLE_SITE_VERIFICATION = process.env.GOOGLE_SITE_VERIFICATION;

/** Force brand assets onto a same-origin path so COOP/CORP + www/apex mismatches cannot break images. */
function toSameOriginBrandAssetPath(url: string): string {
  if (!/^https?:\/\//i.test(url)) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "ekomobil.az" || parsed.hostname === "www.ekomobil.az" || parsed.hostname.endsWith(".ekomobil.az")) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // ignore
  }
  return url;
}

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { default: "EkoMobil — Etibarlı Avtomobil Bazarı", template: "%s | EkoMobil" },
  description: "Azərbaycanda VIN yoxlamalı, servis tarixçəli, şəffaf avtomobil alqı-satqı platforması.",
  applicationName: "EkoMobil",
  keywords: [
    "avtomobil elanları",
    "maşın satışı",
    "ikinci əl maşın",
    "vin yoxlama",
    "auksion",
    "ekomobil"
  ],
  // canonical burada YOX: hər səhifə öz canonical-ını verir (əks halda bütün səhifələr ana səhifəyə işarə edir).
  openGraph: {
    type: "website",
    locale: "az_AZ",
    siteName: "EkoMobil",
    title: "EkoMobil — Etibarlı Avtomobil Bazarı",
    description: "Azərbaycanda VIN yoxlamalı, servis tarixçəli, şəffaf avtomobil alqı-satqı platforması.",
    images: [{ url: "/brand/ekomobil-og.png", width: 1200, height: 630, alt: "EkoMobil" }]
  },
  twitter: {
    card: "summary_large_image",
    title: "EkoMobil — Etibarlı Avtomobil Bazarı",
    description: "Azərbaycanda VIN yoxlamalı, servis tarixçəli, şəffaf avtomobil alqı-satqı platforması.",
    images: ["/brand/ekomobil-og.png"]
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1
    }
  },
  verification: {
    google: GOOGLE_SITE_VERIFICATION
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0B0F14"
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [user, brand] = await Promise.all([getServerSessionUser(), getBrandSettings()]);
  const [hasStorePlan, hasSalonPlan] = user
    ? await Promise.all([
        user.role === "admin" ? Promise.resolve(true) : hasActiveBusinessSubscription(user.id, "parts_store"),
        user.role === "admin" || user.role === "dealer"
          ? Promise.resolve(true)
          : hasActiveBusinessSubscription(user.id, "dealer"),
      ])
    : [false, false];
  const logoPath = toSameOriginBrandAssetPath(brand.logoUrl);
  const faviconPath = toSameOriginBrandAssetPath(brand.faviconUrl);
  const absoluteLogoUrl = logoPath.startsWith("http")
    ? logoPath
    : `${APP_URL}${logoPath.startsWith("/") ? "" : "/"}${logoPath}`;
  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EkoMobil",
    url: APP_URL,
    logo: absoluteLogoUrl,
    sameAs: []
  };
  const primary = LEGACY_PRIMARY.has(brand.primaryColor.toUpperCase()) ? "#0B5E87" : brand.primaryColor;
  const primaryHover = LEGACY_PRIMARY.has(brand.primaryHoverColor.toUpperCase()) ? "#08415E" : brand.primaryHoverColor;
  const dynamicThemeVars = {
    "--color-ocean-teal-500": primary,
    "--color-ocean-teal-600": primaryHover,
    "--color-brand-500": primary,
    "--color-brand-600": primary,
    "--color-brand-700": primaryHover,
    "--color-page-canvas": "#F4F2EE",
    "--color-accent": primary,
    "--color-accent-hover": primaryHover
  } as CSSProperties;

  return (
    <html lang="az" className={`${geologica.variable} ${unbounded.variable} ${jetbrainsMono.variable}`}>
      <head>
        {/* Admin-tərəfindən Brand Kit-də tənzimlənə bilən dinamik favicon (əsas mənbə). */}
        <link rel="icon" href={faviconPath} />
        {/* Statik ehtiyat: köhnə brauzerlər/OS-lər üçün çoxölçülü .ico və iOS home-screen ikonu. */}
        <link rel="shortcut icon" href="/brand/favicon.ico" />
        <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
      </head>
      <body
        className="min-h-screen flex flex-col text-[#0B0F14]"
        style={{
          ...dynamicThemeVars,
          backgroundColor: "var(--color-page-canvas)"
        }}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgJsonLd) }}
        />
        <ToastProvider>
          <ConfirmDialogProvider>
            <CompareProvider>
              <Header userEmail={user?.email} userRole={user?.role} logoUrl={logoPath} hasStorePlan={hasStorePlan} hasSalonPlan={hasSalonPlan} />
              <main className="flex-1 pb-20">{children}</main>
              <Footer logoUrl={logoPath} />
              <CompareBar />
              <AiChatPanel />
            </CompareProvider>
          </ConfirmDialogProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
