import { NextResponse } from "next/server";
import { assertCanManageTargetUser, requireAdminCapability } from "@/lib/rbac";
import { createAdminAuditLog } from "@/server/admin-audit-store";
import { revokeUserSessions } from "@/server/session-revocation-store";

/** İstifadəçinin bütün cihazlardakı sessiyalarını dərhal etibarsız edir. */
export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminCapability(req, "users.write");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const target = await assertCanManageTargetUser(auth.permissions, id);
  if (!target.ok) return target.response;

  try {
    const revoked = await revokeUserSessions(id);
    if (!revoked) {
      return NextResponse.json({ ok: false, error: "İstifadəçi tapılmadı." }, { status: 404 });
    }
    await createAdminAuditLog({
      actorUserId: auth.user.id,
      actorRole: auth.user.role,
      actionType: "user_sessions_revoked",
      entityType: "user",
      entityId: id
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[admin/users/sessions] revoke failed:", error);
    return NextResponse.json({ ok: false, error: "Sessiyalar ləğv edilmədi." }, { status: 500 });
  }
}
