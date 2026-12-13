/**
 * EkoMobil — Dəstək müraciətlərinin avtomatik arxivlənməsi
 *
 * Cədvəl: gündə 1 dəfə (03:00 UTC)
 * İcazə: CRON_SECRET Bearer token
 *
 * Məntiq: resolved/closed statuslu, vaxtı keçmiş müraciətlər → archived
 */

import { NextResponse } from "next/server";
import { autoArchiveStaleSupportRequests } from "@/server/admin-store";
import { SUPPORT_ARCHIVE_AFTER_DAYS } from "@/lib/support-retention";
import { createAdminAuditLog } from "@/server/admin-audit-store";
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
    const result = await runCronJob("archive-support-requests", async () => {
      const archived = await autoArchiveStaleSupportRequests();
      if (archived > 0) {
        // actor_user_id users cədvəlinə FK-dır — sistem əməliyyatında NULL qalır,
        // "system" mətni FK xətası verib cron-u 500 ilə yıxırdı.
        await createAdminAuditLog({
          actorRole: "system",
          actionType: "support_requests_auto_archived",
          entityType: "support_request",
          entityId: "batch",
          metadata: { archived, retentionDays: SUPPORT_ARCHIVE_AFTER_DAYS }
        });
      }
      return { archived, retentionDays: SUPPORT_ARCHIVE_AFTER_DAYS };
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Cron failed" },
      { status: 500 }
    );
  }
}
