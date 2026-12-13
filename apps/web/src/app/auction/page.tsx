import type { Metadata } from "next";
import type { AuctionBidRecord, AuctionListingRecord } from "@/lib/auction";
import { listAuctionBids } from "@/server/auction-bid-store";
import { listAuctionListings } from "@/server/auction-store";
import { fetchAuctionApi } from "@/server/auction-api-client";
import { AuctionClient } from "./auction-client";
import { pickInitialActiveLot } from "./pick-initial-lot";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canlı avtomobil auksionu",
  description:
    "EkoMobil canlı auksionu: lotlara real vaxtda təklif verin, cari ən yüksək təklifi və bitməyə qalan vaxtı izləyin.",
  alternates: { canonical: "/auction" },
  openGraph: {
    title: "Canlı avtomobil auksionu | EkoMobil",
    description: "Lotlara real vaxtda təklif verin, cari təklifi və qalan vaxtı izləyin.",
    url: "/auction"
  }
};

async function loadLots(): Promise<AuctionListingRecord[] | null> {
  try {
    const response = await fetchAuctionApi(`/api/auctions?limit=20`);
    if (response) {
      const payload = (await response.json()) as { ok?: boolean; auctions?: AuctionListingRecord[] };
      return response.ok && payload.ok && payload.auctions ? payload.auctions : null;
    }
    return await listAuctionListings(20);
  } catch {
    // Server tərəfində alınmasa, klient özü yükləyəcək.
    return null;
  }
}

async function loadBids(auctionId: string): Promise<AuctionBidRecord[]> {
  try {
    const response = await fetchAuctionApi(`/api/auctions/${auctionId}/bids?limit=50`);
    if (response) {
      const payload = (await response.json()) as { ok?: boolean; bids?: AuctionBidRecord[] };
      return response.ok && payload.ok && payload.bids ? payload.bids : [];
    }
    return await listAuctionBids(auctionId, 50);
  } catch {
    return [];
  }
}

export default async function AuctionPage() {
  const lots = await loadLots();
  const active = lots ? pickInitialActiveLot(lots) : null;
  const bids = active ? await loadBids(active.id) : [];
  return <AuctionClient initialLots={lots} initialBids={bids} />;
}
