/**
 * Bazar qiyməti: oxşar aktiv elanlarla müqayisə (eyni marka + model, il ±2).
 * Data azdırsa heç bir nişan verilmir — yalan "bazardan ucuz" göstərmək olmaz.
 */
import type { PriceInsight } from "@/lib/marketplace-types";

export type MarketTier = "great" | "good" | "fair" | "high" | "overpriced";

export interface MarketSignal {
  tier: MarketTier;
  medianAzn: number;
  /** Qiymət − median. Mənfi = bazardan ucuz. */
  diffAzn: number;
  sampleSize: number;
}

export interface ComparableListing {
  id: string;
  make: string;
  model: string;
  year: number;
  priceAzn: number;
}

export const MIN_COMPARABLES = 5;
export const YEAR_WINDOW = 2;

export const MARKET_TIER_LABEL: Record<MarketTier, string> = {
  great: "Əla qiymət",
  good: "Yaxşı qiymət",
  fair: "Bazar qiyməti",
  high: "Bahadır",
  overpriced: "Çox bahadır"
};

/** Kartda yalnız müsbət nişanlar göstərilir (satıcını qorxutmamaq üçün). */
export function isPositiveTier(tier: MarketTier): boolean {
  return tier === "great" || tier === "good" || tier === "fair";
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function tierForRatio(ratio: number): MarketTier {
  if (ratio <= 0.88) return "great";
  if (ratio <= 0.95) return "good";
  if (ratio <= 1.05) return "fair";
  if (ratio <= 1.15) return "high";
  return "overpriced";
}

export function tierToInsight(tier: MarketTier): PriceInsight {
  if (tier === "great" || tier === "good") return "below_market";
  if (tier === "fair") return "market_rate";
  return "above_market";
}

export function comparableKey(make: string, model: string): string {
  return `${make.trim().toLowerCase()}|${model.trim().toLowerCase()}`;
}

export function selectComparables(
  target: { id?: string; make: string; model: string; year: number },
  pool: ComparableListing[]
): number[] {
  const key = comparableKey(target.make, target.model);
  return pool
    .filter(
      (c) =>
        c.id !== target.id &&
        comparableKey(c.make, c.model) === key &&
        Math.abs(c.year - target.year) <= YEAR_WINDOW &&
        c.priceAzn > 0
    )
    .map((c) => c.priceAzn)
    .sort((a, b) => a - b);
}

export function computeMarketSignal(
  target: { id?: string; make: string; model: string; year: number; priceAzn: number },
  pool: ComparableListing[]
): MarketSignal | undefined {
  const prices = selectComparables(target, pool);
  if (prices.length < MIN_COMPARABLES || target.priceAzn <= 0) return undefined;
  const median = quantile(prices, 0.5);
  if (median <= 0) return undefined;
  return {
    tier: tierForRatio(target.priceAzn / median),
    medianAzn: Math.round(median),
    diffAzn: Math.round(target.priceAzn - median),
    sampleSize: prices.length
  };
}

export interface ValuationRange {
  lowAzn: number;
  medianAzn: number;
  highAzn: number;
  sampleSize: number;
}

/** Satıcı üçün qiymət aralığı: 25–75-ci faiz (orta yarım). */
export function estimateValuation(
  target: { make: string; model: string; year: number },
  pool: ComparableListing[]
): ValuationRange | undefined {
  const prices = selectComparables(target, pool);
  if (prices.length < MIN_COMPARABLES) return undefined;
  const round100 = (v: number) => Math.round(v / 100) * 100;
  return {
    lowAzn: round100(quantile(prices, 0.25)),
    medianAzn: round100(quantile(prices, 0.5)),
    highAzn: round100(quantile(prices, 0.75)),
    sampleSize: prices.length
  };
}
