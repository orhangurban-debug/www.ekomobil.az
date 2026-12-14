import Link from "next/link";
import { Fragment } from "react";
import type { Metadata } from "next";
import { CarFront } from "lucide-react";
import { ListingCard } from "@/components/listings/listing-card";
import { NativeAdCard, AdBanner } from "@/components/ads/ad-banner";
import { ListingsFiltersPanel } from "@/components/listings/listings-filters-panel";
import { PageHero } from "@/components/ui/page-hero";
import { listListings } from "@/server/listing-store";
import { getAdSlotsConfig } from "@/server/system-settings-store";
import { getAdSlotById } from "@/lib/ad-slots-config";
import { parseListingSearchParams } from "@/lib/listing-search-params";
import { formatThousands } from "@/lib/format-mileage";

export const metadata: Metadata = {
  title: "Bütün elanlar",
  description: "Azərbaycanda satılan avtomobilləri filtr və axtarışla tapın. VIN mövcudluğu, qiymət və şəhər üzrə elanları müqayisə edin.",
  alternates: {
    canonical: "/listings"
  }
};

const sortOptions: Array<{
  value: "trust_desc" | "price_asc" | "price_desc" | "year_desc" | "mileage_asc" | "recent";
  label: string;
}> = [
  { value: "trust_desc", label: "Etibar: yüksəkdən aşağı" },
  { value: "price_asc", label: "Qiymət: ucuzdan bahalıya" },
  { value: "price_desc", label: "Qiymət: bahalıdan ucuza" },
  { value: "year_desc", label: "İl: yenidən köhnəyə" },
  { value: "mileage_asc", label: "Yürüş: azdan çoxa" },
  { value: "recent", label: "Ən yenilər" }
];

function chipHref(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
  value?: string
): string {
  const params = new URLSearchParams();
  for (const [k, rawValue] of Object.entries(searchParams)) {
    if (k === key || rawValue === undefined) continue;
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) params.append(k, item);
    } else {
      params.set(k, rawValue);
    }
  }
  if (value) params.set(key, value);
  const query = params.toString();
  return query ? `/listings?${query}` : "/listings";
}

function pageHref(searchParams: Record<string, string | string[] | undefined>, page: number): string {
  const params = new URLSearchParams();
  for (const [k, rawValue] of Object.entries(searchParams)) {
    if (k === "page" || rawValue === undefined) continue;
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) params.append(k, item);
    } else {
      params.set(k, rawValue);
    }
  }
  params.set("page", String(page));
  return `/listings?${params.toString()}`;
}

