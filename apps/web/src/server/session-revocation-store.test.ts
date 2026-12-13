import test from "node:test";
import assert from "node:assert/strict";
import { isSessionValidForDbState } from "./session-revocation-store";

const T0 = Date.parse("2026-12-13T10:00:00Z");

test("sessiya: aktiv istifadəçi, eyni rol — etibarlı", () => {
  assert.equal(
    isSessionValidForDbState({
      tokenRole: "viewer",
      issuedAtMs: T0,
      state: { exists: true, role: "viewer", accountStatus: "active" }
    }),
    true
  );
});

test("sessiya: silinmiş və ya dayandırılmış hesab — etibarsız", () => {
  assert.equal(isSessionValidForDbState({ tokenRole: "viewer", issuedAtMs: T0, state: { exists: false } }), false);
  for (const status of ["suspended", "review", "banned"]) {
    assert.equal(
      isSessionValidForDbState({
        tokenRole: "viewer",
        issuedAtMs: T0,
        state: { exists: true, role: "viewer", accountStatus: status }
      }),
      false,
      status
    );
  }
});

test("sessiya: rol dəyişibsə (admin → viewer) köhnə admin tokeni etibarsızdır", () => {
  assert.equal(
    isSessionValidForDbState({
      tokenRole: "admin",
      issuedAtMs: T0,
      state: { exists: true, role: "viewer", accountStatus: "active" }
    }),
    false
  );
});

test("sessiya: sessions_revoked_at-dan əvvəl verilmiş token etibarsız, sonrakı etibarlı", () => {
  const state = { exists: true, role: "dealer", accountStatus: "active", sessionsRevokedAt: T0 };
  assert.equal(isSessionValidForDbState({ tokenRole: "dealer", issuedAtMs: T0 - 1, state }), false);
  assert.equal(isSessionValidForDbState({ tokenRole: "dealer", issuedAtMs: T0 + 1, state }), true);
});
