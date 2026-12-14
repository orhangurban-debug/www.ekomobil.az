import Link from "next/link";
import { ListingPhoto } from "@/components/listings/listing-photo";
import { AddToCompareButton } from "@/components/compare/add-to-compare-button";
import { FavoriteButton } from "@/components/user/favorite-button";
import { formatMileageKm, formatThousands } from "@/lib/format-mileage";
import { TrustGauge } from "@/components/ui/telemetry";
import { estimateCredit } from "@/lib/credit-estimate";
import { isPositiveTier, MARKET_TIER_LABEL, type MarketSignal } from "@/lib/market-price";

export interface ListingCardData {
  id: string;
  title: string;
  priceAzn: number;
  city: string;
  year: number;
  mileageKm: number;
  fuelType: string;
  transmission: string;
  imageUrl?: string;
  trustScore: number;
  vinVerified: boolean;
  vinProvided?: boolean;
  sellerVerified: boolean;
  mediaComplete: boolean;
  mileageFlagSeverity?: "info" | "warning" | "high_risk";
  priceInsight?: "below_market" | "market_rate" | "above_market";
  marketSignal?: MarketSignal;
  planType?: "free" | "standard" | "vip";
  listingKind?: "vehicle" | "part";
  partCategory?: string;
  partBrand?: string;
  partCondition?: "new" | "used" | "refurbished";
  partAuthenticity?: "original" | "oem" | "aftermarket";
  partQuantity?: number;
  partOemCode?: string;
  partSku?: string;
  creditAvailable?: boolean;
  barterAvailable?: boolean;
  ownerUserId?: string;
  sellerDisplayName?: string;
  sellerType?: "private" | "dealer";
}

const MONTHLY_ASSUMPTION = "20% ilkin ödəniş, 36 ay, illik 18%";

function CarPlaceholder({ title, year }: { title: string; year: number }) {
  const makeWord = title.split(" ")[0] ?? "";
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#161B22] text-[#F4F2EE]">
      <svg width="96" height="40" viewBox="0 0 96 40" fill="none" aria-hidden="true">
        <path d="M6 30q2-9 12-11l10-9q4-3 9-3h18q6 0 10 4l9 8q11 2 13 11v4H6z" stroke="#4DB8E8" strokeWidth="2" strokeDasharray="4 4" />
        <circle cx="24" cy="34" r="5" stroke="#4DB8E8" strokeWidth="2" />
        <circle cx="72" cy="34" r="5" stroke="#4DB8E8" strokeWidth="2" />
      </svg>
      <span className="font-display text-sm font-bold uppercase tracking-wide">{makeWord}</span>
      <span className="font-data text-xs text-[#9AA3AE]">{year}</span>
    </div>
  );
}

function PlanTag({ planType }: { planType?: "free" | "standard" | "vip" }) {
  if (!planType || planType === "free") return null;
  return (
    <span className="font-data rounded-lg bg-[#0B0F14] px-2 py-1 text-[11px] font-bold tracking-wide text-[#4DB8E8]">
      {planType === "vip" ? "VIP" : "İRƏLİ"}
    </span>
  );
}