export default async function ListingsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = parseListingSearchParams(params);
  const [result, adSlotsConfig] = await Promise.all([listListings(query), getAdSlotsConfig()]);
  const listingsInlineAd = getAdSlotById(adSlotsConfig, "listings-inline");
  const listingsBottomAd = getAdSlotById(adSlotsConfig, "listings-bottom");
  const activeChips = [
    query.city && query.city !== "Hamısı" ? { label: query.city, href: chipHref(params, "city") } : null,
    query.make && query.make !== "Hamısı" ? { label: query.make, href: chipHref(params, "make") } : null,
    query.model && query.model !== "Hamısı" ? { label: query.model, href: chipHref(params, "model") } : null,
    query.bodyType ? { label: query.bodyType, href: chipHref(params, "bodyType") } : null,
    query.fuelType ? { label: query.fuelType, href: chipHref(params, "fuelType") } : null,
    query.engineType ? { label: `Mühərrik: ${query.engineType}`, href: chipHref(params, "engineType") } : null,
    query.interiorMaterial ? { label: query.interiorMaterial, href: chipHref(params, "interiorMaterial") } : null,
    query.hasSunroof ? { label: "Lyuk", href: chipHref(params, "hasSunroof") } : null,
    query.creditAvailable ? { label: "Kredit", href: chipHref(params, "creditAvailable") } : null,
    query.barterAvailable ? { label: "Barter", href: chipHref(params, "barterAvailable") } : null,
    query.vinProvided ? { label: "VIN daxil edilib", href: chipHref(params, "vinProvided") } : null,
    query.seatHeating ? { label: "Oturacaq isidilməsi", href: chipHref(params, "seatHeating") } : null,
    query.seatCooling ? { label: "Oturacaq soyudulması", href: chipHref(params, "seatCooling") } : null,
    query.camera360 ? { label: "360 kamera", href: chipHref(params, "camera360") } : null,
    query.parkingSensors ? { label: "Park sensoru", href: chipHref(params, "parkingSensors") } : null,
    query.adaptiveCruise ? { label: "Adaptiv kruiz", href: chipHref(params, "adaptiveCruise") } : null,
    query.laneAssist ? { label: "Zolaq köməkçisi", href: chipHref(params, "laneAssist") } : null,
    query.maxOwnersCount ? { label: `Sahib ≤ ${query.maxOwnersCount}`, href: chipHref(params, "maxOwnersCount") } : null,
    query.hasServiceBook ? { label: "Servis kitabçası", href: chipHref(params, "hasServiceBook") } : null,
    query.hasRepairHistory ? { label: "Təmir tarixçəsi", href: chipHref(params, "hasRepairHistory") } : null,
    query.sellerType ? { label: query.sellerType === "dealer" ? "Salon" : "Fərdi", href: chipHref(params, "sellerType") } : null,
    query.vinVerified ? { label: "VIN doğrulanmış", href: chipHref(params, "vinVerified") } : null,
    query.sellerVerified ? { label: "Satıcı doğrulanmış", href: chipHref(params, "sellerVerified") } : null
  ].filter(Boolean) as Array<{ label: string; href: string }>;

  const quickChips: Array<{ key: string; value: string; label: string; active: boolean }> = [
    { key: "transmission", value: "Avtomat", label: "Avtomat", active: query.transmission === "Avtomat" },
    { key: "creditAvailable", value: "1", label: "Kreditə uyğun", active: Boolean(query.creditAvailable) },
    { key: "vinProvided", value: "1", label: "VIN daxil edilib", active: Boolean(query.vinProvided) },
    { key: "sellerVerified", value: "1", label: "Təsdiqli satıcı", active: Boolean(query.sellerVerified) },
    { key: "sellerType", value: "dealer", label: "Salondan", active: query.sellerType === "dealer" },
    { key: "fuelType", value: "Hibrid", label: "Hibrid", active: query.fuelType === "Hibrid" }
  ];

  return (
    <div>
      <PageHero
        icon={CarFront}
        title="Bütün elanlar"
        subtitle={`${formatThousands(result.total)} avtomobil elanı`}
        variant="dark"
      />

      <div className="mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-8 lg:flex-row">
        {/* Sidebar filters */}
        <aside className="w-full shrink-0 lg:w-72">
          <ListingsFiltersPanel initialQuery={query} sortOptions={sortOptions} basePath="/listings" />
        </aside>

        {/* Listings grid */}
        <div className="flex-1">
          {/* Tez filtrlər: bir toxunuşla aç/bağla */}
          <nav aria-label="Tez filtrlər" className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {quickChips.map((chip) => (
              <Link
                key={chip.key + chip.value}
                href={chipHref(params, chip.key, chip.active ? undefined : chip.value)}
                aria-pressed={chip.active}
                className={`chip shrink-0 ${chip.active ? "chip-active" : ""}`}
              >
                {chip.label}
              </Link>
            ))}
          </nav>

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="font-data text-sm text-[#4A525E]">
              <span className="font-bold text-[#0B0F14]">{formatThousands(result.total)}</span> elan
            </p>
            {activeChips.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activeChips.map((chip) => (
                  <Link
                    key={chip.label}
                    href={chip.href}
                    className="chip gap-1.5 border-[#0B0F14] text-[#0B0F14]"
                    aria-label={`${chip.label} filtrini sil`}
                  >
                    {chip.label} <span aria-hidden="true">×</span>
                  </Link>
                ))}
                <Link href="/listings" className="chip">Hamısını sil</Link>
              </div>
            )}
          </div>

          {result.items.length === 0 ? (
            <div className="rounded-[28px] bg-[#0B0F14] p-8 text-[#F4F2EE] sm:p-10">
              <p className="eyebrow text-[#4DB8E8]">0 nəticə</p>
              <h2 className="font-display mt-3 text-2xl font-semibold">{activeChips.length > 0 ? "Bu filtrlərə uyğun elan hələ yoxdur" : "Hələ aktiv elan yoxdur"}</h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#B9C0CA]">
                {activeChips.length > 0
                  ? "Filtrləri genişləndirin və ya axtarışı saxlayın: sonra bir kliklə geri qayıdarsınız."
                  : "Platforma yenidir və ilk elanlar qəbul olunur. Maşınınız varsa, əvvəlcə onun bazar qiymətini öyrənin."}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {activeChips.length > 0 && <Link href="/listings" className="btn-primary">Filtrləri sıfırla</Link>}
                <Link href="/sell" className={activeChips.length > 0 ? "btn-ghost-dark" : "btn-primary"}>
                  Maşınım neçəyə gedər?
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {result.items.map((listing, idx) => (
                <Fragment key={listing.id}>
                  <ListingCard listing={listing} variant="premium" />
                  {/* Hər 6 kartdan sonra native ad */}
                  {(idx + 1) % 6 === 0 && idx < result.items.length - 1 && listingsInlineAd?.enabled && (
                    <NativeAdCard key={`ad-${idx}`} slotConfig={listingsInlineAd} />
                  )}
                </Fragment>
              ))}
            </div>
          )}

          {/* Leaderboard banner — pagination üstü */}
          {result.items.length > 0 && listingsBottomAd?.enabled && (
            <div className="mt-8">
              <AdBanner size="leaderboard" slotConfig={listingsBottomAd} />
            </div>
          )}

          {result.total > result.pageSize && (
          <nav aria-label="Səhifələr" className="mt-10 flex items-center justify-center gap-2">
            <Link
              href={query.page > 1 ? pageHref(params, query.page - 1) : "#"}
              className={`btn-secondary px-4 py-2 text-sm ${query.page <= 1 ? "pointer-events-none opacity-50" : ""}`}
            >
              ← Əvvəlki
            </Link>
            <span className="font-data rounded-lg bg-[#0B0F14] px-4 py-2 text-sm font-semibold text-[#F4F2EE]" aria-current="page">{result.page}</span>
            <Link
              href={
                result.total > result.page * result.pageSize
                  ? pageHref(params, result.page + 1)
                  : "#"
              }
              className={`btn-secondary px-4 py-2 text-sm ${
                result.total <= result.page * result.pageSize ? "pointer-events-none opacity-50" : ""
              }`}
            >
              Növbəti →
            </Link>
          </nav>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
