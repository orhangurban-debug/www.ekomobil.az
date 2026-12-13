/**
 * EkoMobil — Bitmiş hərracların bağlanması
 *
 * Cədvəl: hər 5 dəqiqədən bir
 * İcazə: CRON_SECRET Bearer token
 *
 * Əvvəl hərraclar yalnız kimsə hərrac səhifəsini/bid API-ni açanda bağlanırdı
 * (runAuctionCloseSweepIfDue). Trafik olmayanda bitmiş hərrac açıq qalır, qalib və
 * depozit əməliyyatları gecikirdi. Bu cron həmin batch-i müntəzəm işlədir.
 */

import { NextResponse } from "next/server";
import { closeExpiredAuctionsBatch } from "@/server/auction-close-worker";

function isAuthorizedCronRequest(req: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) return process.env.NODE_ENV !== "production";
  const authHeader = req.headers.get("authorization")?.trim() ?? "";
  return authHeader === `Bearer ${configuredSecret}`;
}

export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production" && !process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured for production" },
      { status: 500 }
    );
  }
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const closed = await closeExpiredAuctionsBatch();
    return NextResponse.json({ ok: true, closed, ts: new Date().toISOString() });
  } catch (error) {
    console.error("[cron/close-auctions]", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