const PIN_ICON = (
  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

/** `variant` köhnə çağırışlarla uyğunluq üçün saxlanılır; Telemetriyada hər iki variant eyni görünür. */
export function ListingCard({ listing }: { listing: ListingCardData; variant?: "default" | "premium" }) {
  const isPart = listing.listingKind === "part";
  const positiveSignal = listing.marketSignal && isPositiveTier(listing.marketSignal.tier) ? listing.marketSignal : undefined;
  const monthly =
    listing.creditAvailable && listing.priceAzn > 0
      ? estimateCredit({ priceAzn: listing.priceAzn, downPaymentAzn: listing.priceAzn * 0.2, annualRatePct: 18, months: 36 }).monthlyAzn
      : 0;
  const partConditionLabel =
    listing.partCondition === "new"
      ? "Yeni"
      : listing.partCondition === "used"
        ? "İşlənmiş"
        : listing.partCondition === "refurbished"
          ? "Bərpa olunmuş"
          : null;
  const partAuthenticityLabel =
    listing.partAuthenticity === "original"
      ? "Orijinal"
      : listing.partAuthenticity === "oem"
        ? "OEM/Firma"
        : listing.partAuthenticity === "aftermarket"
          ? "Aftermarket"
          : null;
  const isPromoted = listing.planType === "vip" || listing.planType === "standard";

  return (
    <Link
      href={`/listings/${listing.id}`}
      className={`group flex flex-col overflow-hidden rounded-[20px] border bg-white text-[#0B0F14] transition-colors duration-200 hover:border-[#0B0F14] ${
        isPromoted ? "border-[#0B0F14]/40" : "border-[#E4E0D8]"
      }`}
    >
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-[#E9E5DD]">
        {listing.imageUrl ? (
          <ListingPhoto
            src={listing.imageUrl}
            alt={listing.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 320px"
            className="object-cover object-center transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <CarPlaceholder title={listing.title} year={listing.year} />
        )}
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <FavoriteButton listingId={listing.id} />
          <PlanTag planType={listing.planType} />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="line-clamp-2 text-base font-semibold leading-snug">{listing.title}</h3>
          {!isPart && <TrustGauge score={listing.trustScore} />}
        </div>

        {isPart ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#4A525E]">
            {listing.partCategory && <span className="badge-neutral">{listing.partCategory}</span>}
            {listing.partBrand && <span>{listing.partBrand}</span>}
            {partConditionLabel && <span>{partConditionLabel}</span>}
            {partAuthenticityLabel && <span>{partAuthenticityLabel}</span>}
            {listing.partOemCode && <span className="font-data">{listing.partOemCode}</span>}
            {listing.partQuantity !== undefined && (
              <span className={listing.partQuantity > 0 ? "font-medium text-[#0B5E87]" : "font-medium text-[#C2410C]"}>
                {listing.partQuantity > 0 ? `Stok: ${listing.partQuantity}` : "Stokda yoxdur"}
              </span>
            )}
            <span className="flex items-center gap-1">{PIN_ICON}{listing.city}</span>
          </div>
        ) : (
          <p className="font-data text-[13px] leading-relaxed text-[#4A525E]">
            {listing.year} · {formatMileageKm(listing.mileageKm)} · {listing.fuelType} · {listing.transmission}
          </p>
        )}

        <div className="flex items-baseline justify-between gap-2">
          <span className="font-data text-2xl font-bold tracking-tight">
            {formatThousands(listing.priceAzn)}{"\u00A0"}₼
          </span>
          <span className="flex items-center gap-1 text-[13px] text-[#4A525E]">{!isPart && PIN_ICON}{!isPart && listing.city}</span>
        </div>

        {!isPart && (positiveSignal || monthly > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px]">
            {positiveSignal ? (
              <span className="flex items-center gap-1.5 font-semibold text-[#0B5E87]">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#0B5E87]" />
                {MARKET_TIER_LABEL[positiveSignal.tier]}
                {positiveSignal.diffAzn < 0 && (
                  <span className="font-data font-normal text-[#4A525E]">
                    −{formatThousands(Math.abs(positiveSignal.diffAzn))}{"\u00A0"}₼
                  </span>
                )}
              </span>
            ) : <span />}
            {monthly > 0 && (
              <span className="font-data text-[#4A525E]" title={`Təxmini: ${MONTHLY_ASSUMPTION}`}>
                ≈{formatThousands(monthly)}{"\u00A0"}₼/ay
              </span>
            )}
          </div>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-[#EFEBE4] pt-3">
          {(listing.vinProvided || listing.vinVerified) && (
            <span className="badge-verified" title="VIN nömrəsi daxil edilib">VIN</span>
          )}
          {listing.sellerVerified && <span className="badge-verified">Təsdiqli satıcı</span>}
          {listing.creditAvailable && <span className="badge-neutral">Kredit</span>}
          {listing.barterAvailable && <span className="badge-neutral">Barter</span>}
          {listing.mileageFlagSeverity === "high_risk" && <span className="badge-danger">Yürüş riski</span>}
          {!isPart && (
            <div className="ml-auto">
              <AddToCompareButton listingId={listing.id} />
            </div>
          )}
        </div>

        {listing.sellerDisplayName && (
          <div className="flex items-center gap-1.5 text-xs text-[#4A525E]">
            <span className="line-clamp-1">
              {listing.sellerType === "dealer" ? "Salon · " : ""}
              {listing.sellerDisplayName}
            </span>
          </div>
        )}
      </div>
    </Link>
  );
}
