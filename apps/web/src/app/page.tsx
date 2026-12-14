import Link from "next/link";
import { Fragment } from "react";
import { ArrowRight, BarChart3, Camera, Package, Search, ShieldCheck, Sparkles, Wallet, Wrench, ZoomIn } from "lucide-react";
import { ListingCard, ListingCardData } from "@/components/listings/listing-card";
import { ListingPhoto } from "@/components/listings/listing-photo";
import {
  HomeTopAdSlot,
  HomeMidAdSlot,
  HomeListingsNativeAd,
  HomeBottomAdSlot
} from "@/components/home/home-ad-slots";
import { CAR_MAKES } from "@/lib/car-data";
import { getActiveListingCount, listListings } from "@/server/listing-store";
import { getAdSlotsConfig, getHomeContentConfig } from "@/server/system-settings-store";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/" }
};

// Ana səhifə admin paneldən idarə olunur — hər dəfə DB-dən oxuyur ki,
// admin dəyişikliyi anında görünsün. `revalidatePath` ilə birlikdə bu
// həm sürəti, həm real-time yeniləməni təmin edir.
export const dynamic = "force-dynamic";

function toCardData(item: {
  id: string; title: string; priceAzn: number; city: string; year: number;
  mileageKm: number; fuelType: string; transmission: string; trustScore: number;
  vinVerified: boolean; sellerVerified: boolean; mediaComplete: boolean;
  imageUrl?: string;
  vinProvided?: boolean; creditAvailable?: boolean; barterAvailable?: boolean;
  priceInsight?: string; mileageFlagSeverity?: string; planType?: "free" | "standard" | "vip";
  marketSignal?: ListingCardData["marketSignal"]
}): ListingCardData {
  return {
    id: item.id, title: item.title, priceAzn: item.priceAzn, city: item.city,
    year: item.year, mileageKm: item.mileageKm, fuelType: item.fuelType,
    transmission: item.transmission, trustScore: item.trustScore,
    vinVerified: item.vinVerified, sellerVerified: item.sellerVerified,
    imageUrl: item.imageUrl,
    vinProvided: item.vinProvided,
    mediaComplete: item.mediaComplete,
    creditAvailable: item.creditAvailable,
    barterAvailable: item.barterAvailable,
    priceInsight: item.priceInsight as ListingCardData["priceInsight"],
    marketSignal: item.marketSignal,
    mileageFlagSeverity: item.mileageFlagSeverity as ListingCardData["mileageFlagSeverity"],
    planType: item.planType
  };
}

const QUICK_FILTERS = [
  { label: "VIN daxil edilib", href: "/listings?vinProvided=1" },
  { label: "Kreditlə", href: "/listings?creditAvailable=1" },
  { label: "Barter", href: "/listings?barterAvailable=1" },
  { label: "Elektrik", href: "/listings?fuelType=Elektrik" },
  { label: "15 000 ₼-dək", href: "/listings?maxPrice=15000" }
];

const TRUST_POINTS = [
  { icon: ShieldCheck, title: "VIN və etibar xalı", text: "Tarixçə, yürüş və satıcı təsdiqi bir xalda" },
  { icon: BarChart3, title: "Bazar qiyməti", text: "Oxşar elanlarla müqayisə, bir baxışda" },
  { icon: Camera, title: "8 bucaqlı foto protokolu", text: "Hər tərəf, salon, odometr, mühərrik" },
  { icon: Wallet, title: "Kredit və barter", text: "Uyğun elanları bir toxunuşla süz" }
];

const SERVICES = [
  { icon: ZoomIn, title: "Ekspertiza", text: "Almadan əvvəl müstəqil yoxlama", href: "/services?category=expertise" },
  { icon: Wrench, title: "Servis və ustalar", text: "Reytinqli servislər, açıq qiymətlər", href: "/services?category=service_center" },
  { icon: Package, title: "Ehtiyat hissələri", text: "Mağazalar və fərdi satıcılar", href: "/parts" },
  { icon: Sparkles, title: "Detailing", text: "Yuma, cilalama, salon təmizliyi", href: "/services?category=car_wash" }
];

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 30 }, (_, i) => CURRENT_YEAR - i);

