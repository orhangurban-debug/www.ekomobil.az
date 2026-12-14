import type { ListingQuery } from "@/lib/marketplace-types";

type Params = Record<string, string | string[] | undefined>;

/** /listings URL parametrlərini ListingQuery-yə çevirir (səhifə və facets API eyni məntiq). */
function dropInvalidNumbers<T extends Record<string, unknown>>(query: T): T {
  const out: Record<string, unknown> = { ...query };
  for (const [key, value] of Object.entries(out)) {
    if (typeof value === "number" && (!Number.isFinite(value) || value < 0)) out[key] = undefined;
  }
  return out as T;
}

export function parseListingSearchParams(params: Params) {
  const query = {
    city: typeof params.city === "string" ? params.city : undefined,
    make: typeof params.make === "string" ? params.make : undefined,
    model: typeof params.model === "string" ? params.model : undefined,
    search: typeof params.q === "string" ? params.q : undefined,
    minPrice: typeof params.minPrice === "string" ? Number(params.minPrice) : undefined,
    maxPrice: typeof params.maxPrice === "string" ? Number(params.maxPrice) : undefined,
    minYear: typeof params.minYear === "string" ? Number(params.minYear) : undefined,
    maxYear: typeof params.maxYear === "string" ? Number(params.maxYear) : undefined,
    minMileage: typeof params.minMileage === "string" ? Number(params.minMileage) : undefined,
    maxMileage: typeof params.maxMileage === "string" ? Number(params.maxMileage) : undefined,
    fuelType: typeof params.fuelType === "string" ? params.fuelType : undefined,
    engineType: typeof params.engineType === "string" ? params.engineType : undefined,
    transmission: typeof params.transmission === "string" ? params.transmission : undefined,
    bodyType: typeof params.bodyType === "string" ? params.bodyType : undefined,
    driveType: typeof params.driveType === "string" ? params.driveType : undefined,
    color: typeof params.color === "string" ? params.color : undefined,
    condition: typeof params.condition === "string" ? params.condition : undefined,
    minEngineVolumeCc: typeof params.minEngineVolumeCc === "string" ? Number(params.minEngineVolumeCc) : undefined,
    maxEngineVolumeCc: typeof params.maxEngineVolumeCc === "string" ? Number(params.maxEngineVolumeCc) : undefined,
    interiorMaterial: typeof params.interiorMaterial === "string" ? params.interiorMaterial : undefined,
    hasSunroof: params.hasSunroof === "1" ? true : undefined,
    creditAvailable: params.creditAvailable === "1" ? true : undefined,
    barterAvailable: params.barterAvailable === "1" ? true : undefined,
    vinProvided: params.vinProvided === "1" ? true : undefined,
    seatHeating: params.seatHeating === "1" ? true : undefined,
    seatCooling: params.seatCooling === "1" ? true : undefined,
    camera360: params.camera360 === "1" ? true : undefined,
    parkingSensors: params.parkingSensors === "1" ? true : undefined,
    adaptiveCruise: params.adaptiveCruise === "1" ? true : undefined,
    laneAssist: params.laneAssist === "1" ? true : undefined,
    maxOwnersCount: typeof params.maxOwnersCount === "string" ? Number(params.maxOwnersCount) : undefined,
    hasServiceBook: params.hasServiceBook === "1" ? true : undefined,
    hasRepairHistory: params.hasRepairHistory === "1" ? true : undefined,
    sellerType: (typeof params.sellerType === "string" ? params.sellerType : undefined) as "private" | "dealer" | undefined,
    vinVerified: params.vinVerified === "1" ? true : undefined,
    sellerVerified: params.sellerVerified === "1" ? true : undefined,
    listingKind: "vehicle" as const,
    sort: (typeof params.sort === "string" ? params.sort : "recent") as
      | "trust_desc"
      | "price_asc"
      | "price_desc"
      | "year_desc"
      | "mileage_asc"
      | "recent",
    page: typeof params.page === "string" ? Number(params.page) : 1,
    pageSize: 9
  } satisfies ListingQuery;
  const clean = dropInvalidNumbers(query);
  return { ...clean, page: clean.page && clean.page >= 1 ? Math.floor(clean.page) : 1 };
}
