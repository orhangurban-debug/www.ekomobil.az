import type { MarketSignal } from "@/lib/market-price";

export type ListingStatus = "active" | "draft" | "sold" | "pending_review" | "rejected" | "archived" | "inactive";
export type SellerType = "private" | "dealer";
export type PlanType = "free" | "standard" | "vip";
export type PriceInsight = "below_market" | "market_rate" | "above_market";
export type MileageFlagSeverity = "info" | "warning" | "high_risk";
export type ListingKind = "vehicle" | "part";
export type PartCondition = "new" | "used" | "refurbished";
export type PartAuthenticity = "original" | "oem" | "aftermarket";

export interface ListingRecord {
  id: string;
  title: string;
  description: string;
  priceAzn: number;
  city: string;
  year: number;
  mileageKm: number;
  fuelType: string;
  engineType?: string;
  transmission: string;
  make: string;
  model: string;
  vin: string;
  status: ListingStatus;
  sellerType: SellerType;
  ownerUserId?: string;
  dealerProfileId?: string;
  dealerOwnerUserId?: string;
  contactPhone?: string;
  whatsappPhone?: string;
  bodyType?: string;
  driveType?: string;
  color?: string;
  condition?: string;
  engineVolumeCc?: number;
  interiorMaterial?: string;
  hasSunroof?: boolean;
  creditAvailable?: boolean;
  barterAvailable?: boolean;
  vinProvided?: boolean;
  seatHeating?: boolean;
  seatCooling?: boolean;
  camera360?: boolean;
  parkingSensors?: boolean;
  adaptiveCruise?: boolean;
  laneAssist?: boolean;
  ownersCount?: number;
  hasServiceBook?: boolean;
  hasRepairHistory?: boolean;
  /** VIN hesabatı — xarici link (məs. Carfax) və ya yüklənmiş sənədə istinad, struktur sahə kimi saxlanılır. */
  vinInfoUrl?: string;
  vinDocumentRef?: string;
  /** Servis tarixçəsi sübutu — struktur sahə kimi saxlanılır (əvvəllər description-a qatlanırdı). */
  serviceHistoryUrl?: string;
  serviceHistoryDocumentRef?: string;
  /** Avtomobil və ya hissə elanı; auksion qapıları üçün */
  listingKind?: ListingKind;
  partCategory?: string;
  partSubcategory?: string;
  partBrand?: string;
  partCondition?: PartCondition;
  partAuthenticity?: PartAuthenticity;
  partOemCode?: string;
  partSku?: string;
  partQuantity?: number;
  partCompatibility?: string;
  planType?: PlanType;
  planExpiresAt?: string;
  rejectionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListingTrustRecord {
  trustScore: number;
  vinVerified: boolean;
  sellerVerified: boolean;
  mediaComplete: boolean;
  mileageFlagSeverity?: MileageFlagSeverity;
  mileageFlagMessage?: string;
  serviceHistorySummary?: string;
  riskSummary?: string;
  lastVerifiedAt?: string;
}

export interface ListingMediaRecord {
  id: string;
  listingId: string;
  mediaType: "image" | "video";
  url: string;
  sortOrder: number;
}

export interface ListingSummary extends ListingRecord, ListingTrustRecord {
  imageUrl?: string;
  priceInsight?: PriceInsight;
  /** Oxşar elanlarla real müqayisə; data azdırsa yoxdur. */
  marketSignal?: MarketSignal;
  /** Satıcının görünən adı — kartlarda göstərmək üçün */
  sellerDisplayName?: string;
}

export interface ListingDetail extends ListingSummary {
  mediaUrls: string[];
  /** mediaUrls ilə eyni sırada foto bucaq teqləri (exterior_front və s.); köhnə elanlarda null ola bilər. */
  mediaPhotoTags?: Array<string | null>;
  serviceRecords: Array<{
    id: string;
    sourceType: string;
    serviceDate: string;
    mileageKm: number;
    summary: string;
  }>;
  relatedIds: string[];
}

export interface ListingQuery {
  city?: string;
  make?: string;
  model?: string;
  search?: string;
  fuelType?: string;
  engineType?: string;
  transmission?: string;
  bodyType?: string;
  driveType?: string;
  color?: string;
  condition?: string;
  minEngineVolumeCc?: number;
  maxEngineVolumeCc?: number;
  interiorMaterial?: string;
  hasSunroof?: boolean;
  creditAvailable?: boolean;
  barterAvailable?: boolean;
  vinProvided?: boolean;
  seatHeating?: boolean;
  seatCooling?: boolean;
  camera360?: boolean;
  parkingSensors?: boolean;
  adaptiveCruise?: boolean;
  laneAssist?: boolean;
  maxOwnersCount?: number;
  hasServiceBook?: boolean;
  hasRepairHistory?: boolean;
  minPrice?: number;
  maxPrice?: number;
  minYear?: number;
  maxYear?: number;
  minMileage?: number;
  maxMileage?: number;
  vinVerified?: boolean;
  sellerVerified?: boolean;
  sellerType?: "private" | "dealer";
  listingKind?: ListingKind;
  partCategory?: string;
  partSubcategory?: string;
  partBrand?: string;
  partCondition?: PartCondition;
  partAuthenticity?: PartAuthenticity;
  partOemCode?: string;
  partCompatibilitySearch?: string;
  inStock?: boolean;
  compareIds?: string[];
  page?: number;
  pageSize?: number;
  sort?: "trust_desc" | "price_asc" | "price_desc" | "year_desc" | "mileage_asc" | "recent";
}

export interface ListingQueryResult {
  items: ListingSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LeadRecord {
  id: string;
  listingId: string;
  dealerProfileId?: string;
  buyerUserId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  note?: string;
  stage: "new" | "contacted" | "visit_booked" | "closed";
  source: string;
  responseTimeMinutes?: number;
  createdAt: string;
  updatedAt: string;
}
