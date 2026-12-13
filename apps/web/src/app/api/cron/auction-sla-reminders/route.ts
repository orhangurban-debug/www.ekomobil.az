import { NextResponse } from "next/server";
import { runAuctionSlaReminderSweep } from "@/server/auction-sla-reminder-store";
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
    return NextResponse.json({ ok: false, error: "Unauthorized cron request" }, { status: 401 });
  }

  try {
    const summary = await runCronJob("auction-sla-reminders", () => runAuctionSlaReminderSweep());
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
