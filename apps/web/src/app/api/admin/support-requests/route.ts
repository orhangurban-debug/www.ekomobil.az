import { NextResponse } from "next/server";
import { requireApiRoles } from "@/lib/rbac";
import { createAdminAuditLog } from "@/server/admin-audit-store";
import { listAdminSupportRequestsPaged, updateAdminSupportRequest, deleteAdminSupportRequests } from "@/server/admin-store";
import { getPgPool } from "@/lib/postgres";
import { sendSupportReplyEmail } from "@/lib/email";
import { activateBusinessSupportRequest, isBusinessSupportRequestType } from "@/server/business-activation-store";
import { rejectServiceListingsBySupportRequestId } from "@/server/service-listing-store";

const ALLOWED_STATUS = new Set(["new", "in_progress", "waiting_user", "resolved", "closed", "archived"]);
const ALLOWED_PRIORITY = new Set(["low", "normal", "high", "urgent"]);

export async function GET(req: Request) {
  const auth = await requireApiRoles(req, ["admin", "support"]);
  if (!auth.ok) return auth.response;
  const url = new URL(req.url);
  const page = Number(url.searchParams.get("page") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 25);
  const q = url.searchParams.get("q") || undefined;
  const status = url.searchParams.get("status") || undefined;
  const priority = url.searchParams.get("priority") || undefined;
  const requestType = url.searchParams.get("requestType") || undefined;
  const requestGroup = url.searchParams.get("requestGroup") || undefined;
  const excludeRequestGroup = url.searchParams.get("excludeRequestGroup") || undefined;
  const riskFlag = url.searchParams.get("riskFlag") || undefined;
  const assigned = (url.searchParams.get("assigned") as "yes" | "no" | null) ?? undefined;
  const sortDir = (url.searchParams.get("sortDir") as "asc" | "desc" | null) ?? undefined;
  const data = await listAdminSupportRequestsPaged({
    page,
    pageSize,
    q,
    status,
    priority,
    requestType,
    requestGroup,
    excludeRequestGroup,
    riskFlag,
    assigned,
    sortDir
  });
  return NextResponse.json({ ok: true, ...data });
}

