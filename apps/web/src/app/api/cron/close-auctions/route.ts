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
import { isAuthorizedCronRequest, isCronSecretMissingInProduction } from "@/lib/cron-auth";
import { runCronJob } from "@/server/cron-run-store";

export async function GET(req: Request) {
  if (isCronSecretMissingInProduction()) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured for production" },
      { status: 500 }
    );
  }
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { closed } = await runCronJob("close-auctions", async () => ({
      closed: await closeExpiredAuctionsBatch()
    }));
    return NextResponse.json({ ok: true, closed, ts: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
