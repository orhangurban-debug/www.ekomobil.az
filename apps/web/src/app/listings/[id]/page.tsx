import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { canViewListingDetail } from "@/lib/listing-visibility";
import { cache } from "react";
import { AddToCompareButton } from "@/components/compare/add-to-compare-button";
import { BoostListingButton } from "@/components/listings/boost-listing-button";
import { LeadCaptureForm } from "@/components/listings/lead-capture-form";
import { TestDriveButton } from "@/components/listings/test-drive-button";
import { ListingStatsPanel } from "@/components/listings/listing-stats-panel";
import { ListingCard } from "@/components/listings/listing-card";
import { ListingGallery } from "@/components/listings/listing-gallery";
import { ListingSpinViewer } from "@/components/listings/listing-spin-viewer";
import { ListingCreditCalculator } from "@/components/listings/listing-credit-calculator";
import { MarketMeter, TrustGauge } from "@/components/ui/telemetry";
import { buildSpinFrames } from "@/lib/listing-spin";
import { MARKET_TIER_LABEL } from "@/lib/market-price";
import { ListingFloatingCta } from "@/components/listings/listing-floating-cta";
import { ListingOwnerStatusBanner } from "@/components/listings/listing-owner-status-banner";
import { ListingPlanExpiryCounter } from "@/components/listings/listing-plan-expiry-counter";
import { ListingSpecShowcase } from "@/components/listings/listing-spec-showcase";
import { OwnerEditListingButton } from "@/components/listings/owner-edit-listing-button";
import { OwnerEditPartListingButton } from "@/components/listings/owner-edit-part-listing-button";
import { OwnerListingLifecycleActions } from "@/components/listings/owner-listing-lifecycle-actions";
import { ReportListingButton } from "@/components/listings/report-listing-button";
import { AdminListingActions } from "@/components/admin/admin-listing-actions";
import { getServerSessionUser } from "@/lib/auth";
import { getListingDetail, getRelatedListings } from "@/server/listing-store";
import { getListingStats } from "@/server/listing-stats-store";
import { getLatestPendingPaymentForListing } from "@/server/payment-store";
import { getPublicSellerProfile } from "@/server/user-store";
import { getVinCheckLinks, isVinFormatValid } from "@/lib/vin-check";
import { buildVehicleListingSubtitle, formatEngineVolumeLiters } from "@/lib/listing-title";
import type { PlanType } from "@/lib/listing-plans";
import type { ListingDetail } from "@/lib/marketplace-types";
import { formatMileageKm, formatThousands } from "@/lib/format-mileage";


async function isListingOwner(
  listing: { ownerUserId?: string; dealerOwnerUserId?: string },
  userId: string
): Promise<boolean> {
  if (listing.ownerUserId === userId) return true;
  return listing.dealerOwnerUserId === userId;
}

function normalizePhoneForTel(value?: string): string | undefined {
  if (!value) return undefined;
  const cleaned = value.trim().replace(/[^\d+]/g, "");
  return cleaned || undefined;
}

function normalizePhoneForWa(value?: string): string | undefined {
  const tel = normalizePhoneForTel(value);
  if (!tel) return undefined;
  const digits = tel.replace(/[^\d]/g, "");
  return digits || undefined;
}

const getListingDetailCached = cache(async (id: string) => getListingDetail(id));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const listing = await getListingDetailCached(id);
  if (!listing) {
    return {
      title: "Elan tapılmadı",
      robots: { index: false, follow: false }
    };
  }
  const title = `${listing.title} — ${formatThousands(listing.priceAzn)} ₼`;
  const description =
    listing.listingKind === "part"
      ? [
          listing.partBrand,
          listing.partOemCode ? `OEM ${listing.partOemCode}` : null,
          listing.city,
          listing.partCondition === "new" ? "Yeni" : listing.partCondition === "used" ? "İşlənmiş" : null
        ]
          .filter(Boolean)
          .join(", ") + ". EkoMobil mağaza elanı."
      : `${listing.year} il, ${listing.city}, ${formatMileageKm(listing.mileageKm)}. EkoMobil-də elan detalı və satıcı əlaqə məlumatları.`;
  const canonicalPath = `/listings/${listing.id}`;
  const ogImage = listing.mediaUrls[0] ?? listing.imageUrl;
  const ogImages = ogImage ? [{ url: ogImage, alt: listing.title }] : [{ url: "/brand/ekomobil-og.png", width: 1200, height: 630, alt: "EkoMobil" }];
  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    // Aktiv olmayan elan (satılıb, arxiv, moderasiyada...) axtarışda görünməməlidir.
    robots: listing.status === "active" ? undefined : { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "website",
      url: canonicalPath,
      images: ogImages
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ogImages.map((image) => image.url)
    }
  };
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://ekomobil.az";

function toAbsoluteUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return `${APP_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** schema.org Vehicle/Car + Offer — Google zəngin nəticələri üçün. Hissə elanlarında Product. */
function buildListingJsonLd(listing: ListingDetail): Record<string, unknown> {
  const url = `${APP_URL}/listings/${listing.id}`;
  const images = listing.mediaUrls.slice(0, 10).map(toAbsoluteUrl);
  const offers = {
    "@type": "Offer",
    url,
    price: listing.priceAzn,
    priceCurrency: "AZN",
    availability: "https://schema.org/InStock",
    itemCondition:
      listing.listingKind === "part"
        ? listing.partCondition === "new"
          ? "https://schema.org/NewCondition"
          : listing.partCondition === "refurbished"
            ? "https://schema.org/RefurbishedCondition"
            : "https://schema.org/UsedCondition"
        : listing.mileageKm > 0
          ? "https://schema.org/UsedCondition"
          : "https://schema.org/NewCondition",
    areaServed: listing.city
  };
  if (listing.listingKind === "part") {
    return {
      "@context": "https://schema.org",
      "@type": "Product",
      name: listing.title,
      description: listing.description,
      url,
      image: images.length > 0 ? images : undefined,
      brand: listing.partBrand ? { "@type": "Brand", name: listing.partBrand } : undefined,
      sku: listing.partSku || undefined,
      mpn: listing.partOemCode || undefined,
      offers
    };
  }
  return {
    "@context": "https://schema.org",
    "@type": "Car",
    name: listing.title,
    description: listing.description,
    url,
    image: images.length > 0 ? images : undefined,
    brand: { "@type": "Brand", name: listing.make },
    manufacturer: listing.make,
    model: listing.model,
    vehicleModelDate: String(listing.year),
    productionDate: String(listing.year),
    mileageFromOdometer: { "@type": "QuantitativeValue", value: listing.mileageKm, unitCode: "KMT" },
    fuelType: listing.fuelType || undefined,
    vehicleTransmission: listing.transmission || undefined,
    bodyType: listing.bodyType || undefined,
    driveWheelConfiguration: listing.driveType || undefined,
    color: listing.color || undefined,
    vehicleEngine: listing.engineVolumeCc
      ? { "@type": "EngineSpecification", engineDisplacement: { "@type": "QuantitativeValue", value: listing.engineVolumeCc, unitCode: "CMQ" } }
      : undefined,
    numberOfPreviousOwners: listing.ownersCount ?? undefined,
    offers
  };
}

/** JSON-LD-ni <script> içində təhlükəsiz yerləşdir (</script> inyeksiyasının qarşısını alır). */
function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function ListingDetailPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const paymentSuccess = query.payment === "success";
  const [listing, user, stats] = await Promise.all([
    getListingDetailCached(id),
    getServerSessionUser(),
    getListingStats(id)
  ]);
  if (!listing) notFound();
  const isOwner = user ? await isListingOwner(listing, user.id) : false;
  // Aktiv olmayan elanlar yalnız sahibinə və moderatorlara görünür; qalanlarına 404.
  if (!canViewListingDetail({ status: listing.status, viewerRole: user?.role, isOwner })) notFound();
  // Salon avtomobil elanları → /dealers/[id]; mağaza/hissə elanları → /sellers/[userId].
  const isSalonVehicleListing = listing.listingKind !== "part" && Boolean(listing.dealerProfileId);
  const sellerVerificationLabel = isSalonVehicleListing ? "Salon Doğrulaması" : "Satıcı Doğrulaması";
  const sellerUserId = isSalonVehicleListing ? null : listing.ownerUserId;
  const [related, sellerProfile] = await Promise.all([
    getRelatedListings(listing.relatedIds),
    sellerUserId ? getPublicSellerProfile(sellerUserId).catch(() => null) : Promise.resolve(null)
  ]);
  const pendingPayment =
    isOwner && listing.status === "draft" && user
      ? await getLatestPendingPaymentForListing(listing.id, user.id)
      : null;
  const isPart = listing.listingKind === "part";

  const spinFrames = isPart ? [] : buildSpinFrames(listing.mediaUrls, listing.mediaPhotoTags);
  const locationLine = isPart
    ? [listing.city, listing.partBrand, listing.partOemCode ? `OEM ${listing.partOemCode}` : null]
        .filter(Boolean)
        .join(" · ")
    : [listing.city, String(listing.year), formatMileageKm(listing.mileageKm)].join(" · ");

  const vinCheck =
    listing.vin && listing.vin !== "PARTS-NOVIN" && isVinFormatValid(listing.vin)
      ? getVinCheckLinks(listing.vin)
      : null;
  const hasVinEntered = Boolean(listing.vin && listing.vin !== "PARTS-NOVIN");
  const telPhone = normalizePhoneForTel(listing.contactPhone);
  const whatsappPhone = normalizePhoneForWa(listing.whatsappPhone ?? listing.contactPhone);

  const showcaseSpecs = isPart
    ? [
        { value: listing.partQuantity !== undefined ? String(listing.partQuantity) : "—", unit: "ƏD", label: "Stok" },
        { value: listing.partCondition === "new" ? "Yeni" : listing.partCondition === "used" ? "İşlənmiş" : listing.partCondition === "refurbished" ? "Bərpa" : "—", unit: "", label: "Vəziyyət" },
        {
          value:
            listing.partAuthenticity === "original"
              ? "OE"
              : listing.partAuthenticity === "oem"
                ? "OEM"
                : listing.partAuthenticity === "aftermarket"
                  ? "AM"
                  : "—",
          unit: "",
          label: "Orijinallıq"
        }
      ]
    : [
        {
          value: formatThousands(listing.mileageKm),
          unit: "KM",
          label: "Yürüş"
        },
        { value: String(listing.year), unit: "", label: "Buraxılış ili" },
        {
          value: listing.engineVolumeCc ? String(Math.round(listing.engineVolumeCc / 100) / 10) : listing.fuelType.toLowerCase().includes("elektrik") ? listing.fuelType : "—",
          unit: listing.engineVolumeCc ? "L" : "",
          label: listing.engineVolumeCc ? "Mühərrik həcmi" : listing.fuelType.toLowerCase().includes("elektrik") ? "Yanacaq növü" : "Mühərrik həcmi"
        }
      ];

  const engineVolumeLabel = formatEngineVolumeLiters(listing.engineVolumeCc);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 pb-32 sm:px-6 lg:px-8 lg:pb-10">
      {listing.status === "active" && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildListingJsonLd(listing)) }}
        />
      )}
      {/* Breadcrumb */}
      <nav aria-label="Naviqasiya" className="mb-4 flex min-w-0 items-center gap-2 font-data text-xs uppercase tracking-wider text-[#4A525E]">
        <Link href="/" className="shrink-0 transition hover:text-[#0B0F14]">Ana səhifə</Link>
        <span aria-hidden="true">/</span>
        <Link href={isPart ? "/parts" : "/listings"} className="shrink-0 transition hover:text-[#0B0F14]">{isPart ? "Mağaza elanları" : "Elanlar"}</Link>
        <span aria-hidden="true">/</span>
        <span className="truncate text-[#0B0F14]" aria-current="page">{listing.title}</span>
      </nav>

      <header className="mb-6 flex flex-col gap-4 border-b border-[#E4E0D8] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold leading-tight text-[#0B0F14] sm:text-3xl">{listing.title}</h1>
          <p className="mt-2 font-data text-sm text-[#4A525E]">{locationLine}</p>
        </div>
        <div className="flex shrink-0 items-center gap-4 lg:hidden">
          <p className="font-data text-2xl font-bold text-[#0B0F14]">{formatThousands(listing.priceAzn)} ₼</p>
          <TrustGauge score={listing.trustScore} size={44} />
        </div>
      </header>

      {/* Admin moderation bar */}
      {user && ["admin", "support"].includes(user.role) && (
        <AdminListingActions
          listingId={listing.id}
          currentStatus={listing.status}
          listingTitle={listing.title}
          ownerUserId={listing.ownerUserId}
        />
      )}

      {isOwner && (
        <ListingOwnerStatusBanner
          status={listing.status}
          listingId={listing.id}
          paymentSuccess={paymentSuccess}
          rejectionNote={listing.rejectionNote}
          pendingPaymentId={pendingPayment?.id}
        />
      )}

      {isOwner && listing.status === "active" && listing.planExpiresAt && (
        <div className="mb-6">
          <ListingPlanExpiryCounter
            planExpiresAt={listing.planExpiresAt}
            planType={(listing.planType ?? "free") as PlanType}
          />
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Left — images */}
        <div className="lg:col-span-2 space-y-4">
          {spinFrames.length > 0 && <ListingSpinViewer frames={spinFrames} title={listing.title} />}
          <ListingGallery urls={listing.mediaUrls} title={listing.title} fit={isPart ? "contain" : "cover"} />

          <ListingSpecShowcase specs={showcaseSpecs} />

          {/* Description */}
          <div className="card p-6">
            <h2 className="mb-3 font-semibold text-slate-900">Elan haqqında</h2>
            <p className="text-sm leading-relaxed text-slate-600">{listing.description}</p>
          </div>

          {!isPart && listing.creditAvailable && listing.priceAzn > 0 && (
            <ListingCreditCalculator priceAzn={listing.priceAzn} />
          )}

          {listing.serviceRecords.length > 0 && (
            <div className="card overflow-hidden">
              <div className="border-b border-slate-900/10 px-6 py-4">
                <h2 className="font-semibold text-slate-900">Servis timeline</h2>
              </div>
              <div className="divide-y divide-slate-900/10">
                {listing.serviceRecords.map((record) => (
                  <div key={record.id} className="px-6 py-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-900">{record.summary}</span>
                      <span className="badge-neutral">{formatMileageKm(record.mileageKm)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(record.serviceDate).toLocaleDateString("az-AZ")} • {record.sourceType}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Specs table */}
          <div className="card overflow-hidden">
            <div className="border-b border-slate-900/10 px-6 py-4">
              <h2 className="font-semibold text-slate-900">Texniki göstəricilər</h2>
            </div>
            <div className="divide-y divide-slate-900/10">
              {[
                ...(isPart
                  ? [
                      ["Kateqoriya", listing.partCategory || "—"],
                      ["Alt kateqoriya", listing.partSubcategory || "—"],
                      ["Brend", listing.partBrand || "—"],
                      [
                        "Vəziyyət",
                        listing.partCondition === "new"
                          ? "Yeni"
                          : listing.partCondition === "used"
                            ? "İşlənmiş"
                            : listing.partCondition === "refurbished"
                              ? "Bərpa olunmuş"
                              : "—"
                      ],
                      [
                        "Orijinallıq",
                        listing.partAuthenticity === "original"
                          ? "Orijinal (OE)"
                          : listing.partAuthenticity === "oem"
                            ? "OEM/Firma"
                            : listing.partAuthenticity === "aftermarket"
                              ? "Aftermarket"
                              : "—"
                      ],
                      ["OEM kodu", listing.partOemCode || "—"],
                      ["SKU", listing.partSku || "—"],
                      ["Stok", listing.partQuantity !== undefined ? String(listing.partQuantity) : "—"],
                      ["Uyğunluq", listing.partCompatibility || "—"],
                      ["Şəhər", listing.city]
                    ]
                  : [
                      ["Buraxılış ili", listing.year],
                      ["Yürüş", formatMileageKm(listing.mileageKm)],
                      ["Yanacaq növü", listing.fuelType],
                      ["Mühərrik növü", listing.engineType || "—"],
                      ["Ötürücü qutsu", listing.transmission],
                      ["Mühərrik həcmi", engineVolumeLabel ?? (listing.fuelType.toLowerCase().includes("elektrik") ? listing.fuelType : "Göstərilməyib")],
                      ["Salon materialı", listing.interiorMaterial || "—"],
                      ["Lyuk", listing.hasSunroof ? "Var" : "Yox"],
                      ["Kredit", listing.creditAvailable ? "Mümkündür" : "Yox"],
                      ["Barter", listing.barterAvailable ? "Mümkündür" : "Yox"],
                      ["Oturacaq isidilməsi", listing.seatHeating ? "Var" : "Yox"],
                      ["Oturacaq soyudulması", listing.seatCooling ? "Var" : "Yox"],
                      ["360 kamera", listing.camera360 ? "Var" : "Yox"],
                      ["Park sensoru", listing.parkingSensors ? "Var" : "Yox"],
                      ["Adaptive cruise", listing.adaptiveCruise ? "Var" : "Yox"],
                      ["Lane assist", listing.laneAssist ? "Var" : "Yox"],
                      ["Sahib sayı", listing.ownersCount ? String(listing.ownersCount) : "—"],
                      ["Servis kitabçası", listing.hasServiceBook ? "Var" : "Yox"],
                      ["Təmir tarixçəsi", listing.hasRepairHistory ? "Var" : "Yox"],
                      ["Şəhər", listing.city],
                      ...(listing.vin ? [["VIN kodu", listing.vin] as [string, string]] : [])
                    ])
              ].map(([label, value]) => (
                <div key={String(label)} className="flex justify-between px-6 py-3 text-sm">
                  <span className="text-slate-500">{label}</span>
                  <span className="font-medium text-slate-900 font-mono text-xs sm:text-sm sm:font-sans">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right — price & trust */}
        <div className="hidden space-y-4 lg:block">
          {/* Price card */}
          <div className="card p-6">
            <div className="eyebrow">Qiymət</div>
            <p className="font-data mt-1 text-3xl font-bold tracking-tight text-[#0B0F14]">
              {formatThousands(listing.priceAzn)} ₼
            </p>
            {listing.marketSignal ? (
              <div className="mt-4 space-y-2">
                <MarketMeter tier={listing.marketSignal.tier} size="lg" />
                <p className="font-data text-xs leading-relaxed text-[#4A525E]">
                  {listing.marketSignal.diffAzn === 0
                    ? "Bazar ortasına bərabər"
                    : `Bazar ortasından ${formatThousands(Math.abs(listing.marketSignal.diffAzn))}\u00A0₼ ${listing.marketSignal.diffAzn < 0 ? "aşağı" : "yuxarı"}`}
                  {" · "}orta {formatThousands(listing.marketSignal.medianAzn)}{"\u00A0"}₼ · {listing.marketSignal.sampleSize} oxşar elan
                </p>
              </div>
            ) : !isPart ? (
              <p className="mt-3 text-xs leading-relaxed text-[#4A525E]">
                Bazar müqayisəsi üçün hələ kifayət qədər oxşar elan yoxdur.
              </p>
            ) : null}

            <div className="mt-5 space-y-2">
              {telPhone ? (
                <a href={`tel:${telPhone}`} className="btn-dark w-full justify-center py-3 flex">
                  Zəng et
                </a>
              ) : (
                <a href="#seller-contact" className="btn-dark w-full justify-center py-3 flex">
                  Satıcı ilə əlaqə
                </a>
              )}
              {whatsappPhone && (
                <a
                  href={`https://wa.me/${whatsappPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full justify-center py-3 flex"
                >
                  WhatsApp ilə yaz
                </a>
              )}
              {!isPart && <TestDriveButton listingId={listing.id} />}
              {!isPart && (
                <div className="pt-1">
                  <AddToCompareButton listingId={listing.id} />
                </div>
              )}
            </div>
          </div>

          {/* Trust card */}
          <div className="card space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{isPart ? "Məhsul etibar siqnalları" : "Avto-Bioqrafiya"}</h2>
              <TrustGauge score={listing.trustScore} size={52} />
            </div>

            <div className="space-y-3">
              {(isPart
                ? [
                    {
                      label: "OEM kodu",
                      ok: Boolean(listing.partOemCode?.trim()),
                      okText: listing.partOemCode?.trim() || "Daxil edilib",
                      failText: "Daxil edilməyib"
                    },
                    {
                      label: "SKU",
                      ok: Boolean(listing.partSku?.trim()),
                      okText: listing.partSku?.trim() || "Daxil edilib",
                      failText: "Opsional"
                    },
                    {
                      label: "Orijinallıq",
                      ok: Boolean(listing.partAuthenticity),
                      okText:
                        listing.partAuthenticity === "original"
                          ? "Orijinal (OE)"
                          : listing.partAuthenticity === "oem"
                            ? "OEM/Firma"
                            : listing.partAuthenticity === "aftermarket"
                              ? "Aftermarket"
                              : "Göstərilib",
                      failText: "Seçilməyib"
                    },
                    {
                      label: sellerVerificationLabel,
                      ok: listing.sellerVerified,
                      okText: "Doğrulandı",
                      failText: "Doğrulanmayıb"
                    },
                    {
                      label: "Media",
                      ok: listing.mediaComplete,
                      okText: "Tam",
                      failText: "Çatışmır"
                    }
                  ]
                : [
                    {
                      label: "VIN Nömrəsi",
                      ok: hasVinEntered,
                      okText: "Daxil edilib",
                      failText: "Daxil edilməyib"
                    },
                    {
                      label: sellerVerificationLabel,
                      ok: listing.sellerVerified,
                      okText: isSalonVehicleListing ? "Təsdiqlənmiş salon" : "Doğrulandı",
                      failText: isSalonVehicleListing ? "Admin yoxlaması gözlənilir" : "Doğrulanmayıb"
                    },
                    {
                      label: "Media Protokolu",
                      ok: listing.mediaComplete,
                      okText: "Tam",
                      failText: "Çatışmır"
                    },
                    {
                      label: "Servis Tarixçəsi",
                      ok: Boolean(listing.serviceHistorySummary),
                      okText: listing.serviceHistorySummary || "Mövcuddur",
                      failText: "Satıcıdan soruşun"
                    }
                  ]
              ).map((item) => (
                <div key={item.label} className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">{item.label}</span>
                  {item.ok ? (
                    <span className="badge-verified">{item.okText}</span>
                  ) : (
                    <span className={item.label === "SKU" && !item.ok ? "text-xs text-slate-400" : "badge-warning"}>
                      {item.failText}
                    </span>
                  )}
                </div>
              ))}

              {!isPart && listing.mileageFlagSeverity === "warning" && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-700">
                  {listing.mileageFlagMessage || "Yürüşdə kiçik uyğunsuzluq aşkar edilib. Almazdan əvvəl servis tarixçəsini yoxlayın."}
                </div>
              )}
              {!isPart && listing.mileageFlagSeverity === "high_risk" && (
                <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-700">
                  {listing.mileageFlagMessage || "Yürüşdə yüksək uyğunsuzluq aşkar edilib. Diqqətli olun."}
                </div>
              )}
              {listing.riskSummary && (
                <div className="rounded-xl border border-slate-900/10 bg-white/60 p-3 text-xs text-slate-600">
                  <strong>Risk xülasəsi:</strong> {listing.riskSummary}
                </div>
              )}
              {!isPart && (listing.vinInfoUrl || listing.vinDocumentRef) && (
                <div className="rounded-xl border border-slate-900/10 bg-white/60 p-3 text-xs text-slate-600">
                  <strong>VIN hesabatı:</strong>{" "}
                  {listing.vinInfoUrl ? (
                    <a href={listing.vinInfoUrl} target="_blank" rel="noopener noreferrer" className="text-[#0B5E87] hover:underline">
                      Hesabatı aç →
                    </a>
                  ) : (
                    listing.vinDocumentRef
                  )}
                </div>
              )}
              {(listing.serviceHistoryUrl || listing.serviceHistoryDocumentRef) && (
                <div className="rounded-xl border border-slate-900/10 bg-white/60 p-3 text-xs text-slate-600">
                  <strong>Servis tarixçəsi sənədi:</strong>{" "}
                  {listing.serviceHistoryUrl ? (
                    <a href={listing.serviceHistoryUrl} target="_blank" rel="noopener noreferrer" className="text-[#0B5E87] hover:underline">
                      Sənədi aç →
                    </a>
                  ) : (
                    listing.serviceHistoryDocumentRef
                  )}
                </div>
              )}
              {listing.lastVerifiedAt && (
                <p className="text-xs text-slate-400">
                  Son yoxlama: {new Date(listing.lastVerifiedAt).toLocaleString("az-AZ")}
                </p>
              )}
            </div>
          </div>

          {/* Seller profile card */}
          {!isOwner && (listing.dealerProfileId || sellerProfile) && (() => {
            const isDealer = isSalonVehicleListing;
            const profileHref = isDealer
              ? `/dealers/${listing.dealerProfileId}`
              : sellerProfile ? `/sellers/${sellerProfile.userId}` : null;
            const displayName = listing.sellerDisplayName
              ?? sellerProfile?.displayName
              ?? (isDealer ? "Avtomobil salonu" : "Satıcı");
            const sellerLabel = isDealer ? "Salon" : sellerProfile?.isStore ? "Mağaza" : "Fərdi satıcı";
            const labelColor = isDealer
              ? "bg-[#0B5E87]/10 text-[#0B5E87]"
              : sellerProfile?.isStore ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600";
            const count = sellerProfile?.activeListingCount;
            const city = sellerProfile?.city;
            const bio = sellerProfile?.storeDescription ?? sellerProfile?.bio;
            const logoUrl = isDealer ? null : (sellerProfile?.storeLogoUrl ?? sellerProfile?.avatarUrl);

            return (
              <div className="card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Satıcı haqqında</h2>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${labelColor}`}>
                    {sellerLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  {logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoUrl} alt={displayName} className="h-10 w-10 shrink-0 rounded-xl object-cover ring-2 ring-slate-100" />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B5E87] to-[#08415E] text-sm font-bold text-white">
                      {displayName.split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase() || "EK"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                    <p className="text-xs text-slate-400">
                      {count !== undefined ? `${count} aktiv elan` : ""}
                      {city ? (count !== undefined ? ` • ${city}` : city) : ""}
                    </p>
                  </div>
                </div>
                {bio && (
                  <p className="mt-3 line-clamp-2 text-xs text-slate-500 italic">{bio}</p>
                )}
                {profileHref && (
                  <Link
                    href={profileHref}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-900/10 bg-white/60 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                  >
                    Digər elanlarına bax →
                  </Link>
                )}
              </div>
            );
          })()}

          <ListingStatsPanel listingId={listing.id} initialStats={stats} />

          {/* VIN check resources */}
          {vinCheck && (
            <div className="card space-y-4 p-5">
              <div>
                <div className="flex items-center gap-2">
                  <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                  <h3 className="text-sm font-semibold text-slate-900">VIN Tarixçəsini Özünüz Yoxlayın</h3>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Bu avtomobil <span className="font-medium text-slate-700">{vinCheck.regionLabelAz}</span> mənşəlidir.
                  Aşağıdakı rəsmi xarici resurslara daxil olaraq tarixçəni müstəqil yoxlaya bilərsiniz.
                </p>
                <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-white/60 px-3 py-2">
                  <span className="select-all font-mono text-xs font-bold tracking-widest text-slate-700">{vinCheck.vin}</span>
                  <span className="ml-auto text-[10px] text-slate-400">VIN nömrəsini kopyalayın →</span>
                </div>
              </div>

              {/* Links */}
              <ul className="space-y-2">
                {vinCheck.links.map((link) => (
                  <li key={link.name}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start gap-3 rounded-xl border border-slate-900/10 bg-white/60 p-3 transition hover:border-[#0B5E87] hover:shadow-sm"
                    >
                      <svg className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#0B5E87]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                      </svg>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 group-hover:text-[#0B5E87]">{link.nameAz}</span>
                          {link.free ? (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">Pulsuz</span>
                          ) : (
                            <span className="rounded-full bg-white/65 px-1.5 py-0.5 text-[10px] text-slate-500">Ödənişli</span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs leading-snug text-slate-500">{link.descriptionAz}</p>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>

              {/* Disclaimer */}
              <p className="border-t border-slate-900/10 pt-3 text-[10px] leading-relaxed text-slate-400">
                EkoMobil bu xidmətlərlə heç bir şəriklik münasibətinə malik deyil və linklər yalnız məlumat məqsədi ilə verilir.
                Satınalmadan əvvəl müstəqil ekspert yoxlaması tövsiyə olunur.
              </p>
            </div>
          )}

          <div className="card sticky bottom-4 p-4 shadow-card">
            <div className="mb-2 text-sm font-semibold text-slate-900">Sürətli əməliyyat</div>
            <div className="grid gap-2">
              {isOwner && (
                <div className="space-y-2">
                  {isPart ? (
                    <OwnerEditPartListingButton
                      listingId={listing.id}
                      title={listing.title}
                      description={listing.description}
                      city={listing.city}
                      priceAzn={listing.priceAzn}
                      partCategory={listing.partCategory}
                      partSubcategory={listing.partSubcategory}
                      partName={listing.model}
                      partBrand={listing.partBrand}
                      partCondition={listing.partCondition}
                      partAuthenticity={listing.partAuthenticity}
                      partOemCode={listing.partOemCode}
                      partSku={listing.partSku}
                      partQuantity={listing.partQuantity}
                      partCompatibility={listing.partCompatibility}
                    />
                  ) : (
                    <OwnerEditListingButton
                      listingId={listing.id}
                      title={listing.title}
                      description={listing.description}
                      make={listing.make}
                      model={listing.model}
                      year={listing.year}
                      mileageKm={listing.mileageKm}
                      city={listing.city}
                      priceAzn={listing.priceAzn}
                      vin={listing.vin}
                      fuelType={listing.fuelType}
                      engineType={listing.engineType}
                      transmission={listing.transmission}
                      bodyType={listing.bodyType}
                      driveType={listing.driveType}
                      color={listing.color}
                      condition={listing.condition}
                      engineVolumeCc={listing.engineVolumeCc}
                      interiorMaterial={listing.interiorMaterial}
                      hasSunroof={listing.hasSunroof}
                      creditAvailable={listing.creditAvailable}
                      barterAvailable={listing.barterAvailable}
                      seatHeating={listing.seatHeating}
                      seatCooling={listing.seatCooling}
                      camera360={listing.camera360}
                      parkingSensors={listing.parkingSensors}
                      adaptiveCruise={listing.adaptiveCruise}
                      laneAssist={listing.laneAssist}
                      ownersCount={listing.ownersCount}
                      hasServiceBook={listing.hasServiceBook}
                      hasRepairHistory={listing.hasRepairHistory}
                      vinInfoUrl={listing.vinInfoUrl}
                      vinDocumentRef={listing.vinDocumentRef}
                      serviceHistoryUrl={listing.serviceHistoryUrl}
                      serviceHistoryDocumentRef={listing.serviceHistoryDocumentRef}
                    />
                  )}
                  <BoostListingButton
                    listingId={listing.id}
                    currentPlan={listing.planType ?? "free"}
                    listingPriceAzn={listing.priceAzn}
                  />
                  <OwnerListingLifecycleActions
                    listingId={listing.id}
                    status={listing.status}
                    variant="stack"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <section className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="card p-6">
          <h2 className="font-semibold text-slate-900">Qərar dəstəyi</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-white/60 p-4">
              <div className="text-xs uppercase tracking-wider text-slate-400">Likvidlik</div>
              <div className="mt-2 text-sm font-semibold text-slate-900">
                {listing.trustScore >= 85 ? "Yüksək" : listing.trustScore >= 70 ? "Orta" : "Aşağı"}
              </div>
            </div>
            <div className="rounded-2xl bg-white/60 p-4">
              <div className="text-xs uppercase tracking-wider text-slate-400">Bazara uyğunluq</div>
              <div className="mt-2 text-sm font-semibold text-slate-900">
                {listing.marketSignal ? MARKET_TIER_LABEL[listing.marketSignal.tier] : "Data azdır"}
              </div>
            </div>
            <div className="rounded-2xl bg-white/60 p-4">
              <div className="text-xs uppercase tracking-wider text-slate-400">Etibar xalı</div>
              <div className="mt-2 text-sm font-semibold text-slate-900">{listing.trustScore}/100</div>
            </div>
          </div>
        </div>

        <div id="seller-contact" className="card scroll-mt-24 p-6">
          <h2 className="font-semibold text-slate-900">Satıcıya sorğu göndər</h2>
          <p className="mt-2 text-sm text-slate-500">
            Telefon/WhatsApp vasitəsilə birbaşa əlaqə mümkün olmadıqda bu formdan istifadə edin.
          </p>
          <div className="mt-4">
            <LeadCaptureForm listingId={listing.id} />
          </div>
        </div>

        {!isOwner && (
          <div className="glass-panel p-6">
            <h2 className="font-semibold text-slate-900">Təhlükəsizlik</h2>
            <p className="mt-2 text-sm text-slate-600">
              Saxta, aldadıcı və ya qanunsuz elan gördünüzsə, bildirin. Ciddi hallarda məlumatlar qanuni qaydada
              hüquq-mühafizə orqanlarına təqdim oluna bilər.
            </p>
            <div className="mt-4">
              <ReportListingButton
                listingId={listing.id}
                listingTitle={listing.title}
                reportedUserId={listing.ownerUserId ?? listing.dealerOwnerUserId}
              />
            </div>
          </div>
        )}
      </section>

      {related.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="section-title">Bənzər elanlar</h2>
              <p className="section-subtitle">Bu modelə və şəhərə uyğun alternativlər</p>
            </div>
            <Link href={isPart ? "/parts" : "/listings"} className="btn-secondary text-sm">Hamısına bax</Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {related.map((item) => (
              <ListingCard key={item.id} listing={item} variant="premium" />
            ))}
          </div>
        </section>
      )}

      <ListingFloatingCta
        title={listing.title}
        subtitle={isPart ? `${listing.city} • ${listing.year}` : buildVehicleListingSubtitle({
          year: listing.year,
          mileageKm: listing.mileageKm,
          fuelType: listing.fuelType,
          city: listing.city,
          color: listing.color
        })}
        priceAzn={listing.priceAzn}
        city={listing.city}
        year={listing.year}
        telPhone={telPhone}
        whatsappPhone={whatsappPhone}
        isPart={isPart}
      />
    </div>
  );
}