export async function PATCH(req: Request) {
  const auth = await requireApiRoles(req, ["admin", "support"]);
  if (!auth.ok) return auth.response;
  const body = (await req.json()) as {
    id?: string;
    status?: string;
    priority?: string;
    assignedToUserId?: string | null;
    adminResponse?: string;
    internalNotes?: string;
    subject?: string;
    message?: string;
    riskFlag?: string;
    reason?: string;
    resendEmail?: boolean;
  };
  if (!body.id) {
    return NextResponse.json({ ok: false, error: "Sorğu ID mütləqdir." }, { status: 400 });
  }
  if (body.status && !ALLOWED_STATUS.has(body.status)) {
    return NextResponse.json({ ok: false, error: "Status yanlışdır." }, { status: 400 });
  }
  if (body.priority && !ALLOWED_PRIORITY.has(body.priority)) {
    return NextResponse.json({ ok: false, error: "Prioritet yanlışdır." }, { status: 400 });
  }

  if (body.riskFlag && !["none", "watch", "abuse", "legal"].includes(body.riskFlag)) {
    return NextResponse.json({ ok: false, error: "Risk flag yanlışdır." }, { status: 400 });
  }

  // Fetch reporter contact info before updating (needed for email notification)
  const hasNewResponse = Boolean(body.adminResponse?.trim());
  let reporterEmail: string | null = null;
  let reporterName: string | null = null;
  let requestSubject: string = "Müraciətiniz";
  let previousResponse: string | null = null;

  if (hasNewResponse) {
    try {
      const pool = getPgPool();
      const row = await pool.query<{
        reporter_email: string | null;
        reporter_name: string | null;
        subject: string;
        admin_response: string | null;
      }>(
        `SELECT reporter_email, reporter_name, subject, admin_response
         FROM support_requests WHERE id = $1 LIMIT 1`,
        [body.id]
      );
      if (row.rows[0]) {
        reporterEmail = row.rows[0].reporter_email;
        reporterName = row.rows[0].reporter_name;
        requestSubject = row.rows[0].subject || "Müraciətiniz";
        previousResponse = row.rows[0].admin_response;
      }
    } catch (err) {
      console.error("[support-requests PATCH] Failed to fetch reporter info:", err);
    }
  }

  const newResponse = body.adminResponse?.trim();
  const isNewOrChangedResponse = hasNewResponse && newResponse !== (previousResponse ?? "").trim();

  let effectiveStatus = body.status;
  if (
    isNewOrChangedResponse &&
    effectiveStatus &&
    (effectiveStatus === "new" || effectiveStatus === "in_progress")
  ) {
    effectiveStatus = "waiting_user";
  }

  let partnershipActivated = false;
  if (effectiveStatus === "resolved") {
    try {
      const pool = getPgPool();
      const reqRow = await pool.query<{ request_type: string }>(
        `SELECT request_type FROM support_requests WHERE id = $1 LIMIT 1`,
        [body.id]
      );
      const requestType = reqRow.rows[0]?.request_type ?? "";
      if (isBusinessSupportRequestType(requestType)) {
        const activation = await activateBusinessSupportRequest(body.id);
        if (!activation.ok) {
          return NextResponse.json(
            { ok: false, error: activation.error ?? "Biznes hesabı aktivləşdirilə bilmədi." },
            { status: 409 }
          );
        }
        partnershipActivated = activation.activated;
      }
    } catch (err) {
      console.error("[support-requests PATCH] Business activation failed:", err);
      return NextResponse.json(
        { ok: false, error: "Biznes hesabı aktivləşdirilərkən xəta baş verdi." },
        { status: 500 }
      );
    }
  }

  await updateAdminSupportRequest({
    id: body.id,
    status: effectiveStatus,
    priority: body.priority,
    assignedToUserId: body.assignedToUserId === null || body.assignedToUserId === ""
      ? null
      : typeof body.assignedToUserId === "string"
        ? body.assignedToUserId
        : undefined,
    assigneeProvided: "assignedToUserId" in body,
    adminResponse: body.adminResponse,
    internalNotes: body.internalNotes,
    internalNotesProvided: "internalNotes" in body,
    subject: body.subject,
    message: body.message,
    subjectProvided: "subject" in body,
    messageProvided: "message" in body,
    riskFlag: body.riskFlag
  });

  if (effectiveStatus === "closed") {
    try {
      const pool = getPgPool();
      const reqRow = await pool.query<{ request_type: string }>(
        `SELECT request_type FROM support_requests WHERE id = $1 LIMIT 1`,
        [body.id]
      );
      if (reqRow.rows[0]?.request_type === "inspection_partner") {
        await rejectServiceListingsBySupportRequestId(body.id);
      }
    } catch (err) {
      console.error("[support-requests PATCH] Service rejection failed:", err);
    }
  }

  await createAdminAuditLog({
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
    actionType: "support_request_updated",
    entityType: "support_request",
    entityId: body.id,
    reason: body.reason,
    metadata: {
      status: effectiveStatus,
      priority: body.priority,
      assignedToUserId: body.assignedToUserId,
      responded: hasNewResponse,
      riskFlag: body.riskFlag,
      partnershipActivated,
    }
  });

  let emailSent = false;
  let emailError: string | undefined;

  const shouldSendEmail =
    Boolean(newResponse && reporterEmail) &&
    (isNewOrChangedResponse || body.resendEmail === true);

  if (shouldSendEmail && reporterEmail && newResponse) {
    const emailResult = await sendSupportReplyEmail({
      to: reporterEmail,
      recipientName: reporterName ?? undefined,
      originalSubject: requestSubject,
      requestId: body.id,
      adminResponse: newResponse!
    });
    emailSent = emailResult.ok;
    emailError = emailResult.error;
    if (!emailResult.ok) {
      console.error("[support-requests PATCH] Email send failed:", emailResult.error);
    }
  } else if ((isNewOrChangedResponse || body.resendEmail) && !reporterEmail) {
    emailError = "Müraciətçinin e-poçt ünvanı yoxdur.";
  }

  return NextResponse.json({
    ok: true,
    emailSent,
    emailError,
    status: effectiveStatus,
    partnershipActivated,
  });
}

export async function DELETE(req: Request) {
  const auth = await requireApiRoles(req, ["admin"]);
  if (!auth.ok) return auth.response;

  const body = (await req.json()) as { ids?: string[]; reason?: string };
  const ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string" && id.trim()) : [];
  if (ids.length === 0) {
    return NextResponse.json({ ok: false, error: "Silinəcək müraciət ID-ləri mütləqdir." }, { status: 400 });
  }

  const deleted = await deleteAdminSupportRequests(ids);
  if (deleted === 0) {
    return NextResponse.json(
      { ok: false, error: "Müraciət tapılmadı və ya silinmədi." },
      { status: 400 }
    );
  }

  await createAdminAuditLog({
    actorUserId: auth.user.id,
    actorRole: auth.user.role,
    actionType: "support_requests_deleted",
    entityType: "support_request",
    entityId: ids.join(","),
    reason: body.reason,
    metadata: { deleted, requested: ids.length }
  });

  return NextResponse.json({ ok: true, deleted });
}
