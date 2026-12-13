import type { AuctionListingRecord } from "@/lib/auction";

/** İlk göstəriləcək lot: əvvəlcə canlı/uzadılmış, yoxdursa siyahının birincisi. */
export function pickInitialActiveLot(lots: AuctionListingRecord[]): AuctionListingRecord | null {
  return lots.find((item) => item.status === "live" || item.status === "extended") ?? lots[0] ?? null;
}
