import { getPgPool } from "@/lib/postgres";
import {
  comparableKey,
  computeMarketSignal,
  estimateValuation,
  tierToInsight,
  YEAR_WINDOW,
  type ComparableListing,
  type ValuationRange
} from "@/lib/market-price";
import type { ListingSummary } from "@/lib/marketplace-types";

interface ComparableRow {
  id: string;
  make: string;
  model: string;
  year: number;
  price_azn: number;
}

/** Verilən marka+model cütləri üçün bütün aktiv avtomobil elanlarının qiymətləri (bir sorğu). */
export async function loadComparablePool(pairs: Array<{ make: string; model: string }>): Promise<ComparableListing[]> {
  const unique = new Map<string, { make: string; model: string }>();
  for (const p of pairs) {
    if (!p.make || !p.model) continue;
    unique.set(comparableKey(p.make, p.model), { make: p.make.trim().toLowerCase(), model: p.model.trim().toLowerCase() });
  }
  if (unique.size === 0) return [];
  const makes = [...unique.values()].map((p) => p.make);
  const models = [...unique.values()].map((p) => p.model);
  const result = await getPgPool().query<ComparableRow>(
    `
      SELECT l.id, l.make, l.model, l.year, l.price_azn
      FROM listings l
      JOIN unnest($1::text[], $2::text[]) AS k(make, model)
        ON LOWER(TRIM(l.make)) = k.make AND LOWER(TRIM(l.model)) = k.model
      WHERE l.status = 'active'
        AND COALESCE(l.listing_kind, 'vehicle') = 'vehicle'
        AND l.price_azn > 0
    `,
    [makes, models]
  );
  return result.rows.map((r) => ({
    id: r.id,
    make: r.make,
    model: r.model,
    year: r.year,
    priceAzn: Number(r.price_azn)
  }));
}

/**
 * Elanlara real bazar siqnalı əlavə edir. Xəta olsa elanlar siqnalsız qaytarılır
 * (səhifə çökmür, sadəcə nişan görünmür).
 */
export async function attachMarketSignals<T extends ListingSummary>(items: T[]): Promise<T[]> {
  const vehicles = items.filter((i) => i.listingKind !== "part");
  if (vehicles.length === 0) return items;
  try {
    const pool = await loadComparablePool(vehicles);
    return items.map((item) => {
      if (item.listingKind === "part") return item;
      const signal = computeMarketSignal(item, pool);
      return signal ? { ...item, marketSignal: signal, priceInsight: tierToInsight(signal.tier) } : item;
    });
  } catch (error) {
    console.error("attachMarketSignals failed:", error);
    return items;
  }
}

export interface ValuationResult {
  range?: ValuationRange;
  /** Eyni marka+model üzrə bütün illərdə aktiv elan sayı (data yoxdursa izah üçün). */
  modelListingCount: number;
}

export async function getValuation(input: { make: string; model: string; year: number }): Promise<ValuationResult> {
  const pool = await loadComparablePool([input]);
  return {
    range: estimateValuation(input, pool),
    modelListingCount: pool.length
  };
}

export { YEAR_WINDOW };
