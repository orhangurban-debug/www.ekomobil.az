import { NextResponse } from "next/server";
import { escalateReportsWithoutDefense } from "@/server/user-report-store";
import { isAuthorizedCronRequest, isCronSecretMissingInProduction } from "@/lib/cron-auth";
import { runCronJob } from "@/server/cron-run-store";

export async function GET(req: Request) {
  if (isCronSecretMissingInProduction()) {
    return NextResponse.json({ ok: false, error: "CRON_SECRET is not configured for production" }, { status: 500 });
  }
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const escalated = await runCronJob("escalate-user-reports", async () => ({
      escalated: await escalateReportsWithoutDefense()
    }));
    return NextResponse.json({ ok: true, ...escalated });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