export default async function HomePage() {
  const [listingsResult, activeCount, adSlotsConfig, homeContent] = await Promise.all([
    listListings({ page: 1, pageSize: 8, sort: "recent" }),
    getActiveListingCount(),
    getAdSlotsConfig(),
    getHomeContentConfig()
  ]);
  const featuredCards = listingsResult.items.map(toCardData);
  const heroListing = featuredCards.find((c) => c.imageUrl);
  const heroSlide = homeContent.slides[0];

  return (
    <div>
      {/* ── Hero: tünd səhnə + strukturlu axtarış ───────────────────────── */}
      <section className="relative overflow-hidden bg-[#0B0F14] text-[#F4F2EE]">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 640"
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.16]"
        >
          <path d="M1500 120H1060q-40 0-60 30l-70 110q-20 30-60 30H640q-50 0-50 50v90q0 40 40 40h300q40 0 60 34l40 70q20 36 60 36h410" fill="none" stroke="#4DB8E8" strokeWidth="2" strokeDasharray="2 10" />
          <path d="M-40 560h420q40 0 60-30l40-60q20-30 60-30h120" fill="none" stroke="#4DB8E8" strokeWidth="2" strokeDasharray="2 10" />
        </svg>

        <div className="relative mx-auto flex max-w-7xl flex-wrap items-center gap-12 px-4 pb-14 pt-12 sm:px-6 lg:px-8 lg:pt-16">
          <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
            <p className="font-data text-[13px] tracking-[0.12em] text-[#4DB8E8]">
              AZƏRBAYCANIN ŞƏFFAF AVTOMOBİL BAZARI
              {activeCount > 0 && <> · {activeCount.toLocaleString("az-AZ")} AKTİV ELAN</>}
            </p>
            <h1 className="font-display text-[2.6rem] font-extrabold leading-[1.02] sm:text-6xl" style={{ textWrap: "balance" }}>
              Maşını tanı. <span className="text-[#4DB8E8]">Sonra qərar ver.</span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-[#B9C0CA]">
              VIN tarixçəsi, etibar xalı və bazar qiyməti göstəricisi hər elanın içində. Zəng etməmişdən əvvəl hər şeyi bil.
            </p>

            <form
              action="/listings"
              method="get"
              aria-label="Avtomobil axtarışı"
              className="grid grid-cols-2 gap-2 rounded-[20px] bg-[#F4F2EE] p-2 text-[#0B0F14] md:grid-cols-4"
            >
              <label className="flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-white px-4 py-2.5">
                <span className="text-xs uppercase tracking-wide text-[#4A525E]">Marka</span>
                <select name="make" defaultValue="" className="w-full min-w-0 bg-transparent text-base font-semibold outline-none">
                  <option value="">Bütün markalar</option>
                  {CAR_MAKES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-white px-4 py-2.5">
                <span className="text-xs uppercase tracking-wide text-[#4A525E]">Model</span>
                <input name="model" placeholder="Hamısı" className="w-full min-w-0 bg-transparent text-base font-semibold outline-none placeholder:text-[#4A525E]" />
              </label>
              <label className="flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-white px-4 py-2.5">
                <span className="text-xs uppercase tracking-wide text-[#4A525E]">Qiymət, ₼-dək</span>
                <input name="maxPrice" inputMode="numeric" pattern="[0-9]*" placeholder="istənilən" className="font-data w-full min-w-0 bg-transparent text-base font-bold outline-none placeholder:font-sans placeholder:font-normal placeholder:text-[#4A525E]" />
              </label>
              <label className="flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-white px-4 py-2.5">
                <span className="text-xs uppercase tracking-wide text-[#4A525E]">İl, -dən</span>
                <select name="minYear" defaultValue="" className="font-data w-full min-w-0 bg-transparent text-base font-bold outline-none">
                  <option value="">istənilən</option>
                  {YEAR_OPTIONS.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="btn-dark col-span-full min-h-[56px] text-base">
                <Search className="h-[18px] w-[18px]" strokeWidth={2.2} aria-hidden="true" />
                Axtar
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {QUICK_FILTERS.map((f) => (
                <Link key={f.href} href={f.href} className="chip chip-dark">{f.label}</Link>
              ))}
            </div>
          </div>

          <div className={`relative min-w-0 flex-[1_1_380px] ${heroListing ? "" : "hidden lg:block"}`}>
            {heroListing ? (
              <Link
                href={`/listings/${heroListing.id}`}
                className="group relative block aspect-[4/3.4] overflow-hidden rounded-[28px] bg-[#161B22]"
              >
                <ListingPhoto
                  src={heroListing.imageUrl!}
                  alt={heroListing.title}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 520px"
                  className="transition duration-500 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-[#0B0F14]/95 to-transparent p-5 pt-16">
                  <div className="min-w-0">
                    <p className="font-data text-xs tracking-[0.12em] text-[#4DB8E8]">TƏZƏ ELAN</p>
                    <p className="line-clamp-1 text-[15px] text-[#D5DAE0]">{heroListing.title}</p>
                    <p className="font-data text-[28px] font-bold">{heroListing.priceAzn.toLocaleString("az-AZ")} ₼</p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#4DB8E8] text-[#0B0F14]">
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ) : (
              <div
                className="relative aspect-[4/3.4] overflow-hidden rounded-[28px] bg-[#161B22] bg-cover bg-center"
                style={heroSlide?.imageUrl ? { backgroundImage: `url(${heroSlide.imageUrl})` } : undefined}
                role="img"
                aria-label="Avtomobil"
              >
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0B0F14]/95 to-transparent p-5 pt-16">
                  <p className="font-data text-xs tracking-[0.12em] text-[#4DB8E8]">İLK ELANLAR QƏBUL OLUNUR</p>
                  <p className="mt-1 text-lg font-semibold">Avtomobilini indi yerləşdir, ilk alıcılar səni görsün.</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="relative border-t border-[#1E242C]">
          <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
            {TRUST_POINTS.map((p) => (
              <div key={p.title} className="flex items-start gap-3.5">
                <p.icon className="mt-0.5 h-7 w-7 shrink-0 text-[#4DB8E8]" strokeWidth={1.6} aria-hidden="true" />
                <div>
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-sm text-[#9AA3AE]">{p.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <HomeTopAdSlot config={adSlotsConfig} />

      {/* ── Təzə elanlar ───────────────────────────────────────────────── */}
      <section id="featured" className="mx-auto max-w-7xl px-4 pb-8 pt-16 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Bu gün yeni</p>
            <h2 className="section-title mt-1.5 sm:text-4xl">{homeContent.featuredTitle}</h2>
            {homeContent.featuredSubtitle && <p className="section-subtitle">{homeContent.featuredSubtitle}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/listings" className="chip chip-active">Hamısı</Link>
            {homeContent.categories.slice(0, 5).map((c) => (
              <Link key={c.id} href={c.href} className="chip">
                {c.label}
                {c.badge && <span className="font-data rounded bg-[#FF6B2C] px-1.5 text-[10px] font-bold text-[#0B0F14]">{c.badge}</span>}
              </Link>
            ))}
          </div>
        </div>

        {featuredCards.length > 0 ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featuredCards.map((listing, idx) => (
              <Fragment key={listing.id}>
                <ListingCard listing={listing} />
                {idx === 3 && <HomeListingsNativeAd config={adSlotsConfig} />}
              </Fragment>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-start gap-5 rounded-[24px] border border-dashed border-[#CFC9BE] bg-white p-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-xl font-bold">İlk elanı sən yerləşdir</p>
              <p className="mt-1 text-[#4A525E]">Elanlar burada görünəcək. İlk satıcılar ön sırada olur.</p>
            </div>
            <Link href="/publish" className="btn-primary">Elan yerləşdir</Link>
          </div>
        )}

        <div className="mt-6 flex justify-center">
          <Link href="/listings" className="btn-secondary">
            Bütün elanlar
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <HomeMidAdSlot config={adSlotsConfig} />

      {/* ── Satıcı bloku ───────────────────────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-10 rounded-[32px] bg-[#0B0F14] p-8 text-[#F4F2EE] sm:p-12">
          <div className="flex min-w-0 flex-[999_1_420px] flex-col gap-5">
            <p className="font-data text-[13px] tracking-[0.12em] text-[#4DB8E8]">SATICI ÜÇÜN</p>
            <h2 className="font-display text-3xl font-bold leading-[1.08] sm:text-[2.5rem]">{homeContent.sellCtaTitle}</h2>
            <p className="max-w-lg text-[17px] leading-relaxed text-[#B9C0CA]">{homeContent.sellCtaText}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/sell" className="btn-primary min-h-[52px] px-6">Maşınım neçəyə gedər?</Link>
              <Link href="/publish" className="btn-ghost-dark min-h-[52px] px-6">Elan yerləşdir</Link>
            </div>
          </div>
          <ol className="flex min-w-0 flex-[1_1_320px] flex-col gap-3">
            {[
              "Markanı, ili və VIN-i daxil et",
              "8 bucaqdan şəkil çək, salon və odometri əlavə et",
              "Qiyməti bazar göstəricisinə görə seç, dərc et"
            ].map((step, i) => (
              <li key={step} className="flex items-center gap-4 rounded-2xl bg-[#161B22] px-5 py-4">
                <span className="font-data text-[22px] font-bold text-[#4DB8E8]">{String(i + 1).padStart(2, "0")}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Servislər ─────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-4 sm:px-6 lg:px-8">
        <h2 className="section-title mb-6">Maşın aldın. Sonra?</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="group flex flex-col gap-3 rounded-[20px] border border-[#E4E0D8] bg-white p-6 transition-colors hover:border-[#0B0F14]"
            >
              <s.icon className="h-7 w-7 text-[#0B0F14]" strokeWidth={1.6} aria-hidden="true" />
              <span className="text-[17px] font-semibold">{s.title}</span>
              <span className="text-sm text-[#4A525E]">{s.text}</span>
            </Link>
          ))}
        </div>
      </section>

      <HomeBottomAdSlot config={adSlotsConfig} />
    </div>
  );
}
